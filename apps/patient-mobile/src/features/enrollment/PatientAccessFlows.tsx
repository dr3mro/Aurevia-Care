/**
 * Stateful account-access flows wired to the patient-access controller (PAT-03).
 *
 * Each flow owns only ephemeral UI state (draft values, status, notice). It
 * delegates every access decision to the server through
 * {@link PatientAccessClient} and never stores credentials, codes or clinical
 * data beyond the current in-memory draft.
 */
import React, { useCallback, useMemo, useRef, useState } from 'react';
import { Text, View } from 'react-native';

import type { Transport } from '../../api/transport';

import {
  createPatientAccessClient,
  toTransportError,
  type SensitiveAction,
  type SupportKind,
} from './patientAccessClient';
import type { EnrollmentStatus, StepUpReason, SupportCategory } from './model';
import {
  EnrollmentScreen,
  RecoveryScreen,
  StepUpPrompt,
  SupportRequestScreen,
} from './screens';
import type {
  EnrollmentStrings,
  RecoveryStrings,
  StepUpStrings,
  SupportStrings,
} from './screens';

/**
 * Synthetic fact digest used for code-only enrollment. The real fact value is
 * collected during a verified site flow; the mobile screen collects only the
 * single-use code, so this constant keeps the request well-formed and synthetic.
 */
export const SYNTHETIC_ENROLLMENT_FACT_DIGEST = 'synthetic-enrollment-fact';

/** Synthetic account identifier for recovery/sensitive-change flows in the shell. */
export const SYNTHETIC_ACCOUNT_ID = 'synthetic-account';

/** Synthetic value used for a sensitive contact change in the shell. */
export const SYNTHETIC_CONTACT_DIGEST = 'synthetic-contact-digest';

/** Props shared by account flows that call the patient-access API. */
interface AccessFlowProps {
  /** Authenticated transport. */
  readonly transport: Transport;
  /** Clears credential and leaves the signed-in shell on session expiry. */
  readonly onSessionExpired: () => void;
}

/** Props for {@link EnrollmentFlow}. */
export interface EnrollmentFlowProps extends AccessFlowProps {
  /** Localized labels. */
  readonly strings: EnrollmentStrings;
  /** Whether the active locale is right-to-left. */
  readonly isRTL: boolean;
  /** Synthetic fact digest sent with the redeem command. */
  readonly factDigest?: string;
}

/**
 * Drive invitation-code redemption through the versioned patient-access API.
 *
 * @param props transport, session handler and labels
 * @returns enrollment screen wired to the redeem endpoint
 */
export function EnrollmentFlow({
  transport,
  onSessionExpired,
  strings,
  isRTL,
  factDigest = SYNTHETIC_ENROLLMENT_FACT_DIGEST,
}: EnrollmentFlowProps): React.JSX.Element {
  const client = useMemo(() => createPatientAccessClient(transport), [transport]);
  const [code, setCode] = useState('');
  const [status, setStatus] = useState<EnrollmentStatus>('idle');
  const pendingRef = useRef(false);
  const succeededRef = useRef(false);

  const onSubmit = useCallback(
    async (normalizedCode: string): Promise<void> => {
      if (pendingRef.current || succeededRef.current) {
        return;
      }
      pendingRef.current = true;
      setStatus('submitting');
      try {
        await client.redeemInvitation(normalizedCode, factDigest);
        succeededRef.current = true;
        setStatus('success');
      } catch (error) {
        const transportError = toTransportError(error);
        if (transportError.kind === 'unauthenticated') {
          pendingRef.current = false;
          onSessionExpired();
          return;
        }
        // A wrong/expired/reused/locked code is reported as a generic failure so
        // the UI does not reveal whether a code exists (PAT-03).
        setStatus('error');
      } finally {
        pendingRef.current = false;
      }
    },
    [client, factDigest, onSessionExpired],
  );

  return (
    <EnrollmentScreen
      status={status}
      code={code}
      onCodeChange={setCode}
      onSubmit={(normalizedCode) => {
        void onSubmit(normalizedCode);
      }}
      strings={strings}
      isRTL={isRTL}
    />
  );
}

/** Props for {@link RecoveryFlow}. */
export interface RecoveryFlowProps extends AccessFlowProps {
  /** Account identifier being recovered. */
  readonly accountId: string;
  /** Localized labels. */
  readonly strings: RecoveryStrings;
  /** Whether the active locale is right-to-left. */
  readonly isRTL: boolean;
}

/**
 * Drive recovery-code redemption through the versioned patient-access API.
 *
 * @param props transport, account id, session handler and labels
 * @returns recovery screen wired to the recovery redeem endpoint
 */
export function RecoveryFlow({
  transport,
  onSessionExpired,
  accountId,
  strings,
  isRTL,
}: RecoveryFlowProps): React.JSX.Element {
  const client = useMemo(() => createPatientAccessClient(transport), [transport]);
  const [code, setCode] = useState('');
  const [verification, setVerification] = useState('');
  const [status, setStatus] = useState<EnrollmentStatus>('idle');
  const pendingRef = useRef(false);
  const succeededRef = useRef(false);

  const onSubmit = useCallback(
    async (normalizedCode: string, verificationValue: string): Promise<void> => {
      if (pendingRef.current || succeededRef.current) {
        return;
      }
      pendingRef.current = true;
      setStatus('submitting');
      try {
        await client.redeemRecovery(accountId, normalizedCode, verificationValue);
        succeededRef.current = true;
        setStatus('success');
      } catch (error) {
        const transportError = toTransportError(error);
        if (transportError.kind === 'unauthenticated') {
          pendingRef.current = false;
          onSessionExpired();
          return;
        }
        // Generic failure: do not distinguish wrong/expired/reused/locked.
        setStatus('error');
      } finally {
        pendingRef.current = false;
      }
    },
    [accountId, client, onSessionExpired],
  );

  return (
    <RecoveryScreen
      status={status}
      code={code}
      verification={verification}
      onCodeChange={setCode}
      onVerificationChange={setVerification}
      onSubmit={(normalizedCode, verificationValue) => {
        void onSubmit(normalizedCode, verificationValue);
      }}
      strings={strings}
      isRTL={isRTL}
    />
  );
}

/** Props for {@link SupportFlow}. */
export interface SupportFlowProps extends AccessFlowProps {
  /** Verified linked patient identifier. */
  readonly patientId: string;
  /** Localized labels. */
  readonly strings: SupportStrings;
  /** Whether the active locale is right-to-left. */
  readonly isRTL: boolean;
}

/**
 * Drive support-case creation through the versioned patient-access API.
 *
 * @param props transport, patient id, session handler and labels
 * @returns support request screen wired to the case endpoint
 */
export function SupportFlow({
  transport,
  onSessionExpired,
  patientId,
  strings,
  isRTL,
}: SupportFlowProps): React.JSX.Element {
  const client = useMemo(() => createPatientAccessClient(transport), [transport]);
  const [category, setCategory] = useState<SupportCategory | null>(null);
  const [message, setMessage] = useState('');
  const [noticeVisible, setNoticeVisible] = useState(false);
  const pendingRef = useRef(false);
  const succeededRef = useRef(false);

  const onSubmit = useCallback(async (): Promise<void> => {
    if (category === null || pendingRef.current || succeededRef.current) {
      return;
    }
    pendingRef.current = true;
    try {
      await client.openSupportCase({
        patientId,
        kind: category as SupportKind,
        summary: message,
      });
      succeededRef.current = true;
      setNoticeVisible(true);
    } catch (error) {
      const transportError = toTransportError(error);
      if (transportError.kind === 'unauthenticated') {
        pendingRef.current = false;
        onSessionExpired();
        return;
      }
      // Keep the draft and hide the success notice on a non-auth failure.
      setNoticeVisible(false);
    } finally {
      pendingRef.current = false;
    }
  }, [category, client, message, onSessionExpired, patientId]);

  return (
    <SupportRequestScreen
      category={category}
      message={message}
      noticeVisible={noticeVisible}
      onCategoryChange={setCategory}
      onMessageChange={setMessage}
      onSubmit={() => {
        void onSubmit();
      }}
      strings={strings}
      isRTL={isRTL}
    />
  );
}

/** Props for {@link SensitiveChangeFlow}. */
export interface SensitiveChangeFlowProps extends AccessFlowProps {
  /** Account identifier whose sensitive field changes. */
  readonly accountId: string;
  /** Sensitive action being confirmed. */
  readonly action: SensitiveAction;
  /** Value sent with the sensitive change (chart id or contact digest). */
  readonly value: string;
  /** Localized labels for the step-up prompt. */
  readonly strings: StepUpStrings;
  /** Whether the active locale is right-to-left. */
  readonly isRTL: boolean;
}

/** Visible outcome of a sensitive-change attempt. */
type SensitiveChangeStatus = 'idle' | 'submitting' | 'success' | 'error';

/**
 * Require fresh re-authentication before submitting a sensitive account change.
 *
 * The step-up prompt is a UI gate; the server enforces the real check. On
 * confirm the flow issues a re-auth token and then submits the sensitive change
 * with that token. On cancel it makes no request.
 *
 * @param props transport, account/action and labels
 * @returns step-up prompt wired to reauth then sensitive-change endpoints
 */
export function SensitiveChangeFlow({
  transport,
  onSessionExpired,
  accountId,
  action,
  value,
  strings,
  isRTL,
}: SensitiveChangeFlowProps): React.JSX.Element {
  const client = useMemo(() => createPatientAccessClient(transport), [transport]);
  const [status, setStatus] = useState<SensitiveChangeStatus>('idle');
  const pendingRef = useRef(false);
  const succeededRef = useRef(false);

  const onConfirm = useCallback(async (): Promise<void> => {
    if (pendingRef.current || succeededRef.current) {
      return;
    }
    pendingRef.current = true;
    setStatus('submitting');
    try {
      const token = await client.issueReauth(action);
      await client.submitSensitiveChange({ accountId, action, token, value });
      succeededRef.current = true;
      setStatus('success');
    } catch (error) {
      const transportError = toTransportError(error);
      if (transportError.kind === 'unauthenticated') {
        pendingRef.current = false;
        onSessionExpired();
        return;
      }
      setStatus('error');
    } finally {
      pendingRef.current = false;
    }
  }, [accountId, action, client, onSessionExpired, value]);

  const reason: StepUpReason = action === 'unlink_chart' ? 'unlink_chart' : 'change_contact';

  return (
    <View>
      <StepUpPrompt
        reason={reason}
        onConfirm={() => {
          void onConfirm();
        }}
        onCancel={() => {
          setStatus('idle');
        }}
        strings={strings}
        isRTL={isRTL}
      />
      {status === 'success' ? <Text testID="sensitive-change-success">{strings.success}</Text> : null}
      {status === 'error' ? <Text testID="sensitive-change-error">{strings.error}</Text> : null}
    </View>
  );
}
