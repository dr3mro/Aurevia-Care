/**
 * English and Arabic labels for the patient release panel (XCH-06, PAT-02, WEB-09).
 *
 * Feature-local bundle (not named messages.ts) so the repository-wide message
 * parity registry, owned outside this scope, does not claim it. Key and value
 * parity is enforced by this feature's own tests.
 */
import { formatInstant } from '../../i18n/format';
import type { Locale } from '../../i18n/messages';
import { fillMessagePlaceholders } from '../duplicates/messagePlaceholders';
import { parseReleaseState, type ReleaseKind, type ReleaseState } from './domain';

/** Every label key used by the patient release panel, in both locales. */
export const patientReleaseKeys = [
  'title',
  'separateDecision',
  'kindLabel',
  'kindImmediate',
  'kindTimed',
  'kindHold',
  'effectiveFromLabel',
  'holdReasonLabel',
  'holdExpiresAtLabel',
  'authorizeButton',
  'currentRelease',
  'noRelease',
  'stateLabel',
  'kindValueLabel',
  'visibilityLabel',
  'visibleNow',
  'notVisible',
  'revisionLabel',
  'policyVersionLabel',
  'issuingOrganizationLabel',
  'effectiveFromValueLabel',
  'holdReasonValueLabel',
  'holdExpiresAtValueLabel',
  'reviewedByLabel',
  'reviewedAtLabel',
  'supersedesLabel',
  'stateHeld',
  'stateAuthorized',
  'stateWithdrawn',
  'stateCorrected',
  'liftSection',
  'liftNoteLabel',
  'liftButton',
  'withdrawSection',
  'withdrawReasonLabel',
  'withdrawButton',
  'correctSection',
  'correctedRevisionIdLabel',
  'correctedRevisionVersionLabel',
  'correctionReasonLabel',
  'correctButton',
  'historyTitle',
  'noHistory',
  'historyReason',
  'historyActor',
  'historyAt',
  'actionAuthorize',
  'actionLiftHold',
  'actionWithdraw',
  'actionCorrect',
  'missingEffectiveFrom',
  'invalidEffectiveFrom',
  'missingHoldReason',
  'missingHoldExpiresAt',
  'invalidHoldExpiresAt',
  'holdExpiresInPast',
  'missingLiftNote',
  'missingWithdrawReason',
  'missingCorrectedRevisionId',
  'invalidCorrectedRevisionId',
  'sameCorrectedRevisionId',
  'missingCorrectedRevisionVersion',
  'missingCorrectionReason',
  'compareSummary',
  'compareNoRelease',
  'compareServerSummary',
  'releaseLoaded',
  'authorizedOk',
  'liftedOk',
  'withdrawnOk',
  'correctedOk',
  'submitting',
] as const;

/** One patient release label key. */
export type PatientReleaseMessageKey = (typeof patientReleaseKeys)[number];

/** English and Arabic labels with identical key sets. */
export const patientReleaseMessages: Record<Locale, Record<PatientReleaseMessageKey, string>> = {
  en: {
    title: 'Patient release decision',
    separateDecision:
      'Release is a separate decision from signing and from acknowledging a result.',
    kindLabel: 'Release timing',
    kindImmediate: 'Immediate',
    kindTimed: 'Timed',
    kindHold: 'Hold',
    effectiveFromLabel: 'Effective from (UTC)',
    holdReasonLabel: 'Hold reason (required)',
    holdExpiresAtLabel: 'Hold review date (required)',
    authorizeButton: 'Authorize release',
    currentRelease: 'Current release',
    noRelease: 'No release has been authorized for this report revision.',
    stateLabel: 'State',
    kindValueLabel: 'Kind',
    visibilityLabel: 'Patient visibility',
    visibleNow: 'Visible to patient now',
    notVisible: 'Not visible to patient now',
    revisionLabel: 'Revision',
    policyVersionLabel: 'Policy version',
    issuingOrganizationLabel: 'Issuing organization',
    effectiveFromValueLabel: 'Effective from',
    holdReasonValueLabel: 'Hold reason',
    holdExpiresAtValueLabel: 'Hold review date',
    reviewedByLabel: 'Reviewed by',
    reviewedAtLabel: 'Reviewed at',
    supersedesLabel: 'Supersedes',
    stateHeld: 'Held',
    stateAuthorized: 'Authorized',
    stateWithdrawn: 'Withdrawn',
    stateCorrected: 'Corrected',
    liftSection: 'Lift hold',
    liftNoteLabel: 'Review note (required)',
    liftButton: 'Lift hold',
    withdrawSection: 'Withdraw release',
    withdrawReasonLabel: 'Withdrawal reason (required)',
    withdrawButton: 'Withdraw release',
    correctSection: 'Correct release',
    correctedRevisionIdLabel: 'Corrected revision ID (required)',
    correctedRevisionVersionLabel: 'Corrected revision version (required)',
    correctionReasonLabel: 'Correction reason (required)',
    correctButton: 'Record correction',
    historyTitle: 'Release history',
    noHistory: 'No release history yet.',
    historyReason: 'Reason',
    historyActor: 'Actor',
    historyAt: 'Recorded at',
    actionAuthorize: 'Release authorized',
    actionLiftHold: 'Hold lifted',
    actionWithdraw: 'Release withdrawn',
    actionCorrect: 'Release corrected',
    missingEffectiveFrom: 'Enter when a timed release becomes effective.',
    invalidEffectiveFrom: 'Enter effective time as a UTC instant (for example, 2026-06-01T00:00:00Z).',
    missingHoldReason: 'State why this release is on hold.',
    missingHoldExpiresAt: 'Enter the hold review date.',
    invalidHoldExpiresAt: 'Enter the hold review date as a UTC instant (for example, 2026-06-01T00:00:00Z).',
    holdExpiresInPast: 'Hold review date must be in the future.',
    missingLiftNote: 'Record the review note before lifting the hold.',
    missingWithdrawReason: 'State why this release is being withdrawn.',
    missingCorrectedRevisionId: 'Enter the corrected revision identifier.',
    invalidCorrectedRevisionId: 'Corrected revision ID must be 3–128 characters (letters, digits, ., _, :, -).',
    sameCorrectedRevisionId: 'Corrected revision ID must differ from the current revision.',
    missingCorrectedRevisionVersion: 'Enter the corrected revision version (a positive number).',
    missingCorrectionReason: 'State why this release is being corrected.',
    compareSummary: 'Server: {server}\nLocal: {local}',
    compareNoRelease: 'No release loaded',
    compareServerSummary: 'State: {state}, Kind: {kind}, v{version}, Effective: {effectiveFrom}',
    releaseLoaded: 'Release loaded.',
    authorizedOk: 'Release authorized.',
    liftedOk: 'Hold lifted.',
    withdrawnOk: 'Release withdrawn.',
    correctedOk: 'Correction recorded.',
    submitting: 'Saving…',
  },
  ar: {
    title: 'قرار إتاحة التقرير للمريض',
    separateDecision: 'الإتاحة قرار منفصل عن التوقيع وعن الإقرار بالنتيجة.',
    kindLabel: 'توقيت الإتاحة',
    kindImmediate: 'فوري',
    kindTimed: 'مؤقت',
    kindHold: 'معلّق',
    effectiveFromLabel: 'ساري من (UTC)',
    holdReasonLabel: 'سبب التعليق (مطلوب)',
    holdExpiresAtLabel: 'تاريخ مراجعة التعليق (مطلوب)',
    authorizeButton: 'اعتماد الإتاحة',
    currentRelease: 'الإتاحة الحالية',
    noRelease: 'لم يتم اعتماد إتاحة لمراجعة هذا التقرير بعد.',
    stateLabel: 'الحالة',
    kindValueLabel: 'النوع',
    visibilityLabel: 'ظهور المريض',
    visibleNow: 'ظاهر للمريض الآن',
    notVisible: 'غير ظاهر للمريض الآن',
    revisionLabel: 'المراجعة',
    policyVersionLabel: 'إصدار السياسة',
    issuingOrganizationLabel: 'الجهة المُصدِرة',
    effectiveFromValueLabel: 'ساري من',
    holdReasonValueLabel: 'سبب التعليق',
    holdExpiresAtValueLabel: 'تاريخ مراجعة التعليق',
    reviewedByLabel: 'تمت المراجعة بواسطة',
    reviewedAtLabel: 'تاريخ المراجعة',
    supersedesLabel: 'يحلّ محل',
    stateHeld: 'معلّق',
    stateAuthorized: 'معتمد',
    stateWithdrawn: 'مُسحوب',
    stateCorrected: 'مُصحّح',
    liftSection: 'رفع التعليق',
    liftNoteLabel: 'ملاحظة المراجعة (مطلوبة)',
    liftButton: 'رفع التعليق',
    withdrawSection: 'سحب الإتاحة',
    withdrawReasonLabel: 'سبب السحب (مطلوب)',
    withdrawButton: 'سحب الإتاحة',
    correctSection: 'تصحيح الإتاحة',
    correctedRevisionIdLabel: 'معرّف المراجعة المُصحّحة (مطلوب)',
    correctedRevisionVersionLabel: 'إصدار المراجعة المُصحّحة (مطلوب)',
    correctionReasonLabel: 'سبب التصحيح (مطلوب)',
    correctButton: 'تسجيل التصحيح',
    historyTitle: 'سجل الإتاحة',
    noHistory: 'لا يوجد سجل إتاحة بعد.',
    historyReason: 'السبب',
    historyActor: 'الفاعل',
    historyAt: 'وقت التسجيل',
    actionAuthorize: 'اعتماد الإتاحة',
    actionLiftHold: 'رفع التعليق',
    actionWithdraw: 'سحب الإتاحة',
    actionCorrect: 'تصحيح الإتاحة',
    missingEffectiveFrom: 'أدخل وقت سريان الإتاحة المؤقتة.',
    invalidEffectiveFrom: 'أدخل وقت السريان كتوقيت UTC قياسي (مثال: 2026-06-01T00:00:00Z).',
    missingHoldReason: 'اذكر سبب تعليق هذه الإتاحة.',
    missingHoldExpiresAt: 'أدخل تاريخ مراجعة التعليق.',
    invalidHoldExpiresAt: 'أدخل تاريخ مراجعة التعليق كتوقيت UTC قياسي (مثال: 2026-06-01T00:00:00Z).',
    holdExpiresInPast: 'يجب أن يكون تاريخ مراجعة التعليق في المستقبل.',
    missingLiftNote: 'سجّل ملاحظة المراجعة قبل رفع التعليق.',
    missingWithdrawReason: 'اذكر سبب سحب هذه الإتاحة.',
    missingCorrectedRevisionId: 'أدخل معرّف المراجعة المُصحّحة.',
    invalidCorrectedRevisionId: 'يجب أن يتكوّن معرّف المراجعة المُصحّحة من 3 إلى 128 حرفًا (أحرف أو أرقام أو . أو _ أو : أو -).',
    sameCorrectedRevisionId: 'يجب أن يختلف معرّف المراجعة المُصحّحة عن المراجعة الحالية.',
    missingCorrectedRevisionVersion: 'أدخل إصدار المراجعة المُصحّحة (رقم موجب).',
    missingCorrectionReason: 'اذكر سبب تصحيح هذه الإتاحة.',
    compareSummary: 'الخادم: {server}\nالمحلي: {local}',
    compareNoRelease: 'لا توجد إتاحة محمّلة',
    compareServerSummary: 'الحالة: {state}، النوع: {kind}، الإصدار: {version}، السريان: {effectiveFrom}',
    releaseLoaded: 'تم تحميل الإتاحة.',
    authorizedOk: 'تم اعتماد الإتاحة.',
    liftedOk: 'تم رفع التعليق.',
    withdrawnOk: 'تم سحب الإتاحة.',
    correctedOk: 'تم تسجيل التصحيح.',
    submitting: 'جارٍ الحفظ…',
  },
};

/** Look up one release label for the active locale. */
export function releaseText(locale: Locale, key: PatientReleaseMessageKey): string {
  return patientReleaseMessages[locale][key];
}

/** Fill named placeholders, leaving unknown ones visible rather than blank. */
export function releaseMessage(
  locale: Locale,
  key: PatientReleaseMessageKey,
  values: Readonly<Record<string, string>> = {},
): string {
  return fillMessagePlaceholders(releaseText(locale, key), values);
}

/** Release-kind label keys, indexed by kind. */
const KIND_KEYS: Readonly<Record<ReleaseKind, PatientReleaseMessageKey>> = {
  IMMEDIATE: 'kindImmediate',
  TIMED: 'kindTimed',
  HOLD: 'kindHold',
};

/** Resolve the label key for a release kind. */
export function kindKey(kind: ReleaseKind): PatientReleaseMessageKey {
  return KIND_KEYS[kind];
}

/** Release-state label keys, indexed by state. */
const STATE_KEYS: Readonly<Record<ReleaseState, PatientReleaseMessageKey>> = {
  HELD: 'stateHeld',
  AUTHORIZED: 'stateAuthorized',
  WITHDRAWN: 'stateWithdrawn',
  CORRECTED: 'stateCorrected',
};

/** Resolve the label key for a release state. */
export function stateKey(state: ReleaseState): PatientReleaseMessageKey {
  return STATE_KEYS[state];
}

/** Known backend history action keys mapped to localized message keys. */
const ACTION_KEYS: Readonly<Record<string, PatientReleaseMessageKey>> = {
  RELEASE_AUTHORIZE: 'actionAuthorize',
  RELEASE_LIFT_HOLD: 'actionLiftHold',
  RELEASE_WITHDRAW: 'actionWithdraw',
  RELEASE_CORRECT: 'actionCorrect',
};

/** Resolve a localized label for a history action, falling back to the raw token. */
export function actionLabel(locale: Locale, action: string): string {
  const key = Object.hasOwn(ACTION_KEYS, action) ? ACTION_KEYS[action] : undefined;
  return key === undefined ? action : releaseText(locale, key);
}

/** Resolve a localized label for a wire state string, falling back to the raw token. */
export function stateLabel(locale: Locale, state: string): string {
  const parsed = parseReleaseState(state);
  return parsed === null ? state : releaseText(locale, stateKey(parsed));
}

/** Format an instant for display in the release panel (UTC, Latin digits). */
export function formatReleaseTime(iso: string, locale: Locale): string {
  return formatInstant(iso, 'UTC', locale);
}
