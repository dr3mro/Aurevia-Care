/**
 * API client for the clinic visit worklist screen.
 *
 * Builds tenant-scoped request descriptors and sends commands through the
 * shared transport. Every mutating command carries an Idempotency-Key and every
 * versioned command carries If-Match via the request builder.
 */
import { buildRequestDescriptor } from '../../api/client';
import type { RequestDescriptor, RequestMeta } from '../../api/client';
import { send } from '../../api/transport';
import { normalizeIdentifiers } from './domain';
import type {
  AppointmentSummary,
  IntakeInput,
  RecordVitalsInput,
  Verification,
  VerifyIdentityInput,
  VitalEntryRecord,
  WorklistItem,
} from './domain';

/** Command path not present in the generated path union. */
type CommandPath = string;

/** Build a POST descriptor for a command path, preserving shared header rules. */
function commandDescriptor(
  path: CommandPath,
  meta: RequestMeta,
  body?: Record<string, unknown>,
): RequestDescriptor {
  const base = buildRequestDescriptor('POST', '/api/v1/appointments', meta, body);
  return { ...base, url: path };
}

/** Send a GET descriptor, forwarding an optional AbortSignal cleanly. */
function sendGet<T>(descriptor: RequestDescriptor, signal?: AbortSignal): Promise<T> {
  return signal === undefined ? send<T>(descriptor) : send<T>(descriptor, { signal });
}

/** GET worklist rows for a facility in the active organization. */
export async function listWorklist(
  facilityCode: string,
  organizationId: string,
  limit?: number,
  signal?: AbortSignal,
): Promise<WorklistItem[]> {
  const base = buildRequestDescriptor('GET', '/api/v1/clinic/worklist', {
    activeOrganization: organizationId,
  });
  const params = new URLSearchParams({ facilityCode });
  if (limit !== undefined) {
    params.set('limit', String(limit));
  }
  return sendGet<WorklistItem[]>({ ...base, url: `${base.url}?${params.toString()}` }, signal);
}

/** Record identity verification evidence (CLN-02). */
export async function verifyIdentity(
  input: VerifyIdentityInput,
  organizationId: string,
): Promise<Verification> {
  const isAlternate = input.method === 'documented_alternate';
  const trimmedCode = input.alternateCode.trim();
  const trimmedReason = input.alternateReason.trim();
  return send<Verification>(
    commandDescriptor(
      '/api/v1/clinic/verifications',
      { activeOrganization: organizationId, idempotencyKey: crypto.randomUUID() },
      {
        appointmentId: input.appointmentId.trim(),
        identifiers: isAlternate ? [] : normalizeIdentifiers(input.identifiers),
        method: input.method,
        alternateCode: isAlternate && trimmedCode.length > 0 ? trimmedCode : null,
        alternateReason: isAlternate && trimmedReason.length > 0 ? trimmedReason : null,
      },
    ),
  );
}

/**
 * Record a clinician-observed vital sign via the CLN-03 chart-entry endpoint.
 *
 * Sends `clinicalAuthor: null` so the server derives `dataEntryActor` from the
 * authenticated session without failing author-subject validation.
 */
export async function recordVitals(
  input: RecordVitalsInput,
  organizationId: string,
): Promise<VitalEntryRecord> {
  return send<VitalEntryRecord>(
    commandDescriptor(
      '/api/v1/chart/records/entries',
      { activeOrganization: organizationId, idempotencyKey: crypto.randomUUID() },
      {
        patientId: input.patientId,
        encounterId: input.encounterId,
        type: 'VITAL',
        originalText: input.originalText,
        originalCode: null,
        codeSystem: null,
        source: 'CLINICIAN_OBSERVED',
        presence: 'PRESENT',
        unknownReason: null,
        effectiveFrom: null,
        effectiveTo: null,
        measuredAt: input.measuredAt,
        value: input.value,
        unit: input.unit,
        clinicalAuthor: null,
      },
    ),
  );
}

/** Check a verified appointment in (CLN-02). */
export async function checkInAppointment(
  appointmentId: string,
  appointmentVersion: number,
  organizationId: string,
): Promise<WorklistItem> {
  return send<WorklistItem>(
    commandDescriptor(
      `/api/v1/clinic/appointments/${encodeURIComponent(appointmentId)}/check-in`,
      { activeOrganization: organizationId, idempotencyKey: crypto.randomUUID(), ifMatch: appointmentVersion },
      {},
    ),
  );
}

/** Open the clinical encounter for a verified appointment (CLN-02). */
export async function openEncounter(
  appointmentId: string,
  appointmentVersion: number,
  organizationId: string,
): Promise<AppointmentSummary> {
  return send<AppointmentSummary>(
    commandDescriptor(
      `/api/v1/clinic/appointments/${encodeURIComponent(appointmentId)}/open-encounter`,
      { activeOrganization: organizationId, idempotencyKey: crypto.randomUUID(), ifMatch: appointmentVersion },
      {},
    ),
  );
}

/** Register an unscheduled walk-in intake (CLN-02). */
export async function createIntake(
  input: IntakeInput,
  organizationId: string,
): Promise<WorklistItem> {
  return send<WorklistItem>(
    commandDescriptor(
      '/api/v1/clinic/worklist/intake',
      { activeOrganization: organizationId, idempotencyKey: crypto.randomUUID() },
      {
        facilityCode: input.facilityCode,
        patientId: input.patientId,
        reason: input.reason,
      },
    ),
  );
}

/** Assign a worklist item to an active member (CLN-02). */
export async function assignWorklistItem(
  itemId: string,
  version: number,
  assigneeSubject: string,
  organizationId: string,
): Promise<WorklistItem> {
  return send<WorklistItem>(
    commandDescriptor(
      `/api/v1/clinic/worklist/${encodeURIComponent(itemId)}/assign`,
      { activeOrganization: organizationId, idempotencyKey: crypto.randomUUID(), ifMatch: version },
      { assigneeSubject },
    ),
  );
}

/** Hand off a worklist item to another active member (CLN-02). */
export async function handoffWorklistItem(
  command: { itemId: string; version: number; toSubject: string; reason: string; organizationId: string },
): Promise<WorklistItem> {
  return send<WorklistItem>(
    commandDescriptor(
      `/api/v1/clinic/worklist/${encodeURIComponent(command.itemId)}/handoff`,
      { activeOrganization: command.organizationId, idempotencyKey: crypto.randomUUID(), ifMatch: command.version },
      { toSubject: command.toSubject, reason: command.reason },
    ),
  );
}

/** Read an appointment so the UI can use its current version for If-Match. */
export async function getAppointment(
  appointmentId: string,
  organizationId: string,
  signal?: AbortSignal,
): Promise<{ appointment: AppointmentSummary }> {
  const base = buildRequestDescriptor('GET', '/api/v1/appointments/{id}', {
    activeOrganization: organizationId,
  });
  return sendGet<{ appointment: AppointmentSummary }>(
    {
      ...base,
      url: `/api/v1/appointments/${encodeURIComponent(appointmentId)}`,
    },
    signal,
  );
}

/** Start an appointment encounter (appointment command). */
export async function startAppointment(
  appointmentId: string,
  version: number,
  organizationId: string,
): Promise<AppointmentSummary> {
  return send<AppointmentSummary>(
    commandDescriptor(
      `/api/v1/appointments/${encodeURIComponent(appointmentId)}/start`,
      { activeOrganization: organizationId, idempotencyKey: crypto.randomUUID(), ifMatch: version },
      {},
    ),
  );
}

/** Complete an appointment (no reason required by API). */
export async function completeAppointment(
  appointmentId: string,
  version: number,
  organizationId: string,
): Promise<AppointmentSummary> {
  return send<AppointmentSummary>(
    commandDescriptor(
      `/api/v1/appointments/${encodeURIComponent(appointmentId)}/complete`,
      { activeOrganization: organizationId, idempotencyKey: crypto.randomUUID(), ifMatch: version },
      {},
    ),
  );
}

/** Record a no-show with a required reason. */
export async function noShowAppointment(
  appointmentId: string,
  version: number,
  reason: string,
  organizationId: string,
): Promise<AppointmentSummary> {
  return send<AppointmentSummary>(
    commandDescriptor(
      `/api/v1/appointments/${encodeURIComponent(appointmentId)}/no-show`,
      { activeOrganization: organizationId, idempotencyKey: crypto.randomUUID(), ifMatch: version },
      { reason },
    ),
  );
}

/** Reschedule an appointment; overrideReason is optional unless overriding availability. */
export async function rescheduleAppointment(command: {
  appointmentId: string;
  version: number;
  startsAt: string;
  overrideReason: string | null;
  organizationId: string;
}): Promise<AppointmentSummary> {
  const trimmedReason = command.overrideReason === null ? '' : command.overrideReason.trim();
  const overrideReason = trimmedReason.length > 0 ? trimmedReason : null;
  return send<AppointmentSummary>(
    commandDescriptor(
      `/api/v1/appointments/${encodeURIComponent(command.appointmentId)}/reschedule`,
      {
        activeOrganization: command.organizationId,
        idempotencyKey: crypto.randomUUID(),
        ifMatch: command.version,
      },
      {
        startsAt: command.startsAt,
        clinicianCode: null,
        roomCode: null,
        overrideReason,
      },
    ),
  );
}

