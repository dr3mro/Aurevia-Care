/**
 * Scheduling administration screen (CLN-01, ADM-01, WEB-09). Lets staff define
 * protected resources, weekly availability windows (facility-local wall clock),
 * and visit types using the published scheduling-admin API. No PHI is shown;
 * only facility/resource/visit-type codes entered by staff are displayed.
 */
import { useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { useActiveOrganization } from '../../api/activeOrganization';
import { TransportError } from '../../api/transport';
import { Button } from '../../components/Button';
import { Form } from '../../components/Form';
import { FormField } from '../../components/FormField';
import { EmptyState, LoadingState, StateView } from '../../components/StateViews';
import { useI18n } from '../../i18n/I18nProvider';
import { useTheme } from '../../theme/ThemeProvider';
import { FieldErrorSummary } from '../admin/FieldErrorSummary';
import type { FieldErrorLink } from '../admin/FieldErrorSummary';
import { addAvailability, createResource, createVisitType, listResources } from './api';
import type { SchedulingResource, SchedulingVisitType } from './api';
import {
  WEEKDAYS,
  hasErrors,
  isValidCode,
  normalizeCode,
  parseDurationMinutes,
  parseWeekday,
  validateAvailabilityDraft,
  validateResourceDraft,
  validateVisitTypeDraft,
  weekdayLabelKey,
} from './domain';
import type { AvailabilityDraft, ResourceDraft, VisitTypeDraft } from './domain';
import { availabilityText } from './messages';
import type { AvailabilityMessageKey } from './messages';

/** Draft initial values. */
const EMPTY_RESOURCE: ResourceDraft = { facilityCode: '', kind: 'clinician', code: '', displayName: '' };
const EMPTY_AVAILABILITY: AvailabilityDraft = { resourceCode: '', weekday: '1', startLocal: '', endLocal: '' };
const EMPTY_VISIT_TYPE: VisitTypeDraft = { code: '', durationMinutes: '' };

/** Normalize an unknown rejection into a TransportError for display. */
function toTransportError(failure: unknown): TransportError {
  if (failure instanceof TransportError) {
    return failure;
  }
  return new TransportError('server', { correlationId: undefined, code: undefined, retryAfterSeconds: undefined });
}

/** Map a TransportError to a short localized message for command forms. */
function commandMessageKey(error: TransportError): AvailabilityMessageKey {
  if (error.kind === 'conflict' || error.kind === 'precondition-required') {
    return 'conflictKept';
  }
  if (error.kind === 'invalid') {
    return 'invalidKept';
  }
  return 'requestFailedKept';
}

/**
 * Ask before leaving while any draft has unsaved input (WEB-09). The listener
 * is installed only while dirty so a clean or submitted form never blocks navigation.
 */
function useUnsavedGuard(dirty: boolean): void {
  useEffect(() => {
    if (!dirty) {
      return undefined;
    }
    const warn = (event: BeforeUnloadEvent): void => {
      event.preventDefault();
      // Legacy browsers still require the returnValue assignment.
      Reflect.set(event, 'returnValue', '');
    };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);
}

/** True when any resource, availability, or visit-type draft holds unsaved edits. */
function hasUnsavedDraft(
  resourceDraft: ResourceDraft,
  availabilityDraft: AvailabilityDraft,
  visitTypeDraft: VisitTypeDraft,
  appliedFacility: string | undefined,
): boolean {
  const hasCustomFacility =
    resourceDraft.facilityCode.trim() !== '' &&
    resourceDraft.facilityCode !== appliedFacility;
  const values = [
    resourceDraft.code,
    resourceDraft.displayName,
    availabilityDraft.startLocal,
    availabilityDraft.endLocal,
    visitTypeDraft.code,
    visitTypeDraft.durationMinutes,
  ];
  return (
    hasCustomFacility ||
    resourceDraft.kind !== 'clinician' ||
    availabilityDraft.weekday !== '1' ||
    values.some((value) => value.trim() !== '')
  );
}

/** Build field error summary links from a field->key map. */
export function errorLinks(
  prefix: string,
  errors: Record<string, AvailabilityMessageKey | undefined>,
  labels: Record<string, string>,
  t: (key: AvailabilityMessageKey) => string,
): FieldErrorLink[] {
  const links: FieldErrorLink[] = [];
  for (const [field, key] of Object.entries(errors)) {
    if (key !== undefined) {
      const label = labels[field];
      if (label !== undefined) {
        links.push({ id: `${prefix}-${field}`, label, message: t(key) });
      }
    }
  }
  return links;
}

/** A small labelled section wrapper. */
function Section({ title, children }: { title: string; children: ReactNode }) {
  const { tokens } = useTheme();
  return (
    <section style={{ display: 'grid', gap: tokens.spacing.md }}>
      <h2>{title}</h2>
      {children}
    </section>
  );
}

type T = (key: AvailabilityMessageKey) => string;

function ResourceListSection(props: {
  t: T;
  facilityCode: string;
  facilityError: AvailabilityMessageKey | undefined;
  listStatus: 'idle' | 'loading' | 'ready' | 'error';
  listError: TransportError | undefined;
  resources: readonly SchedulingResource[];
  onFacilityChange: (value: string) => void;
  onLoad: () => void;
  onRefresh: () => void;
}) {
  const { t } = props;
  const { tokens } = useTheme();
  return (
    <Section title={t('resourcesSection')}>
      <FormField
        id="load-facilityCode"
        label={t('facilityCode')}
        value={props.facilityCode}
        onChange={props.onFacilityChange}
        placeholder={t('facilityCodePlaceholder')}
        {...(props.facilityError === undefined ? {} : { error: t(props.facilityError) })}
      />
      <div style={{ display: 'flex', gap: tokens.spacing.sm, flexWrap: 'wrap' }}>
        <Button onClick={props.onLoad}>{t('loadResources')}</Button>
        <Button variant="secondary" onClick={props.onRefresh}>{t('refreshResources')}</Button>
      </div>
      {props.listStatus === 'loading' ? <LoadingState /> : null}
      {props.listStatus === 'error' && props.listError !== undefined ? (
        <div data-testid="availability-list-error">
          {StateView.forTransportError(props.listError, { onRetry: props.onRefresh })}
        </div>
      ) : null}
      {props.listStatus === 'ready' && props.resources.length === 0 ? <EmptyState /> : null}
      {props.listStatus === 'ready' && props.resources.length > 0 ? (
        <table aria-label={t('resourcesTable')} data-testid="availability-resources-table">
          <thead>
            <tr>
              <th scope="col">{t('facilityCode')}</th>
              <th scope="col">{t('kind')}</th>
              <th scope="col">{t('resourceCode')}</th>
              <th scope="col">{t('displayName')}</th>
            </tr>
          </thead>
          <tbody>
            {props.resources.map((resource) => (
              <tr key={`${resource.facilityCode ?? ''}:${resource.code ?? ''}`}>
                <td>{resource.facilityCode ?? ''}</td>
                <td>{resource.kind === 'room' ? t('room') : t('clinician')}</td>
                <td>{resource.code ?? ''}</td>
                <td>{resource.displayName ?? ''}</td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : null}
    </Section>
  );
}

function CreateResourceSection(props: {
  t: T;
  draft: ResourceDraft;
  errors: Partial<Record<keyof ResourceDraft, AvailabilityMessageKey>>;
  commandError: TransportError | undefined;
  success: boolean;
  onChange: (draft: ResourceDraft) => void;
  onSubmit: () => void;
  onReload: () => void;
}) {
  const { t, draft, errors } = props;
  const labels = { facilityCode: t('facilityCode'), kind: t('kind'), code: t('resourceCode'), displayName: t('displayName') };
  return (
    <Section title={t('createResourceSection')}>
      {props.commandError !== undefined ? (
        <div data-testid="resource-command-error">
          {StateView.forTransportError(props.commandError, { onRetry: props.onSubmit, onReload: props.onReload })}
          <p>{t(commandMessageKey(props.commandError))}</p>
        </div>
      ) : null}
      {props.success ? <p role="status">{t('resourceCreated')}</p> : null}
      <FieldErrorSummary title={t('errorSummary')} errors={errorLinks('resource', errors, labels, t)} />
      <Form label={t('createResourceSection')} submitLabel={t('createResource')} onSubmit={props.onSubmit}>
        <FormField id="resource-facilityCode" label={t('facilityCode')} value={draft.facilityCode}
          onChange={(value) => props.onChange({ ...draft, facilityCode: value })}
          {...(errors.facilityCode === undefined ? {} : { error: t(errors.facilityCode) })} />
        <label htmlFor="resource-kind">
          {t('kind')}
          <select id="resource-kind" name="kind" aria-label={t('kind')} value={draft.kind}
            onChange={(e) => props.onChange({ ...draft, kind: e.target.value === 'room' ? 'room' : 'clinician' })}>
            <option value="clinician">{t('clinician')}</option>
            <option value="room">{t('room')}</option>
          </select>
        </label>
        <FormField id="resource-code" label={t('resourceCode')} value={draft.code}
          onChange={(value) => props.onChange({ ...draft, code: value })}
          {...(errors.code === undefined ? {} : { error: t(errors.code) })} />
        <FormField id="resource-displayName" label={t('displayName')} value={draft.displayName}
          onChange={(value) => props.onChange({ ...draft, displayName: value })}
          {...(errors.displayName === undefined ? {} : { error: t(errors.displayName) })} />
      </Form>
    </Section>
  );
}

function AddAvailabilitySection(props: {
  t: T;
  resources: readonly SchedulingResource[];
  draft: AvailabilityDraft;
  errors: Partial<Record<keyof AvailabilityDraft, AvailabilityMessageKey>>;
  commandError: TransportError | undefined;
  success: boolean;
  onChange: (draft: AvailabilityDraft) => void;
  onSubmit: () => void;
  onReload: () => void;
}) {
  const { t, draft, errors } = props;
  const labels = { resourceCode: t('availabilityResource'), weekday: t('weekday'), startLocal: t('startLocal'), endLocal: t('endLocal') };
  return (
    <Section title={t('addAvailabilitySection')}>
      <p>{t('localWallClockNote')}</p>
      <p>{t('dstNote')}</p>
      {props.commandError !== undefined ? (
        <div data-testid="availability-command-error">
          {StateView.forTransportError(props.commandError, { onRetry: props.onSubmit, onReload: props.onReload })}
          <p>{t(commandMessageKey(props.commandError))}</p>
        </div>
      ) : null}
      {props.success ? <p role="status">{t('availabilityAdded')}</p> : null}
      <FieldErrorSummary title={t('errorSummary')} errors={errorLinks('availability', errors, labels, t)} />
      <Form label={t('addAvailabilitySection')} submitLabel={t('addAvailability')} onSubmit={props.onSubmit}>
        <label htmlFor="availability-resourceCode">
          {t('availabilityResource')}
          <select id="availability-resourceCode" name="resourceCode" aria-label={t('availabilityResource')} value={draft.resourceCode}
            aria-invalid={errors.resourceCode !== undefined ? true : undefined}
            aria-describedby={errors.resourceCode !== undefined ? 'availability-resourceCode-error' : undefined}
            onChange={(e) => props.onChange({ ...draft, resourceCode: e.target.value })}>
            <option value="">{t('selectResource')}</option>
            {props.resources.map((resource) => {
              const code = resource.code ?? '';
              return <option key={code} value={code}>{code}</option>;
            })}
          </select>
        </label>
        {errors.resourceCode !== undefined ? <p id="availability-resourceCode-error" role="alert">{t(errors.resourceCode)}</p> : null}
        <label htmlFor="availability-weekday">
          {t('weekday')}
          <select id="availability-weekday" name="weekday" aria-label={t('weekday')} value={draft.weekday}
            aria-invalid={errors.weekday !== undefined ? true : undefined}
            aria-describedby={errors.weekday !== undefined ? 'availability-weekday-error' : undefined}
            onChange={(e) => props.onChange({ ...draft, weekday: e.target.value })}>
            {WEEKDAYS.map((day) => (
              <option key={day} value={String(day)}>{t(weekdayLabelKey(day))}</option>
            ))}
          </select>
        </label>
        {errors.weekday !== undefined ? <p id="availability-weekday-error" role="alert">{t(errors.weekday)}</p> : null}
        <FormField id="availability-startLocal" label={t('startLocal')} value={draft.startLocal}
          onChange={(value) => props.onChange({ ...draft, startLocal: value })} placeholder="09:00"
          {...(errors.startLocal === undefined ? {} : { error: t(errors.startLocal) })} />
        <FormField id="availability-endLocal" label={t('endLocal')} value={draft.endLocal}
          onChange={(value) => props.onChange({ ...draft, endLocal: value })} placeholder="17:00"
          {...(errors.endLocal === undefined ? {} : { error: t(errors.endLocal) })} />
      </Form>
    </Section>
  );
}

function CreateVisitTypeSection(props: {
  t: T;
  draft: VisitTypeDraft;
  errors: Partial<Record<keyof VisitTypeDraft, AvailabilityMessageKey>>;
  commandError: TransportError | undefined;
  createdVisitTypes: readonly SchedulingVisitType[];
  onChange: (draft: VisitTypeDraft) => void;
  onSubmit: () => void;
  onReload: () => void;
}) {
  const { t, draft, errors } = props;
  const labels = { code: t('visitTypeCode'), durationMinutes: t('durationMinutes') };
  return (
    <Section title={t('createVisitTypeSection')}>
      {props.commandError !== undefined ? (
        <div data-testid="visit-type-command-error">
          {StateView.forTransportError(props.commandError, { onRetry: props.onSubmit, onReload: props.onReload })}
          <p>{t(commandMessageKey(props.commandError))}</p>
        </div>
      ) : null}
      <FieldErrorSummary title={t('errorSummary')} errors={errorLinks('visitType', errors, labels, t)} />
      <Form label={t('createVisitTypeSection')} submitLabel={t('createVisitType')} onSubmit={props.onSubmit}>
        <FormField id="visitType-code" label={t('visitTypeCode')} value={draft.code}
          onChange={(value) => props.onChange({ ...draft, code: value })}
          {...(errors.code === undefined ? {} : { error: t(errors.code) })} />
        <FormField id="visitType-durationMinutes" label={t('durationMinutes')} value={draft.durationMinutes}
          onChange={(value) => props.onChange({ ...draft, durationMinutes: value })}
          {...(errors.durationMinutes === undefined ? {} : { error: t(errors.durationMinutes) })} />
      </Form>
      <div>
        <h3>{t('createdVisitTypes')}</h3>
        {props.createdVisitTypes.length === 0 ? <p>{t('noneCreated')}</p> : (
          <ul data-testid="created-visit-types">
            {props.createdVisitTypes.map((item) => (
              <li key={item.code ?? ''}>{item.code ?? ''} ({item.durationMinutes ?? 0})</li>
            ))}
          </ul>
        )}
      </div>
    </Section>
  );
}

function BookingRulesSection({ t }: { t: T }) {
  return (
    <Section title={t('bookingRulesSection')}>
      <h3>{t('bookingRulesTitle')}</h3>
      <ul>
        <li>{t('ruleOverlap')}</li>
        <li>{t('ruleLocalClock')}</li>
        <li>{t('ruleVisitTypeDuration')}</li>
      </ul>
      <p>{t('ruleConfigIntro')}</p>
      <ul>
        <li>{t('ruleMinNotice')}</li>
        <li>{t('ruleMaxAdvance')}</li>
        <li>{t('ruleHoldMinutes')}</li>
      </ul>
      <p>{t('dstNote')}</p>
    </Section>
  );
}

/** State, unsaved-change guard, and in-flight-guarded handlers for one organization. */
function useAvailabilityAdmin(organizationId: string) {
  const [facilityCode, setFacilityCode] = useState('');
  const [appliedFacility, setAppliedFacility] = useState<string | undefined>(undefined);
  const [facilityError, setFacilityError] = useState<AvailabilityMessageKey | undefined>(undefined);
  const [resources, setResources] = useState<readonly SchedulingResource[]>([]);
  const [listStatus, setListStatus] = useState<'idle' | 'loading' | 'ready' | 'error'>('idle');
  const [listError, setListError] = useState<TransportError | undefined>(undefined);

  const [resourceDraft, setResourceDraft] = useState<ResourceDraft>({ ...EMPTY_RESOURCE });
  const [resourceErrors, setResourceErrors] = useState<Partial<Record<keyof ResourceDraft, AvailabilityMessageKey>>>({});
  const [resourceCommandError, setResourceCommandError] = useState<TransportError | undefined>(undefined);
  const [resourceSuccess, setResourceSuccess] = useState(false);

  const [availabilityDraft, setAvailabilityDraft] = useState<AvailabilityDraft>({ ...EMPTY_AVAILABILITY });
  const [availabilityErrors, setAvailabilityErrors] = useState<Partial<Record<keyof AvailabilityDraft, AvailabilityMessageKey>>>({});
  const [availabilityCommandError, setAvailabilityCommandError] = useState<TransportError | undefined>(undefined);
  const [availabilitySuccess, setAvailabilitySuccess] = useState(false);

  const [visitTypeDraft, setVisitTypeDraft] = useState<VisitTypeDraft>({ ...EMPTY_VISIT_TYPE });
  const [visitTypeErrors, setVisitTypeErrors] = useState<Partial<Record<keyof VisitTypeDraft, AvailabilityMessageKey>>>({});
  const [visitTypeCommandError, setVisitTypeCommandError] = useState<TransportError | undefined>(undefined);
  const [createdVisitTypes, setCreatedVisitTypes] = useState<readonly SchedulingVisitType[]>([]);

  const loadingRef = useRef(false);
  const creatingResourceRef = useRef(false);
  const addingAvailabilityRef = useRef(false);
  const creatingVisitTypeRef = useRef(false);

  useUnsavedGuard(hasUnsavedDraft(resourceDraft, availabilityDraft, visitTypeDraft, appliedFacility));

  async function loadResourcesFor(code: string): Promise<void> {
    if (loadingRef.current) {
      return;
    }
    loadingRef.current = true;
    setListStatus('loading');
    setListError(undefined);
    try {
      const items = await listResources(code, organizationId);
      setResources(items);
      setAvailabilityDraft((current) =>
        current.resourceCode === '' || items.some((item) => item.code === current.resourceCode)
          ? current
          : { ...current, resourceCode: '' },
      );
      setListStatus('ready');
    } catch (failure: unknown) {
      setListError(toTransportError(failure));
      setListStatus('error');
    } finally {
      loadingRef.current = false;
    }
  }

  async function handleLoad(): Promise<void> {
    if (loadingRef.current) {
      return;
    }
    const trimmed = normalizeCode(facilityCode);
    if (trimmed === '') {
      setFacilityError('facilityCodeRequired');
      return;
    }
    if (!isValidCode(trimmed)) {
      setFacilityError('invalidCode');
      return;
    }
    setFacilityError(undefined);
    setAppliedFacility(trimmed);
    setResourceDraft((current) => ({ ...current, facilityCode: trimmed }));
    await loadResourcesFor(trimmed);
  }

  async function handleRefresh(): Promise<void> {
    if (appliedFacility === undefined) {
      return;
    }
    await loadResourcesFor(appliedFacility);
  }

  async function handleCreateResource(): Promise<void> {
    if (creatingResourceRef.current) {
      return;
    }
    setResourceSuccess(false);
    setResourceCommandError(undefined);
    const errors = validateResourceDraft(resourceDraft);
    setResourceErrors(errors);
    if (hasErrors(errors)) {
      return;
    }
    const target = normalizeCode(resourceDraft.facilityCode);
    creatingResourceRef.current = true;
    try {
      await createResource({ facilityCode: target, kind: resourceDraft.kind, code: normalizeCode(resourceDraft.code), displayName: resourceDraft.displayName.trim() }, organizationId);
      setResourceSuccess(true);
      setResourceDraft({ ...EMPTY_RESOURCE, facilityCode: target, kind: 'clinician' });
      setAppliedFacility(target);
      setFacilityCode(target);
      await loadResourcesFor(target);
    } catch (failure: unknown) {
      setResourceCommandError(toTransportError(failure));
    } finally {
      creatingResourceRef.current = false;
    }
  }

  async function handleAddAvailability(): Promise<void> {
    if (addingAvailabilityRef.current) {
      return;
    }
    setAvailabilitySuccess(false);
    setAvailabilityCommandError(undefined);
    const errors = validateAvailabilityDraft(availabilityDraft);
    setAvailabilityErrors(errors);
    const weekday = parseWeekday(availabilityDraft.weekday);
    if (weekday === undefined || hasErrors(errors)) {
      return;
    }
    addingAvailabilityRef.current = true;
    try {
      await addAvailability(normalizeCode(availabilityDraft.resourceCode), { weekday, startLocal: availabilityDraft.startLocal.trim(), endLocal: availabilityDraft.endLocal.trim() }, organizationId);
      setAvailabilitySuccess(true);
      setAvailabilityDraft({ ...EMPTY_AVAILABILITY, resourceCode: availabilityDraft.resourceCode });
    } catch (failure: unknown) {
      setAvailabilityCommandError(toTransportError(failure));
    } finally {
      addingAvailabilityRef.current = false;
    }
  }

  async function handleCreateVisitType(): Promise<void> {
    if (creatingVisitTypeRef.current) {
      return;
    }
    setVisitTypeCommandError(undefined);
    const errors = validateVisitTypeDraft(visitTypeDraft);
    setVisitTypeErrors(errors);
    const durationMinutes = parseDurationMinutes(visitTypeDraft.durationMinutes);
    if (durationMinutes === undefined || hasErrors(errors)) {
      return;
    }
    creatingVisitTypeRef.current = true;
    try {
      const created = await createVisitType({ code: normalizeCode(visitTypeDraft.code), durationMinutes }, organizationId);
      setCreatedVisitTypes((current) => [...current, created]);
      setVisitTypeDraft({ ...EMPTY_VISIT_TYPE });
    } catch (failure: unknown) {
      setVisitTypeCommandError(toTransportError(failure));
    } finally {
      creatingVisitTypeRef.current = false;
    }
  }

  return {
    facilityCode, setFacilityCode, facilityError, setFacilityError, resources, listStatus, listError,
    resourceDraft, setResourceDraft, resourceErrors, resourceCommandError, resourceSuccess,
    availabilityDraft, setAvailabilityDraft, availabilityErrors, availabilityCommandError, availabilitySuccess,
    visitTypeDraft, setVisitTypeDraft, visitTypeErrors, visitTypeCommandError, createdVisitTypes,
    handleLoad, handleRefresh, handleCreateResource, handleAddAvailability, handleCreateVisitType,
  };
}

/** Page state per active organization; remounted by key on org switch. */
function AvailabilityContent({ organizationId }: { organizationId: string }) {
  const { locale } = useI18n();
  const { tokens } = useTheme();
  const t = (key: AvailabilityMessageKey) => availabilityText(locale, key);
  const state = useAvailabilityAdmin(organizationId);
  const onReload = () => void state.handleRefresh();

  return (
    <div className="page" data-testid="availability-admin-page" style={{ display: 'grid', gap: tokens.spacing.lg }}>
      <header style={{ display: 'grid', gap: tokens.spacing.sm }}>
        <h1>{t('pageTitle')}</h1>
        <p>{t('pageLead')}</p>
        <p data-testid="availability-local-clock-note">{t('localWallClockNote')}</p>
      </header>

      <ResourceListSection t={t} facilityCode={state.facilityCode} facilityError={state.facilityError} listStatus={state.listStatus} listError={state.listError} resources={state.resources}
        onFacilityChange={(value) => { state.setFacilityCode(value); state.setFacilityError(undefined); }}
        onLoad={() => void state.handleLoad()} onRefresh={onReload} />

      <CreateResourceSection t={t} draft={state.resourceDraft} errors={state.resourceErrors} commandError={state.resourceCommandError} success={state.resourceSuccess}
        onChange={state.setResourceDraft} onSubmit={() => void state.handleCreateResource()} onReload={onReload} />

      <AddAvailabilitySection t={t} resources={state.resources} draft={state.availabilityDraft} errors={state.availabilityErrors} commandError={state.availabilityCommandError} success={state.availabilitySuccess}
        onChange={state.setAvailabilityDraft} onSubmit={() => void state.handleAddAvailability()} onReload={onReload} />

      <CreateVisitTypeSection t={t} draft={state.visitTypeDraft} errors={state.visitTypeErrors} commandError={state.visitTypeCommandError} createdVisitTypes={state.createdVisitTypes}
        onChange={state.setVisitTypeDraft} onSubmit={() => void state.handleCreateVisitType()} onReload={onReload} />

      <BookingRulesSection t={t} />
    </div>
  );
}

/**
 * Tenant-scoped availability administration page. Remounted when the active
 * organization changes so no prior tenant's resources or drafts leak.
 */
export function AvailabilityAdminPage() {
  const organizationId = useActiveOrganization();
  return <AvailabilityContent key={organizationId} organizationId={organizationId} />;
}
