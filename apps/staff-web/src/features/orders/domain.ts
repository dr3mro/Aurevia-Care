import type { TransportErrorKind } from '../../api/transport';
import type { Role } from '../../app/navigation';

/** Recipient-side wire states of an exchanged order (XCH-02, XCH-03). */
export type OrderState =
  | 'requested'
  | 'accepted'
  | 'rejected'
  | 'clarification_requested'
  | 'change_pending'
  | 'cancellation_pending'
  | 'cancelled'
  | 'revoked';

/** Released priority carried in the order snapshot (XCH-01). */
export type Priority = 'routine' | 'urgent' | 'stat';

/** Recipient responses surfaced by this screen. */
export type ActionKind =
  | 'accept'
  | 'reject'
  | 'clarify'
  | 'propose-change'
  | 'accept-change'
  | 'reject-change'
  | 'request-cancellation'
  | 'confirm-cancellation'
  | 'decline-cancellation';

/** Actions that require a typed reason/question/summary before submission. */
export type TextAction =
  | 'reject'
  | 'clarify'
  | 'propose-change'
  | 'reject-change'
  | 'request-cancellation'
  | 'decline-cancellation';

/** One issued idempotency key bound to the exact action and payload it created. */
export interface ActionKey {
  action: ActionKind;
  /** Verbatim text payload (empty for no-text actions); a changed payload needs a new key. */
  payload: string;
  key: string;
}

/** One row of the order worklist. Identifiers are opaque; no clinical payload. */
export interface OrderRow {
  id: string;
  orderCode: string;
  patientId: string;
  priority: Priority;
  destinationOrg: string;
  createdAt: string;
  version: number;
}

/** The order fields shown on the detail screen plus its current task state. */
export interface OrderDetail extends OrderRow {
  organizationId: string;
  encounterRef: string;
  clinicalQuestion: string;
  sourceActor: string;
  responsibleClinician: string;
  workQueue: string;
  state: OrderState;
}

/** One append-only response-history entry rendered in the task-state timeline. */
export interface TaskEvent {
  id: string;
  /** The XCH-03 order version after this transition; drives `If-Match`. */
  orderVersion: number;
  action: string;
  fromState: string;
  toState: string;
  reason: string | null;
  actorId: string;
  occurredAt: string;
}

/** Every wire state, in the order shown by the status filter. */
export const ORDER_STATES: readonly OrderState[] = [
  'requested',
  'accepted',
  'rejected',
  'clarification_requested',
  'change_pending',
  'cancellation_pending',
  'cancelled',
  'revoked',
];

/** Staff roles that may answer a recipient order, from the screen map. */
const RESPONDER_ROLES: readonly Role[] = ['clinician', 'lab', 'radiology'];

/**
 * Return the recipient responses the signed-in role may take in this state.
 *
 * The role is the session role, never a value read from the URL or browser storage.
 * The action set follows the XCH-03 server state machine.
 *
 * @param state current recipient state of the order
 * @param role role of the signed-in user in the active organization
 * @returns the response kinds to render, empty when none is permitted
 */
export function availableActions(state: OrderState, role: Role): readonly ActionKind[] {
  if (!RESPONDER_ROLES.includes(role)) {
    return [];
  }
  switch (state) {
    case 'requested':
      return ['accept', 'reject', 'clarify'];
    case 'accepted':
      return ['propose-change', 'request-cancellation'];
    case 'change_pending':
      return ['accept-change', 'reject-change'];
    case 'cancellation_pending':
      return ['confirm-cancellation', 'decline-cancellation'];
    case 'rejected':
    case 'clarification_requested':
    case 'cancelled':
    case 'revoked':
      return [];
  }
}

/** Whether an action requires a typed text payload. */
export function isTextAction(action: ActionKind): action is TextAction {
  return (
    action === 'reject' ||
    action === 'clarify' ||
    action === 'propose-change' ||
    action === 'reject-change' ||
    action === 'request-cancellation' ||
    action === 'decline-cancellation'
  );
}

/**
 * Bind an idempotency key to one exact command. Retrying the same action with
 * the same payload returns the same key (so the server can deduplicate a retry);
 * changing either the action or the typed payload issues a fresh key.
 *
 * @param previous key issued for the previous submission, if any
 * @param action action about to be submitted
 * @param payload verbatim text sent with the command
 * @param generate source of a fresh opaque key
 * @returns the key to send with this submission
 */
export function idempotencyKeyFor(
  previous: ActionKey | undefined,
  action: ActionKind,
  payload: string,
  generate: () => string,
): ActionKey {
  if (previous?.action === action && previous.payload === payload) {
    return previous;
  }
  return { action, payload, key: generate() };
}

/**
 * Validate a required reason/question/summary at the trust boundary.
 *
 * @param value text typed by the user
 * @returns `true` when a non-blank value remains after trimming
 */
export function validateReason(value: string): boolean {
  return value.trim().length > 0;
}

/**
 * Whether a failed command means the caller read a stale order version.
 * ARC-04 uses both 409 (invalid transition / reused key) and 412 (stale
 * `If-Match`); both must preserve the typed text and show the conflict state.
 */
export function isConflict(kind: TransportErrorKind): boolean {
  return kind === 'conflict' || kind === 'precondition-required';
}

/** Known recipient states; unknown ledger values are treated as requested fallback. */
const KNOWN_STATES = new Set<string>(ORDER_STATES);

/**
 * Derive the current task state from the newest response-history transition.
 * A newly released order has no response history yet and is still `requested`.
 * Unknown wire states fall back to `requested` to avoid rendering a crash.
 */
export function currentState(history: readonly TaskEvent[]): OrderState {
  const newest = history.at(-1);
  if (newest === undefined) {
    return 'requested';
  }
  return KNOWN_STATES.has(newest.toState) ? (newest.toState as OrderState) : 'requested';
}

/**
 * Resolve the version a recipient command must send as `If-Match`. XCH-03
 * appends each event with the order version after the transition, so the newest
 * event is authoritative when present; a newly released order has no history
 * and uses the released version from the order projection.
 */
export function versionFor(history: readonly TaskEvent[], releasedVersion: number): number {
  const newest = history.at(-1);
  return newest === undefined ? releasedVersion : newest.orderVersion;
}

/**
 * Compute a SHA-256 hex digest for a change-summary payload.
 * The exchange API requires a sha-256 content checksum for propose-change.
 *
 * @param value summary text to hash
 * @returns lowercase hex SHA-256 digest
 */
export async function sha256Hex(value: string): Promise<string> {
  const bytes = new TextEncoder().encode(value);
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
}
