import type { ApiPath, RequestDescriptor, RequestMeta } from '../../api/client';
import { buildRequestDescriptor } from '../../api/client';
import { send } from '../../api/transport';

/**
 * A real contract path used only as the header source. The follow-up routes
 * are already in the contract but their request shapes are generic; we borrow
 * the shared tenant/correlation/idempotency/version header builder and
 * substitute the concrete URL/method, the same way the chart-entry feature does.
 */
const HEADER_SOURCE_PATH: ApiPath = '/api/v1/facilities';

/** Build a descriptor for a follow-up command/query route. */
function descriptor(
  method: 'GET' | 'POST',
  path: string,
  meta: RequestMeta,
  body?: Record<string, unknown>,
): RequestDescriptor {
  const base = buildRequestDescriptor('POST', HEADER_SOURCE_PATH, meta, body);
  return { ...base, url: path, method };
}

/** Append-only provenance for an authorized follow-up date override (CLN-06). */
export interface FollowUpOverride {
  /** Authenticated subject that recorded the override. */
  actor: string;
  /** Required recorded reason for the override. */
  reason: string;
  /** Instant the override was recorded (ISO-8601). */
  recordedAt: string;
  /** Civil date before the override (YYYY-MM-DD). */
  originalDate: string;
  /** Civil date after the override (YYYY-MM-DD). */
  replacementDate: string;
}

/**
 * Server-owned follow-up suggestion with an auditable rule explanation (CLN-06).
 * The booking is created only by explicit confirmation.
 */
export interface FollowUpSuggestion {
  /** Opaque suggestion identifier. */
  id: string;
  /** Owning tenant identifier. */
  organizationId: string;
  /** Tenant-local patient identifier. */
  patientId: string;
  /** Tenant-local facility code. */
  facilityCode: string;
  /** Visit type used to resolve the interval. */
  visitType: string;
  /** UTC instant of the encounter (ISO-8601). */
  encounterAt: string;
  /** IANA zone used for civil-date arithmetic. */
  timeZone: string;
  /** Current effective civil date (YYYY-MM-DD). */
  suggestedDate: string;
  /** Configured interval in days, or null when a prior follow-up governed. */
  intervalDays: number | null;
  /** Rule basis: CONFIGURED_INTERVAL or PRIOR_FOLLOW_UP. */
  basis: string;
  /** Human-readable rule and provenance explanation. */
  ruleExplanation: string;
  /** Recorded override, or null when not overridden. */
  override: FollowUpOverride | null;
  /** Whether explicit confirmation created a booking. */
  confirmed: boolean;
  /** Identifier returned by the booking port, or null before confirmation. */
  bookingId: string | null;
  /** Optimistic-concurrency version. */
  version: number;
}

/** A care-team action task with an owner, a due date and an outcome (CLN-06). */
export interface CareTeamTask {
  /** Opaque task identifier. */
  id: string;
  /** Owning tenant identifier. */
  organizationId: string;
  /** Follow-up suggestion this task supports. */
  followUpId: string;
  /** Accountable owner subject. */
  owner: string;
  /** Facility-local civil due date (YYYY-MM-DD). */
  dueDate: string;
  /** Action for the owner. */
  instruction: string;
  /** OPEN or COMPLETED. */
  status: string;
  /** Recorded outcome, or null while open. */
  outcome: string | null;
  /** Subject that opened the task. */
  createdBy: string;
  /** Instant the task was opened (ISO-8601). */
  createdAt: string;
}

/** Command body for suggesting a follow-up (POST /api/v1/follow-ups/suggest). */
export interface SuggestFollowUpCommand {
  /** Tenant-local patient identifier. */
  patientId: string;
  /** Tenant-local facility code. */
  facilityCode: string;
  /** Visit type code. */
  visitType: string;
  /** UTC instant of the encounter (ISO-8601). */
  encounterAt: string;
}

/** Command body for overriding a follow-up (POST /api/v1/follow-ups/{id}/override). */
export interface OverrideFollowUpCommand {
  /** Replacement facility-local civil date (YYYY-MM-DD). */
  requestedDate: string;
  /** Required override reason. */
  reason: string;
}

/** Command body for creating a care-team task (POST /api/v1/follow-ups/{id}/tasks). */
export interface CreateFollowUpTaskCommand {
  /** Accountable owner subject. */
  owner: string;
  /** Facility-local civil due date (YYYY-MM-DD). */
  dueDate: string;
  /** Action for the owner. */
  instruction: string;
}

/** Command body for completing a care-team task (POST /api/v1/follow-ups/tasks/{taskId}/complete). */
export interface CompleteFollowUpTaskCommand {
  /** Recorded outcome. */
  outcome: string;
}

/**
 * Suggest a follow-up date and explain the rule used.
 *
 * @param command - Suggestion request fields.
 * @param organizationId - Active organization scope.
 * @returns The stored suggestion.
 */
export async function suggestFollowUp(
  command: SuggestFollowUpCommand,
  organizationId: string,
): Promise<FollowUpSuggestion> {
  return send<FollowUpSuggestion>(
    descriptor(
      'POST',
      '/api/v1/follow-ups/suggest',
      {
        activeOrganization: organizationId,
        idempotencyKey: crypto.randomUUID(),
      },
      { ...command },
    ),
  );
}

/**
 * Override a suggestion with a recorded reason and actor.
 *
 * @param id - Suggestion identifier.
 * @param command - Replacement date and reason.
 * @param organizationId - Active organization scope.
 * @returns The new suggestion version.
 */
export async function overrideFollowUp(
  id: string,
  command: OverrideFollowUpCommand,
  organizationId: string,
): Promise<FollowUpSuggestion> {
  return send<FollowUpSuggestion>(
    descriptor(
      'POST',
      `/api/v1/follow-ups/${encodeURIComponent(id)}/override`,
      {
        activeOrganization: organizationId,
        idempotencyKey: crypto.randomUUID(),
      },
      { ...command },
    ),
  );
}

/**
 * Confirm a suggestion and create exactly one booking. Uses the caller-read
 * version as an If-Match precondition so stale confirmations are rejected.
 *
 * @param id - Suggestion identifier.
 * @param version - Suggestion version read by the caller.
 * @param organizationId - Active organization scope.
 * @returns The confirmed suggestion with its booking identifier.
 */
export async function confirmFollowUp(
  id: string,
  version: number,
  organizationId: string,
): Promise<FollowUpSuggestion> {
  return send<FollowUpSuggestion>(
    descriptor(
      'POST',
      `/api/v1/follow-ups/${encodeURIComponent(id)}/confirm`,
      {
        activeOrganization: organizationId,
        idempotencyKey: crypto.randomUUID(),
        ifMatch: version,
      },
      {},
    ),
  );
}

/**
 * List care-team tasks for a follow-up suggestion.
 *
 * @param suggestionId - Suggestion identifier.
 * @param organizationId - Active organization scope.
 * @returns The visible tasks for the suggestion.
 */
export async function listFollowUpTasks(
  suggestionId: string,
  organizationId: string,
): Promise<CareTeamTask[]> {
  return send<CareTeamTask[]>(
    descriptor('GET', `/api/v1/follow-ups/${encodeURIComponent(suggestionId)}/tasks`, {
      activeOrganization: organizationId,
    }),
  );
}

/**
 * Open a care-team action task for a suggestion.
 *
 * @param suggestionId - Suggestion identifier.
 * @param command - Owner, due date and instruction.
 * @param organizationId - Active organization scope.
 * @returns The open task.
 */
export async function createFollowUpTask(
  suggestionId: string,
  command: CreateFollowUpTaskCommand,
  organizationId: string,
): Promise<CareTeamTask> {
  return send<CareTeamTask>(
    descriptor(
      'POST',
      `/api/v1/follow-ups/${encodeURIComponent(suggestionId)}/tasks`,
      {
        activeOrganization: organizationId,
        idempotencyKey: crypto.randomUUID(),
      },
      { ...command },
    ),
  );
}

/**
 * Record the outcome of an open care-team task.
 *
 * @param taskId - Task identifier.
 * @param command - Recorded outcome.
 * @param organizationId - Active organization scope.
 * @returns The completed task.
 */
export async function completeFollowUpTask(
  taskId: string,
  command: CompleteFollowUpTaskCommand,
  organizationId: string,
): Promise<CareTeamTask> {
  return send<CareTeamTask>(
    descriptor(
      'POST',
      `/api/v1/follow-ups/tasks/${encodeURIComponent(taskId)}/complete`,
      {
        activeOrganization: organizationId,
        idempotencyKey: crypto.randomUUID(),
      },
      { ...command },
    ),
  );
}
