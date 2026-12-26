/**
 * Small, controlled screens for privacy-safe enrollment, recovery, lockout,
 * step-up re-authentication and support requests (PAT-03, UX-01). Each screen
 * is presentational: the parent owns state and the server owns all decisions.
 */
import React from 'react';
import {
  Pressable,
  SafeAreaView,
  StyleSheet,
  Text,
  TextInput,
  useWindowDimensions,
  View,
  type ViewStyle,
} from 'react-native';

import { windowClassFor, type WindowClass } from '../../app/layout/useWindowClass';
import {
  formatLockoutCountdown,
  buildSubmissionNotice,
  getRowDirection,
  isFailedStatus,
  getTextAlign,
  normalizeInvitationCode,
  validateInvitationCode,
  validateSupportRequest,
  type EnrollmentStatus,
  type StepUpReason,
  type SupportCategory,
} from './model';

/** Maximum readable width for a column of enrollment content on a wide window. */
const MAX_CONTENT_WIDTH = 720;

/**
 * Build the presentational container style shared by every enrollment screen.
 * On a large window the column is capped at `MAX_CONTENT_WIDTH` and centred;
 * narrower windows fill the available width. Each screen is wrapped in React
 * Native's core `SafeAreaView` so content stays clear of display cutouts at
 * any font scale. This is presentation only: it adds no state and no clinical
 * cache (PAT-02).
 *
 * @param windowClass layout class for the current window width
 * @returns the style applied to the root view of each screen
 */
function contentStyleFor(windowClass: WindowClass): ViewStyle {
  const wide = windowClass === 'large';
  return {
    width: '100%',
    maxWidth: wide ? MAX_CONTENT_WIDTH : undefined,
    alignSelf: wide ? 'center' : 'stretch',
  };
}

/**
 * Classify the current window through the shared breakpoint rule and return
 * the responsive container style. React Native re-renders on a dimension
 * change, so rotation and split-screen recompute the class from the new width.
 */
function useScreenStyle(): ViewStyle {
  const { width } = useWindowDimensions();
  return contentStyleFor(windowClassFor(width));
}

/** Labels for the enrollment screen, pre-localized by the caller. */
export interface EnrollmentStrings {
  /** Label for the invitation-code input. */
  codeLabel: string;
  /** Accessible hint describing the invitation-code input. */
  codeHint: string;
  /** Label for the submit action. */
  submit: string;
  /** Generic expired-code message (kept for contract; screen renders generic invalid). */
  expired: string;
  /** Generic reused-code message (kept for contract; screen renders generic invalid). */
  reused: string;
  /** Generic locked-account message (kept for contract; screen renders generic invalid). */
  locked: string;
  /** Generic invalid-code message shown for any non-success failure. */
  invalid: string;
}

/** Props for {@link EnrollmentScreen}. */
export interface EnrollmentScreenProps {
  /** Server-driven enrollment status; only generic failure is rendered. */
  status: EnrollmentStatus;
  /** Current invitation-code draft value. */
  code: string;
  /** Called when the user edits the invitation code. */
  onCodeChange: (value: string) => void;
  /** Called with the normalized code when the user submits a valid-shaped code. */
  onSubmit: (normalizedCode: string) => void;
  /** Localized labels. */
  strings: EnrollmentStrings;
  /** Whether the current locale uses right-to-left layout. */
  isRTL: boolean;
}

/**
 * Enter a single-use invitation code. The code is never echoed in an error.
 *
 * WHY: pre-auth enrollment must not reveal whether a code exists, is expired,
 * or was reused; all failures render one generic message.
 *
 * @param props screen state, handlers and localized labels
 * @returns enrollment screen element
 */
export function EnrollmentScreen({
  status,
  code,
  onCodeChange,
  onSubmit,
  strings,
  isRTL,
}: EnrollmentScreenProps): React.JSX.Element {
  const screenStyle = useScreenStyle();
  const valid = validateInvitationCode(normalizeInvitationCode(code)).valid;
  // All failures render the same generic line so the screen cannot reveal a
  // code's state. The status-specific strings remain part of the shared label
  // contract but are intentionally not rendered by this pre-auth screen.
  const failed = isFailedStatus(status);
  return (
    <SafeAreaView style={[styles.screen, screenStyle]}>
      <Text accessibilityRole="header" style={{ textAlign: getTextAlign(isRTL) }}>
        {strings.codeLabel}
      </Text>
      <TextInput
        accessibilityLabel={strings.codeLabel}
        accessibilityHint={strings.codeHint}
        autoCapitalize="characters"
        secureTextEntry
        value={code}
        onChangeText={onCodeChange}
        style={{ textAlign: getTextAlign(isRTL) }}
      />
      {failed ? (
        <Text
          accessibilityRole="alert"
          accessibilityLiveRegion="polite"
          style={{ textAlign: getTextAlign(isRTL) }}>
          {strings.invalid}
        </Text>
      ) : null}
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={strings.submit}
        accessibilityState={{ disabled: !valid }}
        disabled={!valid}
        onPress={() => onSubmit(normalizeInvitationCode(code))}
        style={styles.button}>
        <Text>{strings.submit}</Text>
      </Pressable>
    </SafeAreaView>
  );
}

/** Labels for the recovery screen. */
export interface RecoveryStrings {
  /** Label for the recovery-code input. */
  codeLabel: string;
  /** Label for the re-verification facts input. */
  verificationLabel: string;
  /** Label for the submit action. */
  submit: string;
  /** Generic expired-code message (kept for contract; screen renders generic invalid). */
  expired: string;
  /** Generic reused-code message (kept for contract; screen renders generic invalid). */
  reused: string;
  /** Generic locked-account message (kept for contract; screen renders generic invalid). */
  locked: string;
  /** Generic invalid message shown for any non-success failure. */
  invalid: string;
}

/** Props for {@link RecoveryScreen}. */
export interface RecoveryScreenProps {
  /** Server-driven recovery status; only generic failure is rendered. */
  status: EnrollmentStatus;
  /** Current recovery-code draft value. */
  code: string;
  /** Current re-verification draft value. */
  verification: string;
  /** Called when the user edits the recovery code. */
  onCodeChange: (value: string) => void;
  /** Called when the user edits the re-verification value. */
  onVerificationChange: (value: string) => void;
  /** Called with normalized code and trimmed verification when ready. */
  onSubmit: (code: string, verification: string) => void;
  /** Localized labels. */
  strings: RecoveryStrings;
  /** Whether the current locale uses right-to-left layout. */
  isRTL: boolean;
}

/**
 * Recover lost access with a single-use code and re-verified facts.
 *
 * WHY: recovery uses the same no-enumeration rule as enrollment; the server
 * decides validity and the UI shows only a generic failure.
 *
 * @param props screen state, handlers and localized labels
 * @returns recovery screen element
 */
export function RecoveryScreen({
  status,
  code,
  verification,
  onCodeChange,
  onVerificationChange,
  onSubmit,
  strings,
  isRTL,
}: RecoveryScreenProps): React.JSX.Element {
  const screenStyle = useScreenStyle();
  const ready = validateInvitationCode(normalizeInvitationCode(code)).valid && verification.trim().length > 0;
  // A recovery failure is indistinguishable from any other failure (PAT-03).
  const failed = isFailedStatus(status);
  return (
    <SafeAreaView style={[styles.screen, screenStyle]}>
      <TextInput
        accessibilityLabel={strings.codeLabel}
        value={code}
        onChangeText={onCodeChange}
        secureTextEntry
        style={{ textAlign: getTextAlign(isRTL) }}
      />
      <TextInput
        accessibilityLabel={strings.verificationLabel}
        value={verification}
        onChangeText={onVerificationChange}
        secureTextEntry
        style={{ textAlign: getTextAlign(isRTL) }}
      />
      {failed ? (
        <Text
          accessibilityRole="alert"
          accessibilityLiveRegion="polite"
          style={{ textAlign: getTextAlign(isRTL) }}>
          {strings.invalid}
        </Text>
      ) : null}
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={strings.submit}
        accessibilityState={{ disabled: !ready }}
        disabled={!ready}
        onPress={() => onSubmit(normalizeInvitationCode(code), verification.trim())}
        style={styles.button}>
        <Text>{strings.submit}</Text>
      </Pressable>
    </SafeAreaView>
  );
}

/** Labels for the lockout screen. */
export interface LockoutStrings {
  /** Screen title explaining the temporary lockout. */
  title: string;
  /** Label for the support-request action. */
  support: string;
  /** Label for the retry action when available. */
  retry: string;
  /** Accessible label for the countdown timer. */
  timerLabel: string;
}

/** Props for {@link LockoutScreen}. */
export interface LockoutScreenProps {
  /** Remaining lockout duration in seconds. */
  remainingSeconds: number;
  /** Called when the user chooses the support route. */
  onSupport: () => void;
  /** Optional retry action when the caller allows it. */
  onRetry?: () => void;
  /** Localized labels. */
  strings: LockoutStrings;
  /** Whether the current locale uses right-to-left layout. */
  isRTL: boolean;
}

/**
 * Show a lockout countdown and a route to the support channel.
 *
 * @param props lockout state, handlers and localized labels
 * @returns lockout screen element
 */
export function LockoutScreen({
  remainingSeconds,
  onSupport,
  onRetry,
  strings,
  isRTL,
}: LockoutScreenProps): React.JSX.Element {
  const screenStyle = useScreenStyle();
  return (
    <SafeAreaView style={[styles.screen, screenStyle]}>
      <Text accessibilityRole="header" style={{ textAlign: getTextAlign(isRTL) }}>
        {strings.title}
      </Text>
      <Text accessibilityRole="timer" accessibilityLabel={strings.timerLabel}>
        {formatLockoutCountdown(remainingSeconds)}
      </Text>
      <Pressable accessibilityRole="button" accessibilityLabel={strings.support} onPress={onSupport} style={styles.button}>
        <Text>{strings.support}</Text>
      </Pressable>
      {onRetry === undefined ? null : (
        <Pressable accessibilityRole="button" accessibilityLabel={strings.retry} onPress={onRetry} style={styles.button}>
          <Text>{strings.retry}</Text>
        </Pressable>
      )}
    </SafeAreaView>
  );
}

/** Labels for the step-up prompt. */
export interface StepUpStrings {
  /** Explanation shown when unlinking a chart. */
  unlink: string;
  /** Explanation shown when changing contact details. */
  changeContact: string;
  /** Label for the confirm/re-authenticate action. */
  confirm: string;
  /** Label for the cancel action. */
  cancel: string;
  /** Localized success outcome shown after a completed sensitive change. */
  success: string;
  /** Localized error outcome shown when a sensitive change fails. */
  error: string;
}

/** Props for {@link StepUpPrompt}. */
export interface StepUpPromptProps {
  /** Sensitive action that requires renewed authentication. */
  reason: StepUpReason;
  /** Called when the user confirms the step-up action. */
  onConfirm: () => void;
  /** Called when the user cancels the step-up action. */
  onCancel: () => void;
  /** Localized labels. */
  strings: StepUpStrings;
  /** Whether the current locale uses right-to-left layout. */
  isRTL: boolean;
}

/**
 * Gate a sensitive change on renewed authentication. This prompt is a UI gate
 * only: the server must reject the change without a fresh auth assertion.
 *
 * WHY: the app can require a fresh confirmation step, but only the server can
 * enforce renewed authentication for the sensitive command.
 *
 * @param props step-up reason, handlers and localized labels
 * @returns step-up prompt element
 */
export function StepUpPrompt({
  reason,
  onConfirm,
  onCancel,
  strings,
  isRTL,
}: StepUpPromptProps): React.JSX.Element {
  const screenStyle = useScreenStyle();
  const explanation = reason === 'unlink_chart' ? strings.unlink : strings.changeContact;
  return (
    <SafeAreaView accessible accessibilityRole="alert" style={[styles.screen, screenStyle]}>
      <Text style={{ textAlign: getTextAlign(isRTL) }}>{explanation}</Text>
      <View style={{ flexDirection: getRowDirection(isRTL), flexWrap: 'wrap' }}>
        <Pressable accessibilityRole="button" accessibilityLabel={strings.confirm} onPress={onConfirm} style={styles.button}>
          <Text>{strings.confirm}</Text>
        </Pressable>
        <Pressable accessibilityRole="button" accessibilityLabel={strings.cancel} onPress={onCancel} style={styles.button}>
          <Text>{strings.cancel}</Text>
        </Pressable>
      </View>
    </SafeAreaView>
  );
}

/** Labels for the support request screen. */
export interface SupportStrings {
  /** Screen title. */
  title: string;
  /** Label for the free-text message field. */
  messageLabel: string;
  /** Label for the submit action. */
  submit: string;
  /** Accessible label for the category radio group. */
  category: string;
  /** Validation message when no category is selected. */
  invalidCategory: string;
  /** Validation message when the message is empty. */
  empty: string;
  /** Validation message when the message is too long. */
  tooLong: string;
  /** Validation message when the message may contain PHI/contact details. */
  phi: string;
}

/** Props for {@link SupportRequestScreen}. */
export interface SupportRequestScreenProps {
  /** Selected support category, or null before selection. */
  category: SupportCategory | null;
  /** Current draft message text. */
  message: string;
  /** Whether the generic submission notice is visible. */
  noticeVisible: boolean;
  /** Called when the user selects a support category. */
  onCategoryChange: (category: SupportCategory) => void;
  /** Called when the user edits the message draft. */
  onMessageChange: (message: string) => void;
  /** Called when the user submits a valid draft. */
  onSubmit: () => void;
  /** Localized labels. */
  strings: SupportStrings;
  /** Whether the current locale uses right-to-left layout. */
  isRTL: boolean;
}

/**
 * Open an identity-dispute, accessibility or record-access support request.
 *
 * WHY: support requests are generic and must not collect or echo clinical/PHI
 * details; validation blocks obvious contact/identifier text before submission.
 *
 * @param props draft state, handlers and localized labels
 * @returns support request screen element
 */
export function SupportRequestScreen({
  category,
  message,
  noticeVisible,
  onCategoryChange,
  onMessageChange,
  onSubmit,
  strings,
  isRTL,
}: SupportRequestScreenProps): React.JSX.Element {
  const screenStyle = useScreenStyle();
  const validation = validateSupportRequest({ category, message });
  const error = validation.ok
    ? null
    : validation.reason === 'category'
      ? strings.invalidCategory
      : validation.reason === 'empty'
        ? strings.empty
        : validation.reason === 'too_long'
          ? strings.tooLong
          : strings.phi;
  return (
    <SafeAreaView style={[styles.screen, screenStyle]}>
      <Text accessibilityRole="header" style={{ textAlign: getTextAlign(isRTL) }}>
        {strings.title}
      </Text>
      <View accessibilityRole="radiogroup" accessibilityLabel={strings.category}>
        {(['identity_dispute', 'accessibility', 'record_access'] as const).map((option) => (
          <Pressable
            key={option}
            accessibilityRole="radio"
            accessibilityLabel={option}
            accessibilityState={{ checked: category === option }}
            onPress={() => onCategoryChange(option)}
            style={styles.button}>
            <Text>{option}</Text>
          </Pressable>
        ))}
      </View>
      <TextInput
        accessibilityLabel={strings.messageLabel}
        value={message}
        onChangeText={onMessageChange}
        multiline
        style={{ textAlign: getTextAlign(isRTL) }}
      />
      {error === null ? null : (
        <Text accessibilityRole="alert" accessibilityLiveRegion="polite">
          {error}
        </Text>
      )}
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={strings.submit}
        accessibilityState={{ disabled: !validation.ok }}
        disabled={!validation.ok}
        onPress={onSubmit}
        style={styles.button}>
        <Text>{strings.submit}</Text>
      </Pressable>
      {noticeVisible ? <Text accessibilityRole="alert">{buildSubmissionNotice()}</Text> : null}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, padding: 16, gap: 8 },
  button: { minHeight: 44, minWidth: 44, justifyContent: 'center' },
});
