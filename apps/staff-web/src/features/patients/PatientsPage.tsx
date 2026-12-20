/**
 * Tenant-scoped patient search and registration page.
 *
 * The page owns search/registration state for the active organization and
 * renders shared loading, empty and error states through `ApiPage`.
 */
import { useRef, useState } from 'react';
import { useActiveOrganization } from '../../api/activeOrganization';
import type { TransportError } from '../../api/transport';
import { ApiPage } from '../../components/ApiPage';
import { Button } from '../../components/Button';
import { Form } from '../../components/Form';
import { FormField } from '../../components/FormField';
import { MixedScriptText } from '../../components/MixedScriptText';
import { StateView } from '../../components/StateViews';
import { useI18n } from '../../i18n/I18nProvider';
import type { Locale } from '../../i18n/messages';
import { patientsMessage, patientsText } from './messages';
import { useBreakpoint } from '../../theme/useBreakpoint';
import { asPatientsTransportError, registerPatient, searchPatients } from './api';
import type { PatientResponse } from './domain';
import {
  EMPTY_REGISTRATION,
  searchError,
  serverFieldForCode,
  toPatient,
  validateRegistration,
  validationKeyForField,
} from './domain';
import type {
  RegistrationDraft,
  RegistrationField,
  RegistrationFieldErrors,
  SearchErrorKey,
} from './domain';
import { PatientsScreen } from './PatientsScreen';
import { RegisterPatientForm } from './RegisterPatientForm';

/** Props for the tenant-keyed patient content. */
interface PatientsContentProps {
  organizationId: string;
}

// A horizontally scrolling region must be reachable by keyboard (WCAG 2.1.1).
const SCROLL_REGION_TAB_INDEX = 0;

/** Props for the results table shown under the search form. */
interface PatientResultsProps {
  rows: readonly PatientResponse[];
  organizationId: string;
  locale: Locale;
  breakpoint: ReturnType<typeof useBreakpoint>;
  caption: string;
}

/** Results table; on a phone it lives in a labelled, keyboard-scrollable region. */
function PatientResults({
  rows,
  organizationId,
  locale,
  breakpoint,
  caption,
}: PatientResultsProps) {
  const results = (
    <PatientsScreen
      patients={rows.map((row) => toPatient(row, organizationId))}
      locale={locale}
      embeddedInScrollRegion={breakpoint === 'compact'}
    />
  );
  // On a phone the table lives in a labelled, keyboard-scrollable region
  // so every clinical column stays reachable without a page-level
  // horizontal scroll. Wider layouts show the same table in view.
  return breakpoint === 'compact' ? (
    <div
      className="table-region"
      role="region"
      aria-label={caption}
      tabIndex={SCROLL_REGION_TAB_INDEX}
      data-part="results"
      data-layout="scroll-region"
    >
      {results}
    </div>
  ) : (
    <div data-part="results" data-layout="table">
      {results}
    </div>
  );
}

/** Field errors for a server validation failure that names a registration field. */
function serverFieldErrors(error: TransportError): RegistrationFieldErrors | undefined {
  if (error.kind !== 'invalid') {
    return undefined;
  }
  const field = serverFieldForCode(error.code);
  return field === undefined ? undefined : { [field]: validationKeyForField(field) };
}

/** Form, commands and results for one active organization. */
function PatientsContent({ organizationId }: PatientsContentProps) {
  const { locale } = useI18n();
  // Width is presentation only: it changes how the page is arranged, never the
  // data, the actions or what the server authorizes (WEB-07, UX-01).
  const breakpoint = useBreakpoint();
  const resultsCaption = patientsText(locale, 'resultsCaption');
  const [searchInput, setSearchInput] = useState('');
  const [searchIssue, setSearchIssue] = useState<SearchErrorKey | undefined>(undefined);
  const [submitted, setSubmitted] = useState<string | undefined>(undefined);
  const [registerOpen, setRegisterOpen] = useState(false);
  const [draft, setDraft] = useState<RegistrationDraft>(EMPTY_REGISTRATION);
  const [fieldErrors, setFieldErrors] = useState<RegistrationFieldErrors>({});
  const [registerError, setRegisterError] = useState<TransportError | undefined>(undefined);
  const [registeredName, setRegisteredName] = useState<string | undefined>(undefined);
  // Incremented after a successful registration so ApiPage reloads results without
  // changing the submitted query or leaking the new record into another tenant.
  const [reloadToken, setReloadToken] = useState(0);
  // A synchronous guard: a second rapid submit must not mint a second
  // idempotency key and register a duplicate patient. State alone is too late
  // because React flushes asynchronously.
  const registering = useRef(false);

  /** Validate and store the trimmed search term; invalid input stays local with no request. */
  function handleSearch() {
    const issue = searchError(searchInput);
    setSearchIssue(issue);
    if (issue !== undefined) {
      return;
    }
    setSubmitted(searchInput.trim());
  }

  /** Update one draft field while preserving other in-progress values. */
  function handleFieldChange(field: RegistrationField, value: string) {
    setDraft((current) => ({ ...current, [field]: value }));
  }

  /** Open the registration form and clear stale command feedback from a prior attempt. */
  function handleOpenRegister() {
    setRegisterOpen(true);
    setFieldErrors({});
    setRegisterError(undefined);
    setRegisteredName(undefined);
  }

  /** Close the registration form without discarding the last successful status message. */
  function handleCancelRegister() {
    setRegisterOpen(false);
    setFieldErrors({});
    setRegisterError(undefined);
  }

  /**
   * Validate and submit the registration draft.
   *
   * The ref guard prevents a double-submit from minting a second idempotency key.
   * Server field errors are mapped back to inputs; other transport errors surface
   * as a command-level state view.
   */
  async function handleRegister() {
    if (registering.current) {
      return;
    }
    registering.current = true;
    try {
      setRegisterError(undefined);
      setRegisteredName(undefined);
      const errors = validateRegistration(draft);
      setFieldErrors(errors);
      if (Object.keys(errors).length > 0) {
        return;
      }
      try {
        const created = await registerPatient(draft, organizationId);
        // Clear the draft only after a confirmed create so a failed attempt keeps
        // the clinician's input for correction or retry.
        setDraft(EMPTY_REGISTRATION);
        setFieldErrors({});
        setRegisteredName(created.displayName);
        setRegisterOpen(false);
        setReloadToken((value) => value + 1);
      } catch (failure: unknown) {
        const error = asPatientsTransportError(failure);
        const serverErrors = serverFieldErrors(error);
        if (serverErrors === undefined) {
          setRegisterError(error);
        } else {
          setFieldErrors(serverErrors);
        }
      }
    } finally {
      registering.current = false;
    }
  }

  const searchErrorText = searchIssue === undefined ? undefined : patientsText(locale, searchIssue);

  return (
    <div className="page" data-part="patients-page" data-breakpoint={breakpoint}>
      <header className="stack" data-part="header">
        <h2>{patientsText(locale, 'patients')}</h2>
        <p>{patientsText(locale, 'syntheticNotice')}</p>
      </header>
      {/*
        Search and register stack on a phone and sit side by side from medium.
        Both classes are from the shared stylesheet, so spacing and direction are
        logical and no field or action is removed at a breakpoint.
      */}
      <div
        className={breakpoint === 'compact' ? 'stack' : 'grid-2'}
        data-part="toolbar"
        data-layout={breakpoint === 'compact' ? 'stacked' : 'side-by-side'}
      >
        <Form
          label={patientsText(locale, 'searchLabel')}
          submitLabel={patientsText(locale, 'search')}
          onSubmit={handleSearch}
        >
          <FormField
            id="patient-search"
            label={patientsText(locale, 'searchLabel')}
            value={searchInput}
            onChange={setSearchInput}
            {...(searchErrorText === undefined ? {} : { error: searchErrorText })}
          />
        </Form>
        <div>
          <Button onClick={handleOpenRegister}>{patientsText(locale, 'register')}</Button>
        </div>
      </div>
      <p role="status" data-testid="patients-registration-status">
        <MixedScriptText
          text={
            registeredName === undefined
              ? ''
              : patientsMessage(locale, 'registered', { name: registeredName })
          }
          lang={locale}
        />
      </p>
      {registerError !== undefined ? (
        <div data-testid="patients-command-error">{StateView.forTransportError(registerError)}</div>
      ) : null}
      {registerOpen ? (
        <RegisterPatientForm
          locale={locale}
          draft={draft}
          errors={fieldErrors}
          onFieldChange={handleFieldChange}
          onSubmit={() => {
            void handleRegister();
          }}
          onCancel={handleCancelRegister}
        />
      ) : null}
      <ApiPage
        resource={{
          label: resultsCaption,
          // No search has been submitted yet: resolve an empty list locally so
          // no request is sent and no result is written to browser storage.
          load: () =>
            submitted === undefined
              ? Promise.resolve([] as readonly PatientResponse[])
              : searchPatients(submitted, organizationId),
          deps: [submitted, organizationId, reloadToken],
        }}
        isEmpty={(rows) => rows.length === 0}
      >
        {(rows) => (
          <PatientResults
            rows={rows}
            organizationId={organizationId}
            locale={locale}
            breakpoint={breakpoint}
            caption={resultsCaption}
          />
        )}
      </ApiPage>
    </div>
  );
}

/**
 * API-backed patients page for the active organization.
 *
 * The keyed remount forces a fresh local state tree when the tenant changes so
 * drafts, results and errors from one organization can never appear under another.
 *
 * @returns The patients page bound to the current organization.
 */
export function PatientsPage() {
  const organizationId = useActiveOrganization();
  return <PatientsContent key={organizationId} organizationId={organizationId} />;
}
