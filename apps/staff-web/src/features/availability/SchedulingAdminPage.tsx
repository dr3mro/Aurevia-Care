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
import type { AvailabilityResponse, SchedulingResourceResponse, VisitTypeResponse } from './api';
import {
  SUPPORTED_BOOKING_RULES,
  WEEKDAY_OPTIONS,
  normalizeCode,
  parseDurationMinutes,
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

interface Props {
  organizationId: string;
}

function SchedulingAdminContent({ organizationId }: Props): ReactNode {
  const { locale } = useI18n();
  const { tokens } = useTheme();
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
  const [createdVisitTypes, setCreatedVisitTypes] = useState<VisitTypeResponse[]>([]);

  const [availabilityDraft, setAvailabilityDraft] = useState<AvailabilityDraft>(EMPTY_AVAILABILITY);
  const [availabilityErrors, setAvailabilityErrors] = useState<Partial<Record<keyof AvailabilityDraft, string>>>({});
  const [availabilityCommandError, setAvailabilityCommandError] = useState<TransportError | undefined>(undefined);
  const [availabilityNotice, setAvailabilityNotice] = useState<string | undefined>(undefined);
  const [createdWindows, setCreatedWindows] = useState<AvailabilityResponse[]>([]);

  async function handleLoadFacility() {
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
      // Facility timezone lookup is advisory; resource loading still works.
      setFacilityTimeZone(undefined);
      setFacilityLookupError(asSchedulingTransportError(failure));
    }
    setLoadedFacilityCode(code);
    setResourceDraft((current) => ({ ...current, facilityCode: code }));
    setResourcesReload((value) => value + 1);
  }

  function resourceErrorLinks(): FieldErrorLink[] {
    const links: FieldErrorLink[] = [];
    const pairs: [keyof ResourceDraft, string][] = [
      ['facilityCode', 'resource-facilityCode'],
      ['kind', 'resource-kind'],
      ['code', 'resource-code'],
      ['displayName', 'resource-displayName'],
    ];
    for (const [field, id] of pairs) {
      const key = resourceErrors[field];
      if (key) {
        links.push({
          id,
          label: schedulingAdminText(locale, field === 'kind' ? 'resourceKind' : field === 'code' ? 'resourceCode' : field === 'facilityCode' ? 'resourceFacilityCode' : field),
          message: validationText(locale, key as never),
        });
      }
    }
    return links;
  }

  async function handleCreateResource() {
    const next = validateResourceDraft(resourceDraft);
    setResourceErrors(next as Record<string, string>);
    if (Object.keys(next).length > 0) {
      return;
    }
    setResourceCommandError(undefined);
    try {
      const created = await createSchedulingResource(resourceDraft, organizationId);
      setResourceNotice(
        schedulingAdminMessage(locale, 'resourceCreated', { code: created.code ?? normalizeCode(resourceDraft.code) }),
      );
      setResourceDraft((current) => ({ ...EMPTY_RESOURCE, facilityCode: current.facilityCode, kind: current.kind }));
      setLoadedFacilityCode(normalizeCode(resourceDraft.facilityCode));
      setResourcesReload((value) => value + 1);
    } catch (failure) {
      setResourceCommandError(asSchedulingTransportError(failure));
    }
  }

  function visitTypeErrorLinks(): FieldErrorLink[] {
    const links: FieldErrorLink[] = [];
    if (visitTypeErrors.code) {
      links.push({ id: 'visitType-code', label: schedulingAdminText(locale, 'visitTypeCode'), message: validationText(locale, visitTypeErrors.code as never) });
    }
    if (visitTypeErrors.durationMinutes) {
      links.push({ id: 'visitType-duration', label: schedulingAdminText(locale, 'durationMinutes'), message: validationText(locale, visitTypeErrors.durationMinutes as never) });
    }
    return links;
  }

  async function handleCreateVisitType() {
    const next = validateVisitTypeDraft(visitTypeDraft);
    setVisitTypeErrors(next as Record<string, string>);
    if (Object.keys(next).length > 0) {
      return;
    }
    setVisitTypeCommandError(undefined);
    try {
      const created = await createVisitType(visitTypeDraft, organizationId);
      const duration = created.durationMinutes ?? parseDurationMinutes(visitTypeDraft.durationMinutes) ?? 0;
      setCreatedVisitTypes((current) => [created, ...current.filter((item) => item.code !== created.code)]);
      setVisitTypeNotice(
        schedulingAdminMessage(locale, 'visitTypeCreated', {
          code: created.code ?? normalizeCode(visitTypeDraft.code),
          minutes: duration,
        }),
      );
      setVisitTypeDraft(EMPTY_VISIT_TYPE);
    } catch (failure) {
      setVisitTypeCommandError(asSchedulingTransportError(failure));
    }
  }

  function availabilityErrorLinks(): FieldErrorLink[] {
    const links: FieldErrorLink[] = [];
    const pairs: [keyof AvailabilityDraft, string, 'weekday' | 'startLocal' | 'endLocal'][] = [
      ['weekday', 'availability-weekday', 'weekday'],
      ['startLocal', 'availability-start', 'startLocal'],
      ['endLocal', 'availability-end', 'endLocal'],
    ];
    for (const [field, id, labelKey] of pairs) {
      const key = availabilityErrors[field];
      if (key) {
        links.push({ id, label: schedulingAdminText(locale, labelKey), message: validationText(locale, key as never) });
      }
    }
    return links;
  }

  async function handleAddAvailability() {
    const next = validateAvailabilityDraft(availabilityDraft);
    setAvailabilityErrors(next as Record<string, string>);
    if (Object.keys(next).length > 0) {
      return;
    }
    if (selectedResourceCode.trim() === '') {
      return;
    }
    setAvailabilityCommandError(undefined);
    try {
      const created = await addResourceAvailability(selectedResourceCode, availabilityDraft, organizationId);
      setCreatedWindows((current) => [created, ...current]);
      setAvailabilityNotice(
        schedulingAdminMessage(locale, 'availabilityAdded', {
          code: selectedResourceCode,
          weekday: weekdayLabel(locale, created.weekday ?? Number(availabilityDraft.weekday)),
          start: created.startLocal ?? availabilityDraft.startLocal,
          end: created.endLocal ?? availabilityDraft.endLocal,
        }),
      );
      setAvailabilityDraft((current) => ({ ...EMPTY_AVAILABILITY, weekday: current.weekday }));
    } catch (failure) {
      setAvailabilityCommandError(asSchedulingTransportError(failure));
    }
  }

  const hasLoadedFacility = loadedFacilityCode !== '';

  return (
    <main style={{ display: 'grid', gap: tokens.spacing.lg }}>
      <header style={{ display: 'grid', gap: tokens.spacing.sm }}>
        <h1 style={{ margin: 0 }}>{schedulingAdminText(locale, 'pageTitle')}</h1>
        <p style={{ margin: 0 }}>{schedulingAdminText(locale, 'pageIntro')}</p>
      </header>

      <section aria-labelledby="scheduling-facility-heading" style={{ display: 'grid', gap: tokens.spacing.sm }}>
        <h2 id="scheduling-facility-heading" style={{ margin: 0 }}>{schedulingAdminText(locale, 'facilityCode')}</h2>
        <Form
          onSubmit={() => {
            void handleLoadFacility();
          }}
        >
          <FormField
            id="scheduling-facility-code"
            label={schedulingAdminText(locale, 'facilityCode')}
            value={facilityInput}
            onChange={(value) => {
              setFacilityInput(value);
              setFacilityLookupError(undefined);
            }}
          />
          <Button type="submit">{schedulingAdminText(locale, 'loadResources')}</Button>
        </Form>
        {hasLoadedFacility ? (
          <p>
            <strong>{schedulingAdminText(locale, 'facilityTimeZone')}:</strong>{' '}
            <span>{facilityTimeZone ?? schedulingAdminText(locale, 'localTimeHint')}</span>
          </p>
        ) : null}
        {facilityLookupError ? (
          <p role="status">{facilityLookupError.kind}{facilityLookupError.code ? ` (${facilityLookupError.code})` : ''}</p>
        ) : null}
        <p>{schedulingAdminText(locale, 'dstNote')}</p>
      </section>

      <section aria-labelledby="scheduling-resources-heading" style={{ display: 'grid', gap: tokens.spacing.sm }}>
        <h2 id="scheduling-resources-heading" style={{ margin: 0 }}>{schedulingAdminText(locale, 'resourcesSection')}</h2>
        <p style={{ margin: 0 }}>{schedulingAdminText(locale, 'resourcesIntro')}</p>

        {hasLoadedFacility ? (
          <ApiPage
            resource={{
              label: schedulingAdminText(locale, 'resourcesSection'),
              load: () => listSchedulingResources(loadedFacilityCode, organizationId),
              deps: [loadedFacilityCode, organizationId, resourcesReload],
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
                            <Button
                              type="button"
                              onClick={() => {
                                setSelectedResourceCode(code);
                              }}
                            >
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
          onSubmit={() => {
            void handleCreateResource();
          }}
        >
          <FieldErrorSummary
            errors={resourceErrorLinks()}
            title={schedulingAdminText(locale, 'errorSummary')}
          />
          <FormField
            id="resource-facilityCode"
            label={schedulingAdminText(locale, 'resourceFacilityCode')}
            value={resourceDraft.facilityCode}
            onChange={(value) => setResourceDraft((current) => ({ ...current, facilityCode: value }))}
            error={resourceErrors.facilityCode ? validationText(locale, resourceErrors.facilityCode as never) : undefined}
          />
          <label htmlFor="resource-kind">
            {schedulingAdminText(locale, 'resourceKind')}
            <select
              id="resource-kind"
              value={resourceDraft.kind}
              onChange={(event) =>
                setResourceDraft((current) => ({
                  ...current,
                  kind: event.target.value === 'room' ? 'room' : 'clinician',
                }))
              }
            >
              <option value="clinician">{schedulingAdminText(locale, 'clinician')}</option>
              <option value="room">{schedulingAdminText(locale, 'room')}</option>
            </select>
          </label>
          {resourceErrors.kind ? <p role="alert">{validationText(locale, resourceErrors.kind as never)}</p> : null}
          <FormField
            id="resource-code"
            label={schedulingAdminText(locale, 'resourceCode')}
            value={resourceDraft.code}
            onChange={(value) => setResourceDraft((current) => ({ ...current, code: value }))}
            error={resourceErrors.code ? validationText(locale, resourceErrors.code as never) : undefined}
          />
          <FormField
            id="resource-displayName"
            label={schedulingAdminText(locale, 'displayName')}
            value={resourceDraft.displayName}
            onChange={(value) => setResourceDraft((current) => ({ ...current, displayName: value }))}
            error={resourceErrors.displayName ? validationText(locale, resourceErrors.displayName as never) : undefined}
          />
          <Button type="submit">{schedulingAdminText(locale, 'createResource')}</Button>
        </Form>
        {resourceCommandError ? (
          <p role="alert">
            {resourceCommandError.kind}
            {resourceCommandError.code ? ` (${resourceCommandError.code})` : ''}
          </p>
        ) : null}
        {resourceNotice ? <p role="status">{resourceNotice}</p> : null}
      </section>

      <section aria-labelledby="scheduling-availability-heading" style={{ display: 'grid', gap: tokens.spacing.sm }}>
        <h2 id="scheduling-availability-heading" style={{ margin: 0 }}>{schedulingAdminText(locale, 'availabilitySection')}</h2>
        <p style={{ margin: 0 }}>{schedulingAdminText(locale, 'availabilityIntro')}</p>
        {hasLoadedFacility ? (
          <label htmlFor="availability-resource">
            {schedulingAdminText(locale, 'selectedResource')}
            <input
              id="availability-resource"
              value={selectedResourceCode}
              onChange={(event) => setSelectedResourceCode(event.target.value)}
              placeholder={schedulingAdminText(locale, 'resourceCode')}
            />
          </label>
        ) : (
          <p>{schedulingAdminText(locale, 'noResourceSelected')}</p>
        )}
        <p>{schedulingAdminText(locale, 'localTimeHint')}</p>
        <p>{schedulingAdminText(locale, 'dstNote')}</p>
        <Form
          onSubmit={() => {
            void handleAddAvailability();
          }}
        >
          <FieldErrorSummary
            errors={availabilityErrorLinks()}
            title={schedulingAdminText(locale, 'errorSummary')}
          />
          <label htmlFor="availability-weekday">
            {schedulingAdminText(locale, 'weekday')}
            <select
              id="availability-weekday"
              value={availabilityDraft.weekday}
              onChange={(event) => setAvailabilityDraft((current) => ({ ...current, weekday: event.target.value }))}
            >
              {WEEKDAY_OPTIONS.map((option) => (
                <option key={option.value} value={String(option.value)}>
                  {weekdayText(locale, option.key)}
                </option>
              ))}
            </select>
          </label>
          {availabilityErrors.weekday ? <p role="alert">{validationText(locale, availabilityErrors.weekday as never)}</p> : null}
          <FormField
            id="availability-start"
            label={schedulingAdminText(locale, 'startLocal')}
            value={availabilityDraft.startLocal}
            onChange={(value) => setAvailabilityDraft((current) => ({ ...current, startLocal: value }))}
            hint={schedulingAdminText(locale, 'localTimeHint')}
            error={availabilityErrors.startLocal ? validationText(locale, availabilityErrors.startLocal as never) : undefined}
          />
          <FormField
            id="availability-end"
            label={schedulingAdminText(locale, 'endLocal')}
            value={availabilityDraft.endLocal}
            onChange={(value) => setAvailabilityDraft((current) => ({ ...current, endLocal: value }))}
            hint={schedulingAdminText(locale, 'localTimeHint')}
            error={availabilityErrors.endLocal ? validationText(locale, availabilityErrors.endLocal as never) : undefined}
          />
          <Button type="submit">{schedulingAdminText(locale, 'addAvailability')}</Button>
        </Form>
        {availabilityCommandError ? (
          <p role="alert">
            {availabilityCommandError.kind}
            {availabilityCommandError.code ? ` (${availabilityCommandError.code})` : ''}
          </p>
        ) : null}
        {availabilityNotice ? <p role="status">{availabilityNotice}</p> : null}

        <h3 style={{ margin: 0 }}>{schedulingAdminText(locale, 'createdWindows')}</h3>
        {createdWindows.length === 0 ? (
          <p>{schedulingAdminText(locale, 'noWindowsCreated')}</p>
        ) : (
          <ul>
            {createdWindows.map((window, index) => (
              <li key={`${window.resourceCode ?? ''}-${window.weekday ?? 0}-${window.startLocal ?? ''}-${window.endLocal ?? ''}-${index}`}>
                <MixedScriptText text={window.resourceCode ?? ''} lang="en" /> — {weekdayLabel(locale, window.weekday ?? 1)} {window.startLocal ?? ''}–{window.endLocal ?? ''}
              </li>
            ))}
          </ul>
        )}
      </section>

      <section aria-labelledby="scheduling-visit-types-heading" style={{ display: 'grid', gap: tokens.spacing.sm }}>
        <h2 id="scheduling-visit-types-heading" style={{ margin: 0 }}>{schedulingAdminText(locale, 'visitTypesSection')}</h2>
        <p style={{ margin: 0 }}>{schedulingAdminText(locale, 'visitTypesIntro')}</p>
        <Form
          onSubmit={() => {
            void handleCreateVisitType();
          }}
        >
          <FieldErrorSummary errors={visitTypeErrorLinks()} title={schedulingAdminText(locale, 'errorSummary')} />
          <FormField
            id="visitType-code"
            label={schedulingAdminText(locale, 'visitTypeCode')}
            value={visitTypeDraft.code}
            onChange={(value) => setVisitTypeDraft((current) => ({ ...current, code: value }))}
            error={visitTypeErrors.code ? validationText(locale, visitTypeErrors.code as never) : undefined}
          />
          <FormField
            id="visitType-duration"
            label={schedulingAdminText(locale, 'durationMinutes')}
            value={visitTypeDraft.durationMinutes}
            onChange={(value) => setVisitTypeDraft((current) => ({ ...current, durationMinutes: value }))}
            error={visitTypeErrors.durationMinutes ? validationText(locale, visitTypeErrors.durationMinutes as never) : undefined}
          />
          <Button type="submit">{schedulingAdminText(locale, 'createVisitType')}</Button>
        </Form>
        {visitTypeCommandError ? (
          <p role="alert">
            {visitTypeCommandError.kind}
            {visitTypeCommandError.code ? ` (${visitTypeCommandError.code})` : ''}
          </p>
        ) : null}
        {visitTypeNotice ? <p role="status">{visitTypeNotice}</p> : null}

        <h3 style={{ margin: 0 }}>{schedulingAdminText(locale, 'createdVisitTypes')}</h3>
        {createdVisitTypes.length === 0 ? (
          <p>{schedulingAdminText(locale, 'noVisitTypesCreated')}</p>
        ) : (
          <ul>
            {createdVisitTypes.map((item) => (
              <li key={item.code ?? ''}>
                <MixedScriptText text={item.code ?? ''} lang="en" /> — {item.durationMinutes ?? 0}
              </li>
            ))}
          </ul>
        )}
      </section>

      <section aria-labelledby="scheduling-rules-heading" style={{ display: 'grid', gap: tokens.spacing.sm }}>
        <h2 id="scheduling-rules-heading" style={{ margin: 0 }}>{schedulingAdminText(locale, 'bookingRulesSection')}</h2>
        <p style={{ margin: 0 }}>{schedulingAdminText(locale, 'bookingRulesIntro')}</p>
        <ul>
          {SUPPORTED_BOOKING_RULES.map((rule) => (
            <li key={rule}>{bookingRuleText(locale, rule)}</li>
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
