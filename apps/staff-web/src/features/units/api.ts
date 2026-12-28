/**
 * Care-unit service-profile API client (MSG-06).
 *
 * Builds tenant-scoped request descriptors for profile history, availability,
 * supervisor snapshot, draft publication and approval. Command sub-paths are
 * not all published as typed ApiPath entries, so the shared builder supplies
 * tenant/correlation/idempotency/version headers and the URL is overridden.
 */
import { buildRequestDescriptor } from '../../api/client';
import type { ApiPath, RequestDescriptor, RequestMeta } from '../../api/client';
import { send, TransportError } from '../../api/transport';
import {
  parseProfileHistory,
  parseServiceAvailability,
  parseServiceProfile,
  parseSupervisorSnapshot,
  splitCommaList,
  splitWindowLines,
  parseInstructionLines,
} from './domain';
import type {
  ProfileHistory,
  PublishProfileDraft,
  ServiceAvailability,
  ServiceProfile,
  SupervisorSnapshot,
  UnitAdminData,
} from './domain';

/** A contract path used only to source shared header construction. */
const HEADER_SOURCE_PATH: ApiPath = '/api/v1/facilities';

/** Build a descriptor for a care-unit route without widening ApiPath. */
function descriptor(
  method: 'GET' | 'POST',
  path: string,
  meta: RequestMeta,
  body?: Record<string, unknown>,
): RequestDescriptor {
  const base = buildRequestDescriptor('POST', HEADER_SOURCE_PATH, meta, body);
  return { ...base, url: path, method };
}

/** Raise a typed error when a response cannot be mapped to the expected shape. */
function invalidShape(correlationId?: string): TransportError {
  return new TransportError('server', {
    correlationId,
    code: 'INVALID_RESPONSE',
    retryAfterSeconds: undefined,
  });
}

/** True when a missing effective profile is the expected empty condition. */
function isMissingProfile(error: unknown): boolean {
  return error instanceof TransportError && error.kind === 'not-found';
}

/** Read version history for a care unit. */
export async function getProfileHistory(
  unitId: string,
  organizationId: string,
  signal?: AbortSignal,
): Promise<ProfileHistory> {
  const desc = descriptor('GET', `/api/v1/care-units/${encodeURIComponent(unitId)}/service-profile/versions`, {
    activeOrganization: organizationId,
  });
  const payload = await (signal === undefined ? send(desc) : send(desc, { signal }));
  const parsed = parseProfileHistory(payload);
  if (parsed === null) {
    throw invalidShape();
  }
  return parsed;
}

/** Read availability for a care unit. Returns null when no effective profile exists. */
export async function getAvailability(
  unitId: string,
  organizationId: string,
  signal?: AbortSignal,
): Promise<ServiceAvailability | null> {
  const desc = descriptor('GET', `/api/v1/care-units/${encodeURIComponent(unitId)}/availability`, {
    activeOrganization: organizationId,
  });
  try {
    const payload = await (signal === undefined ? send(desc) : send(desc, { signal }));
    const parsed = parseServiceAvailability(payload);
    if (parsed === null) {
      throw invalidShape();
    }
    return parsed;
  } catch (error: unknown) {
    if (isMissingProfile(error)) {
      return null;
    }
    throw error;
  }
}

/** Read the supervisor snapshot for a care unit. */
export async function getSupervisorSnapshot(
  unitId: string,
  organizationId: string,
  signal?: AbortSignal,
): Promise<SupervisorSnapshot> {
  const desc = descriptor('GET', `/api/v1/care-units/${encodeURIComponent(unitId)}/supervisor-snapshot`, {
    activeOrganization: organizationId,
  });
  const payload = await (signal === undefined ? send(desc) : send(desc, { signal }));
  const parsed = parseSupervisorSnapshot(payload);
  if (parsed === null) {
    throw invalidShape();
  }
  return parsed;
}

/** Load the composite admin data for one care unit. */
export async function getUnitAdminData(
  unitId: string,
  organizationId: string,
  signal?: AbortSignal,
): Promise<UnitAdminData> {
  const [history, availability, supervisor] = await Promise.all([
    getProfileHistory(unitId, organizationId, signal),
    getAvailability(unitId, organizationId, signal),
    getSupervisorSnapshot(unitId, organizationId, signal),
  ]);
  return { history, availability, supervisor };
}

/** Publish a new draft service-profile version. */
export async function publishServiceProfile(
  unitId: string,
  draft: PublishProfileDraft,
  organizationId: string,
  idempotencyKey: string,
): Promise<ServiceProfile> {
  const body: Record<string, unknown> = {
    unitId,
    timeZone: draft.timeZone.trim(),
    windows: splitWindowLines(draft.windowsText),
    responseTargetMinutes: Number(draft.responseTargetMinutes),
    queueOwner: draft.queueOwner.trim(),
    backupCoverage: splitCommaList(draft.backupCoverageText),
    escalationChannel: draft.escalationChannel.trim(),
    urgentChannel: draft.urgentChannel.trim(),
    downtimeChannel: draft.downtimeChannel.trim(),
    topics: splitCommaList(draft.topicsText),
    urgentInstructions: parseInstructionLines(draft.urgentInstructionsText),
    effectiveFrom: draft.effectiveFrom.trim(),
    expectedVersion: draft.expectedVersion,
  };
  const payload = await send(
    descriptor(
      'POST',
      `/api/v1/care-units/${encodeURIComponent(unitId)}/service-profiles`,
      { activeOrganization: organizationId, idempotencyKey },
      body,
    ),
  );
  const parsed = parseServiceProfile(payload);
  if (parsed === null) {
    throw invalidShape();
  }
  return parsed;
}

/** Input for approving a draft service-profile version. */
export interface ApproveServiceProfileInput {
  unitId: string;
  profileId: string;
  version: number;
  note: string;
  organizationId: string;
  idempotencyKey: string;
}

/** Approve a draft profile version with a named note and version precondition. */
export async function approveServiceProfile(input: ApproveServiceProfileInput): Promise<ServiceProfile> {
  const payload = await send(
    descriptor(
      'POST',
      `/api/v1/care-units/${encodeURIComponent(input.unitId)}/service-profiles/${encodeURIComponent(input.profileId)}/approve?note=${encodeURIComponent(input.note.trim())}`,
      { activeOrganization: input.organizationId, ifMatch: input.version, idempotencyKey: input.idempotencyKey },
    ),
  );
  const parsed = parseServiceProfile(payload);
  if (parsed === null) {
    throw invalidShape();
  }
  return parsed;
}
