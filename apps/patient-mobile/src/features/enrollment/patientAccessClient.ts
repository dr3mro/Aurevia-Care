/**
 * Typed patient-access commands for the enrollment, recovery, re-authentication
 * and support flows (PAT-03).
 *
 * Every call goes through the authenticated {@link Transport}, so the credential
 * is attached per request and failures surface as typed {@link TransportError}s.
 * Response bodies are untrusted and narrowed to the few fields the screens need;
 * no token, code or free-form server text is stored here.
 */
import { asTransportError, TransportError } from '../../api/transport';
import type { Transport } from '../../api/transport';

/** Versioned patient-access base path owned by PatientAccessController. */
export const PATIENT_ACCESS_BASE = '/api/v1/patient/access';

/** Sensitive action that requires a fresh re-authentication token. */
export type SensitiveAction = 'unlink_chart' | 'change_contact';

/** Support request kind accepted by the patient-access controller. */
export type SupportKind = 'identity_dispute' | 'accessibility' | 'record_access';

/** Input for a sensitive account change after step-up re-authentication. */
export interface SensitiveChangeInput {
  /** Account whose data changes. */
  readonly accountId: string;
  /** The sensitive action being confirmed. */
  readonly action: SensitiveAction;
  /** Fresh, single-use re-authentication token. */
  readonly token: string;
  /** Action value (chart id for unlink, contact digest for contact change). */
  readonly value: string;
}

/** Input for opening a patient support case. */
export interface SupportCaseInput {
  /** Verified linked patient identifier. */
  readonly patientId: string;
  /** Support category selected by the patient. */
  readonly kind: SupportKind;
  /** Generic, non-clinical summary written by the patient. */
  readonly summary: string;
}

/** Patient-access commands used by the account screens. */
export interface PatientAccessClient {
  /**
   * Redeem a single-use invitation code.
   *
   * @param code normalized invitation code
   * @param factDigest site-verified identity facts digest
   * @throws TransportError on any transport or server failure
   */
  redeemInvitation(code: string, factDigest: string): Promise<void>;
  /**
   * Redeem a single-use recovery code.
   *
   * @param accountId account being recovered
   * @param code normalized recovery code
   * @param factDigest re-verified identity facts digest
   * @throws TransportError on any transport or server failure
   */
  redeemRecovery(accountId: string, code: string, factDigest: string): Promise<void>;
  /**
   * Issue a short-lived re-authentication token for a sensitive action.
   *
   * @param purpose the sensitive action purpose
   * @returns the issued token value
   * @throws TransportError on any transport or server failure
   */
  issueReauth(purpose: SensitiveAction): Promise<string>;
  /**
   * Submit a sensitive change using a fresh re-authentication token.
   *
   * @param input sensitive change command
   * @throws TransportError on any transport or server failure
   */
  submitSensitiveChange(input: SensitiveChangeInput): Promise<void>;
  /**
   * Open a support case for the verified patient.
   *
   * @param input support case command
   * @throws TransportError on any transport or server failure
   */
  openSupportCase(input: SupportCaseInput): Promise<void>;
}

/** Narrow an untrusted value to a plain record. */
function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** Assert a response is a record; malformed bodies fail closed as server errors. */
function expectRecord(value: unknown): Record<string, unknown> {
  if (!isRecord(value)) {
    throw new TransportError('server', {});
  }
  return value;
}

/**
 * Build the patient-access client over an authenticated transport.
 *
 * @param transport authenticated JSON transport
 * @returns patient-access commands bound to the versioned controller routes
 */
export function createPatientAccessClient(transport: Transport): PatientAccessClient {
  return {
    async redeemInvitation(code: string, factDigest: string): Promise<void> {
      const body = await transport.post<unknown>(`${PATIENT_ACCESS_BASE}/invitations/redeem`, {
        code,
        factDigest,
      });
      expectRecord(body);
    },

    async redeemRecovery(accountId: string, code: string, factDigest: string): Promise<void> {
      const body = await transport.post<unknown>(`${PATIENT_ACCESS_BASE}/accounts/recovery/redeem`, {
        accountId,
        code,
        factDigest,
      });
      expectRecord(body);
    },

    async issueReauth(purpose: SensitiveAction): Promise<string> {
      const body = await transport.post<unknown>(
        `${PATIENT_ACCESS_BASE}/reauth?purpose=${encodeURIComponent(purpose)}`,
      );
      const record = expectRecord(body);
      const token = record.token;
      if (typeof token !== 'string' || token.length === 0) {
        throw new TransportError('server', {});
      }
      return token;
    },

    async submitSensitiveChange(input: SensitiveChangeInput): Promise<void> {
      const body = await transport.post<unknown>(`${PATIENT_ACCESS_BASE}/accounts/sensitive-change`, {
        accountId: input.accountId,
        action: input.action,
        token: input.token,
        value: input.value,
      });
      expectRecord(body);
    },

    async openSupportCase(input: SupportCaseInput): Promise<void> {
      const body = await transport.post<unknown>(`${PATIENT_ACCESS_BASE}/cases`, {
        patientId: input.patientId,
        kind: input.kind,
        summary: input.summary,
      });
      expectRecord(body);
    },
  };
}

/**
 * Reduce an unknown thrown value to a TransportError for flow state decisions.
 *
 * @param error unknown thrown value
 * @returns typed transport error
 */
export function toTransportError(error: unknown): TransportError {
  return asTransportError(error, 'server');
}
