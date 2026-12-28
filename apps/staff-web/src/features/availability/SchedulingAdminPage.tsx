/**
 * Scheduling administration page (CLN-01, ADM-01).
 *
 * Lets an administrator define protected clinicians/rooms, add weekly
 * availability windows in the facility time zone, and define visit types with
 * the booking rules the published scheduling API supports.
 */
import { useState } from 'react';
import type { ReactNode } from 'react';
import { useActiveOrganization } from '../../api/activeOrganization';
import type { RequestDescriptor } from '../../api/client';
import { buildRequestDescriptor } from '../../api/client';
import type { TransportError } from '../../api/transport';
import { send } from '../../api/transport';
import { ApiPage } from '../../components/ApiPage';
import { Button } from '../../components/Button';
import { Form } from '../../components/Form';
import { FormField } from '../../components/FormField';
import { MixedScriptText } from '../../components/MixedScriptText';
import { useI18n } from '../../i18n/I18nProvider';
import type { Locale } from '../../i18n/messages';
import { useTheme } from '../../theme/ThemeProvider';
import { AdminTableRegion } from '../admin/AdminTableRegion';
import { FieldErrorSummary } from '../admin/FieldErrorSummary';
import type { FieldErrorLink } from '../admin/FieldErrorSummary';
import {
  addResourceAvailability,
  asSchedulingTransportError,
  createSchedulingResource,
  createVisitType,
  listSchedulingResources,
} from './api';
import type { SchedulingResourceResponse } from './api';
import {
  SUPPORTED_BOOKING_RULES,
  WEEKDAY_OPTIONS,
  normalizeCode,
  validateAvailabilityDraft,
  validateResourceDraft,
  validateVisitTypeDraft,
} from './domain';
import type { AvailabilityDraft, ResourceDraft, VisitTypeDraft } from './domain';
import {
  bookingRuleText,
  schedulingAdminMessage,
  schedulingAdminText,
  validationText,
  weekdayText,
} from './messages';

/** Empty resource create draft. */
const EMPTY_RESOURCE: ResourceDraft = {
  facilityCode: '',
  kind: 'clinician',
  code: '',
  displayName: '',
};

/** Empty visit-type create draft. */
const EMPTY_VISIT_TYPE: VisitTypeDraft = { code: '', durationMinutes: '' };

/** Empty availability create draft. */
const EMPTY_AVAILABILITY: AvailabilityDraft = { weekday: '1', startLocal: '', endLocal: '' };

interface FacilityResponse {
  organizationId: string;
  code: string;
  name: string;
  timeZone?: string | null;
}

interface FacilityPageResponse {
  items: readonly FacilityResponse[];
  nextCursor: string | null;
}

interface CreatedWindow {
  facilityCode: string;
  resourceCode: string;
  weekday: number;
  startLocal: string;
  endLocal: string;
}

/** Load facilities so the page can show the selected facility time zone. */
async function listFacilities(organizationId: string): Promise<readonly FacilityResponse[]> {
  const base: RequestDescriptor = buildRequestDescriptor('GET', '/api/v1/facilities', {
    activeOrganization: organizationId,
  });
  const page = await send<FacilityPageResponse>(base);
  return page.items;
}

function weekdayLabel(locale: Locale, weekday: number): string {
  const option = WEEKDAY_OPTIONS.find((entry) => entry.value === weekday);
  return option ? weekdayText(locale, option.key) : String(weekday);
}

function errorProps(
  locale: Locale,
  key: string | undefined,
): { error: string } | Record<string, never> {
  return key !== undefined ? { error: validationText(locale, key as never) } : {};
}

interface FacilitySectionProps {
  locale: Locale;
  facilityInput: string;
  loadedFacilityCode: string;
  facilityTimeZone: string | undefined;
  facilityLookupError: TransportError | undefined;
  onInputChange: (value: string) => void;
  onLoad: () => void;
}

function FacilitySection(props: FacilitySectionProps): ReactNode {
  const { locale } = props;
  const { tokens } = useTheme();
  return (
    <section aria-labelledby="scheduling-facility-heading" style={{ display: 'grid', gap: tokens.spacing.sm }}>
      <h2 id="scheduling-facility-heading" style={{ margin: 0 }}>{schedulingAdminText(locale, 'facilityCode')}</h2>
      <Form
        label={schedulingAdminText(locale, 'facilityCode')}
        submitLabel={schedulingAdminText(locale, 'loadResources')}
        onSubmit={props.onLoad}
      >
        <FormField
          id="scheduling-facility-code"
          label={schedulingAdminText(locale, 'facilityCode')}
          value={props.facilityInput}
          onChange={props.onInputChange}
        />
      </Form>
      {props.loadedFacilityCode !== '' ? (
        <p>
          <strong>{schedulingAdminText(locale, 'facilityTimeZone')}:</strong>{' '}
          <span>{props.facilityTimeZone ?? schedulingAdminText(locale, 'localTimeHint')}</span>
        </p>
      ) : null}
      {props.facilityLookupError ? (
        <p role="status">
          {props.facilityLookupError.kind}
          {props.facilityLookupError.code !== undefined ? ` (${props.facilityLookupError.code})` : ''}
        </p>
      ) : null}
      <p>{schedulingAdminText(locale, 'dstNote')}</p>
    </section>
  );
}

interface ResourcesSectionProps {
  locale: Locale;
  organizationId: string;
  loadedFacilityCode: string;
  resourcesReload: number;
  resourceDraft: ResourceDraft;
  resourceErrors: Partial<Record<keyof ResourceDraft, string>>;
  resourceCommandError: TransportError | undefined;
  resourceNotice: string | undefined;
  onSelect: (code: string) => void;
  onDraftChange: (next: ResourceDraft) => void;
  onSubmit: () => void;
}

function resourceErrorLinks(locale: Locale, errors: Partial<Record<keyof ResourceDraft, string>>): FieldErrorLink[] {
  const links: FieldErrorLink[] = [];
  const pairs: [keyof ResourceDraft, string][] = [
    ['facilityCode', 'resource-facilityCode'],
    ['code', 'resource-code'],
    ['displayName', 'resource-displayName'],
  ];
  for (const [field, id] of pairs) {
    const key = errors[field];
    if (key !== undefined) {
      const labelKey = field === 'code' ? 'resourceCode' : field === 'facilityCode' ? 'resourceFacilityCode' : field;
      links.push({ id, label: schedulingAdminText(locale, labelKey), message: validationText(locale, key as never) });
    }
  }
  return links;
}

function ResourcesSection(props: ResourcesSectionProps): ReactNode {
  const { locale, resourceDraft, resourceErrors } = props;
  const { tokens } = useTheme();
  const hasLoaded = props.loadedFacilityCode !== '';
  return (
    <section aria-labelledby="scheduling-resources-heading" style={{ display: 'grid', gap: tokens.spacing.sm }}>
      <h2 id="scheduling-resources-heading" style={{ margin: 0 }}>{schedulingAdminText(locale, 'resourcesSection')}</h2>
      <p style={{ margin: 0 }}>{schedulingAdminText(locale, 'resourcesIntro')}</p>
      {hasLoaded ? (
        <ApiPage
          resource={{
            label: schedulingAdminText(locale, 'resourcesSection'),
            load: () => listSchedulingResources(props.loadedFacilityCode, props.organizationId),
            deps: [props.loadedFacilityCode, props.organizationId, props.resourcesReload],
          }}
          isEmpty={(items) => items.length === 0}
        >
          {(items: readonly SchedulingResourceResponse[]) => (
            <AdminTableRegion label={schedulingAdminText(locale, 'resourcesSection')}>
              <table style={{ borderCollapse: 'collapse', width: '100%' }}>
                <caption style={{ textAlign: 'start', paddingBlock: tokens.spacing.sm }}>
                  {schedulingAdminText(locale, 'resourcesSection')}
                </caption>
                <thead>
                  <tr>
                    <th scope="col">{schedulingAdminText(locale, 'kind')}</th>
                    <th scope="col">{schedulingAdminText(locale, 'code')}</th>
                    <th scope="col">{schedulingAdminText(locale, 'displayName')}</th>
                    <th scope="col">{schedulingAdminText(locale, 'selectedResource')}</th>
                  </tr>
                </thead>
                <tbody>
                  {items.map((item) => {
                    const code = item.code ?? '';
                    return (
                      <tr key={`${item.facilityCode ?? ''}:${code}`}>
                        <td>{item.kind === 'room' ? schedulingAdminText(locale, 'room') : schedulingAdminText(locale, 'clinician')}</td>
                        <th scope="row"><MixedScriptText text={code} lang="en" /></th>
                        <td><MixedScriptText text={item.displayName ?? ''} lang={locale} /></td>
                        <td>
                          <Button type="button" onClick={() => { props.onSelect(code); }}>
                            {schedulingAdminText(locale, 'selectedResource')}
                          </Button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </AdminTableRegion>
          )}
        </ApiPage>
      ) : (
        <p>{schedulingAdminText(locale, 'noResourceSelected')}</p>
      )}
      <Form
        label={schedulingAdminText(locale, 'resourcesSection')}
        submitLabel={schedulingAdminText(locale, 'createResource')}
        onSubmit={props.onSubmit}
      >
        <FieldErrorSummary errors={resourceErrorLinks(locale, resourceErrors)} title={schedulingAdminText(locale, 'errorSummary')} />
        <FormField
          id="resource-facilityCode"
          label={schedulingAdminText(locale, 'resourceFacilityCode')}
          value={resourceDraft.facilityCode}
          onChange={(value) => { props.onDraftChange({ ...resourceDraft, facilityCode: value }); }}
          {...errorProps(locale, resourceErrors.facilityCode)}
        />
        <label htmlFor="resource-kind">
          {schedulingAdminText(locale, 'resourceKind')}
          <select
            id="resource-kind"
            value={resourceDraft.kind}
            onChange={(event) => {
              props.onDraftChange({ ...resourceDraft, kind: event.target.value === 'room' ? 'room' : 'clinician' });
            }}
          >
            <option value="clinician">{schedulingAdminText(locale, 'clinician')}</option>
            <option value="room">{schedulingAdminText(locale, 'room')}</option>
          </select>
        </label>
        <FormField
          id="resource-code"
          label={schedulingAdminText(locale, 'resourceCode')}
          value={resourceDraft.code}
          onChange={(value) => { props.onDraftChange({ ...resourceDraft, code: value }); }}
          {...errorProps(locale, resourceErrors.code)}
        />
        <FormField
          id="resource-displayName"
          label={schedulingAdminText(locale, 'displayName')}
          value={resourceDraft.displayName}
          onChange={(value) => { props.onDraftChange({ ...resourceDraft, displayName: value }); }}
          {...errorProps(locale, resourceErrors.displayName)}
        />
      </Form>
      {props.resourceCommandError ? (
        <p role="alert">
          {props.resourceCommandError.kind}
          {props.resourceCommandError.code !== undefined ? ` (${props.resourceCommandError.code})` : ''}
        </p>
      ) : null}
      {props.resourceNotice !== undefined ? <p role="status">{props.resourceNotice}</p> : null}
    </section>
  );
}

interface AvailabilitySectionProps {
  locale: Locale;
  hasLoadedFacility: boolean;
  selectedResourceCode: string;
  availabilityDraft: AvailabilityDraft;
  availabilityErrors: Partial<Record<keyof AvailabilityDraft, string>>;
  availabilityCommandError: TransportError | undefined;
  availabilityNotice: string | undefined;
  createdWindows: CreatedWindow[];
  onSelectedResourceChange: (value: string) => void;
  onDraftChange: (next: AvailabilityDraft) => void;
  onSubmit: () => void;
}

function availabilityErrorLinks(locale: Locale, errors: Partial<Record<keyof AvailabilityDraft, string>>): FieldErrorLink[] {
  const links: FieldErrorLink[] = [];
  const pairs: [keyof AvailabilityDraft, string, 'weekday' | 'startLocal' | 'endLocal'][] = [
    ['weekday', 'availability-weekday', 'weekday'],
    ['startLocal', 'availability-start', 'startLocal'],
    ['endLocal', 'availability-end', 'endLocal'],
  ];
  for (const [field, id, labelKey] of pairs) {
    const key = errors[field];
    if (key !== undefined) {
      links.push({ id, label: schedulingAdminText(locale, labelKey), message: validationText(locale, key as never) });
    }
  }
  return links;
}

function AvailabilitySection(props: AvailabilitySectionProps): ReactNode {
  const { locale, availabilityDraft, availabilityErrors } = props;
  const { tokens } = useTheme();
  return (
    <section aria-labelledby="scheduling-availability-heading" style={{ display: 'grid', gap: tokens.spacing.sm }}>
      <h2 id="scheduling-availability-heading" style={{ margin: 0 }}>{schedulingAdminText(locale, 'availabilitySection')}</h2>
      <p style={{ margin: 0 }}>{schedulingAdminText(locale, 'availabilityIntro')}</p>
      {props.hasLoadedFacility ? (
        <label htmlFor="availability-resource">
          {schedulingAdminText(locale, 'selectedResource')}
          <input
            id="availability-resource"
            value={props.selectedResourceCode}
            onChange={(event) => { props.onSelectedResourceChange(event.target.value); }}
            placeholder={schedulingAdminText(locale, 'resourceCode')}
          />
        </label>
      ) : (
        <p>{schedulingAdminText(locale, 'noResourceSelected')}</p>
      )}
      <p>{schedulingAdminText(locale, 'localTimeHint')}</p>
      <p>{schedulingAdminText(locale, 'dstNote')}</p>
      <Form
        label={schedulingAdminText(locale, 'availabilitySection')}
        submitLabel={schedulingAdminText(locale, 'addAvailability')}
        onSubmit={props.onSubmit}
      >
        <FieldErrorSummary errors={availabilityErrorLinks(locale, availabilityErrors)} title={schedulingAdminText(locale, 'errorSummary')} />
        <label htmlFor="availability-weekday">
          {schedulingAdminText(locale, 'weekday')}
          <select
            id="availability-weekday"
            value={availabilityDraft.weekday}
            onChange={(event) => { props.onDraftChange({ ...availabilityDraft, weekday: event.target.value }); }}
          >
            {WEEKDAY_OPTIONS.map((option) => (
              <option key={option.value} value={String(option.value)}>
                {weekdayText(locale, option.key)}
              </option>
            ))}
          </select>
        </label>
        {availabilityErrors.weekday !== undefined ? <p role="alert">{validationText(locale, availabilityErrors.weekday as never)}</p> : null}
        <FormField
          id="availability-start"
          label={schedulingAdminText(locale, 'startLocal')}
          value={availabilityDraft.startLocal}
          onChange={(value) => { props.onDraftChange({ ...availabilityDraft, startLocal: value }); }}
          {...errorProps(locale, availabilityErrors.startLocal)}
        />
        <FormField
          id="availability-end"
          label={schedulingAdminText(locale, 'endLocal')}
          value={availabilityDraft.endLocal}
          onChange={(value) => { props.onDraftChange({ ...availabilityDraft, endLocal: value }); }}
          {...errorProps(locale, availabilityErrors.endLocal)}
        />
      </Form>
      {props.availabilityCommandError ? (
        <p role="alert">
          {props.availabilityCommandError.kind}
          {props.availabilityCommandError.code !== undefined ? ` (${props.availabilityCommandError.code})` : ''}
        </p>
      ) : null}
      {props.availabilityNotice !== undefined ? <p role="status">{props.availabilityNotice}</p> : null}
      <h3 style={{ margin: 0 }}>{schedulingAdminText(locale, 'createdWindows')}</h3>
      {props.createdWindows.length === 0 ? (
        <p>{schedulingAdminText(locale, 'noWindowsCreated')}</p>
      ) : (
        <ul>
          {props.createdWindows.map((window, index) => (
            <li key={`${window.resourceCode}-${String(window.weekday)}-${window.startLocal}-${window.endLocal}-${String(index)}`}>
              <MixedScriptText text={window.resourceCode} lang="en" /> — {weekdayLabel(locale, window.weekday)} {window.startLocal}–{window.endLocal}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

/** Normalized visit type stored in local session state after a successful create. */
interface CreatedVisitType {
  code: string;
  durationMinutes: number;
}

interface VisitTypesSectionProps {
  locale: Locale;
  visitTypeDraft: VisitTypeDraft;
  visitTypeErrors: Partial<Record<keyof VisitTypeDraft, string>>;
  visitTypeCommandError: TransportError | undefined;
  visitTypeNotice: string | undefined;
  createdVisitTypes: CreatedVisitType[];
  onDraftChange: (next: VisitTypeDraft) => void;
  onSubmit: () => void;
}

function visitTypeErrorLinks(locale: Locale, errors: Partial<Record<keyof VisitTypeDraft, string>>): FieldErrorLink[] {
  const links: FieldErrorLink[] = [];
  if (errors.code !== undefined) {
    links.push({ id: 'visitType-code', label: schedulingAdminText(locale, 'visitTypeCode'), message: validationText(locale, errors.code as never) });
  }
  if (errors.durationMinutes !== undefined) {
    links.push({ id: 'visitType-duration', label: schedulingAdminText(locale, 'durationMinutes'), message: validationText(locale, errors.durationMinutes as never) });
  }
  return links;
}

function VisitTypesSection(props: VisitTypesSectionProps): ReactNode {
  const { locale, visitTypeDraft, visitTypeErrors } = props;
  const { tokens } = useTheme();
  return (
    <section aria-labelledby="scheduling-visit-types-heading" style={{ display: 'grid', gap: tokens.spacing.sm }}>
      <h2 id="scheduling-visit-types-heading" style={{ margin: 0 }}>{schedulingAdminText(locale, 'visitTypesSection')}</h2>
      <p style={{ margin: 0 }}>{schedulingAdminText(locale, 'visitTypesIntro')}</p>
      <Form
        label={schedulingAdminText(locale, 'visitTypesSection')}
        submitLabel={schedulingAdminText(locale, 'createVisitType')}
        onSubmit={props.onSubmit}
      >
        <FieldErrorSummary errors={visitTypeErrorLinks(locale, visitTypeErrors)} title={schedulingAdminText(locale, 'errorSummary')} />
        <FormField
          id="visitType-code"
          label={schedulingAdminText(locale, 'visitTypeCode')}
          value={visitTypeDraft.code}
          onChange={(value) => { props.onDraftChange({ ...visitTypeDraft, code: value }); }}
          {...errorProps(locale, visitTypeErrors.code)}
        />
        <FormField
          id="visitType-duration"
          label={schedulingAdminText(locale, 'durationMinutes')}
          value={visitTypeDraft.durationMinutes}
          onChange={(value) => { props.onDraftChange({ ...visitTypeDraft, durationMinutes: value }); }}
          {...errorProps(locale, visitTypeErrors.durationMinutes)}
        />
      </Form>
      {props.visitTypeCommandError ? (
        <p role="alert">
          {props.visitTypeCommandError.kind}
          {props.visitTypeCommandError.code !== undefined ? ` (${props.visitTypeCommandError.code})` : ''}
        </p>
      ) : null}
      {props.visitTypeNotice !== undefined ? <p role="status">{props.visitTypeNotice}</p> : null}
      <h3 style={{ margin: 0 }}>{schedulingAdminText(locale, 'createdVisitTypes')}</h3>
      {props.createdVisitTypes.length === 0 ? (
        <p>{schedulingAdminText(locale, 'noVisitTypesCreated')}</p>
      ) : (
        <ul>
          {props.createdVisitTypes.map((item) => (
            <li key={item.code}>
              <MixedScriptText text={item.code} lang="en" /> — {item.durationMinutes}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function useSchedulingAdmin(organizationId: string) {
  const { locale } = useI18n();
  const [facilityInput, setFacilityInput] = useState('');
  const [loadedFacilityCode, setLoadedFacilityCode] = useState('');
  const [facilityLookupError, setFacilityLookupError] = useState<TransportError | undefined>(undefined);
  const [facilityTimeZone, setFacilityTimeZone] = useState<string | undefined>(undefined);
  const [resourcesReload, setResourcesReload] = useState(0);
  const [selectedResourceCode, setSelectedResourceCode] = useState('');
  const [resourceDraft, setResourceDraft] = useState<ResourceDraft>(EMPTY_RESOURCE);
  const [resourceErrors, setResourceErrors] = useState<Partial<Record<keyof ResourceDraft, string>>>({});
  const [resourceCommandError, setResourceCommandError] = useState<TransportError | undefined>(undefined);
  const [resourceNotice, setResourceNotice] = useState<string | undefined>(undefined);
  const [visitTypeDraft, setVisitTypeDraft] = useState<VisitTypeDraft>(EMPTY_VISIT_TYPE);
  const [visitTypeErrors, setVisitTypeErrors] = useState<Partial<Record<keyof VisitTypeDraft, string>>>({});
  const [visitTypeCommandError, setVisitTypeCommandError] = useState<TransportError | undefined>(undefined);
  const [visitTypeNotice, setVisitTypeNotice] = useState<string | undefined>(undefined);
  const [createdVisitTypes, setCreatedVisitTypes] = useState<CreatedVisitType[]>([]);
  const [availabilityDraft, setAvailabilityDraft] = useState<AvailabilityDraft>(EMPTY_AVAILABILITY);
  const [availabilityErrors, setAvailabilityErrors] = useState<Partial<Record<keyof AvailabilityDraft, string>>>({});
  const [availabilityCommandError, setAvailabilityCommandError] = useState<TransportError | undefined>(undefined);
  const [availabilityNotice, setAvailabilityNotice] = useState<string | undefined>(undefined);
  const [createdWindows, setCreatedWindows] = useState<CreatedWindow[]>([]);

  function handleLoadFacility(): void {
    void (async () => {
      const code = normalizeCode(facilityInput);
      if (code === '') {
        setFacilityLookupError(undefined);
        setLoadedFacilityCode('');
        setFacilityTimeZone(undefined);
        return;
      }
      setFacilityLookupError(undefined);
      try {
        const facilities = await listFacilities(organizationId);
        const match = facilities.find((item) => item.code === code);
        setFacilityTimeZone(match?.timeZone ?? undefined);
      } catch (failure) {
        setFacilityTimeZone(undefined);
        setFacilityLookupError(asSchedulingTransportError(failure));
      }
      setLoadedFacilityCode(code);
      setResourceDraft((current) => ({ ...current, facilityCode: code }));
      setResourcesReload((value) => value + 1);
    })();
  }

  function handleCreateResource(): void {
    void (async () => {
      const next = validateResourceDraft(resourceDraft);
      setResourceErrors(next);
      if (Object.keys(next).length > 0) {
        return;
      }
      setResourceCommandError(undefined);
      try {
        const created = await createSchedulingResource(resourceDraft, organizationId);
        setResourceNotice(schedulingAdminMessage(locale, 'resourceCreated', { code: created.code ?? normalizeCode(resourceDraft.code) }));
        setResourceDraft((current) => ({ ...EMPTY_RESOURCE, facilityCode: current.facilityCode, kind: current.kind }));
        setLoadedFacilityCode(normalizeCode(resourceDraft.facilityCode));
        setResourcesReload((value) => value + 1);
      } catch (failure) {
        setResourceCommandError(asSchedulingTransportError(failure));
      }
    })();
  }

  function handleCreateVisitType(): void {
    void (async () => {
      const next = validateVisitTypeDraft(visitTypeDraft);
      setVisitTypeErrors(next);
      if (Object.keys(next).length > 0) {
        return;
      }
      setVisitTypeCommandError(undefined);
      try {
        const created = await createVisitType(visitTypeDraft, organizationId);
        // Validation above guarantees a valid integer duration; the single ?? is the
        // only branch (API returned duration vs. fall back to the validated draft).
        const duration = created.durationMinutes ?? Number(visitTypeDraft.durationMinutes.trim());
        const code = created.code ?? normalizeCode(visitTypeDraft.code);
        const normalized: CreatedVisitType = { ...created, code, durationMinutes: duration };
        setCreatedVisitTypes((current) => [normalized, ...current.filter((item) => item.code !== code)]);
        setVisitTypeNotice(schedulingAdminMessage(locale, 'visitTypeCreated', { code, minutes: duration }));
        setVisitTypeDraft(EMPTY_VISIT_TYPE);
      } catch (failure) {
        setVisitTypeCommandError(asSchedulingTransportError(failure));
      }
    })();
  }

  function handleAddAvailability(): void {
    void (async () => {
      const next = validateAvailabilityDraft(availabilityDraft);
      setAvailabilityErrors(next);
      if (Object.keys(next).length > 0) {
        return;
      }
      if (selectedResourceCode.trim() === '') {
        return;
      }
      setAvailabilityCommandError(undefined);
      try {
        const created = await addResourceAvailability(selectedResourceCode, availabilityDraft, organizationId);
        const weekday = created.weekday ?? Number(availabilityDraft.weekday);
        const normalized = {
          facilityCode: created.facilityCode ?? loadedFacilityCode,
          resourceCode: created.resourceCode ?? selectedResourceCode,
          weekday,
          startLocal: created.startLocal ?? availabilityDraft.startLocal.trim(),
          endLocal: created.endLocal ?? availabilityDraft.endLocal.trim(),
        };
        setCreatedWindows((current) => [normalized, ...current]);
        setAvailabilityNotice(schedulingAdminMessage(locale, 'availabilityAdded', {
          code: selectedResourceCode, weekday: weekdayLabel(locale, weekday), start: normalized.startLocal, end: normalized.endLocal,
        }));
        setAvailabilityDraft((current) => ({ ...EMPTY_AVAILABILITY, weekday: current.weekday }));
      } catch (failure) {
        setAvailabilityCommandError(asSchedulingTransportError(failure));
      }
    })();
  }

  return {
    locale, facilityInput, setFacilityInput, loadedFacilityCode, facilityLookupError, setFacilityLookupError, facilityTimeZone,
    resourcesReload, selectedResourceCode, setSelectedResourceCode,
    resourceDraft, setResourceDraft, resourceErrors, resourceCommandError, resourceNotice,
    visitTypeDraft, setVisitTypeDraft, visitTypeErrors, visitTypeCommandError, visitTypeNotice, createdVisitTypes,
    availabilityDraft, setAvailabilityDraft, availabilityErrors, availabilityCommandError, availabilityNotice, createdWindows,
    handleLoadFacility, handleCreateResource, handleCreateVisitType, handleAddAvailability,
  };
}

interface Props {
  organizationId: string;
}

function SchedulingAdminContent({ organizationId }: Props): ReactNode {
  const { tokens } = useTheme();
  const s = useSchedulingAdmin(organizationId);
  return (
    <main style={{ display: 'grid', gap: tokens.spacing.lg }}>
      <header style={{ display: 'grid', gap: tokens.spacing.sm }}>
        <h1 style={{ margin: 0 }}>{schedulingAdminText(s.locale, 'pageTitle')}</h1>
        <p style={{ margin: 0 }}>{schedulingAdminText(s.locale, 'pageIntro')}</p>
      </header>
      <FacilitySection
        locale={s.locale}
        facilityInput={s.facilityInput}
        loadedFacilityCode={s.loadedFacilityCode}
        facilityTimeZone={s.facilityTimeZone}
        facilityLookupError={s.facilityLookupError}
        onInputChange={(value) => { s.setFacilityInput(value); s.setFacilityLookupError(undefined); }}
        onLoad={s.handleLoadFacility}
      />
      <ResourcesSection
        locale={s.locale}
        organizationId={organizationId}
        loadedFacilityCode={s.loadedFacilityCode}
        resourcesReload={s.resourcesReload}
        resourceDraft={s.resourceDraft}
        resourceErrors={s.resourceErrors}
        resourceCommandError={s.resourceCommandError}
        resourceNotice={s.resourceNotice}
        onSelect={s.setSelectedResourceCode}
        onDraftChange={s.setResourceDraft}
        onSubmit={s.handleCreateResource}
      />
      <AvailabilitySection
        locale={s.locale}
        hasLoadedFacility={s.loadedFacilityCode !== ''}
        selectedResourceCode={s.selectedResourceCode}
        availabilityDraft={s.availabilityDraft}
        availabilityErrors={s.availabilityErrors}
        availabilityCommandError={s.availabilityCommandError}
        availabilityNotice={s.availabilityNotice}
        createdWindows={s.createdWindows}
        onSelectedResourceChange={s.setSelectedResourceCode}
        onDraftChange={s.setAvailabilityDraft}
        onSubmit={s.handleAddAvailability}
      />
      <VisitTypesSection
        locale={s.locale}
        visitTypeDraft={s.visitTypeDraft}
        visitTypeErrors={s.visitTypeErrors}
        visitTypeCommandError={s.visitTypeCommandError}
        visitTypeNotice={s.visitTypeNotice}
        createdVisitTypes={s.createdVisitTypes}
        onDraftChange={s.setVisitTypeDraft}
        onSubmit={s.handleCreateVisitType}
      />
      <section aria-labelledby="scheduling-rules-heading" style={{ display: 'grid', gap: tokens.spacing.sm }}>
        <h2 id="scheduling-rules-heading" style={{ margin: 0 }}>{schedulingAdminText(s.locale, 'bookingRulesSection')}</h2>
        <p style={{ margin: 0 }}>{schedulingAdminText(s.locale, 'bookingRulesIntro')}</p>
        <ul>
          {SUPPORTED_BOOKING_RULES.map((rule) => (
            <li key={rule}>{bookingRuleText(s.locale, rule)}</li>
          ))}
        </ul>
      </section>
    </main>
  );
}

/**
 * Page that administers scheduling resources, availability and visit types.
 */
export function SchedulingAdminPage(): ReactNode {
  const organizationId = useActiveOrganization();
  return <SchedulingAdminContent key={organizationId} organizationId={organizationId} />;
}
