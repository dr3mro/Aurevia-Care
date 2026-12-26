/**
 * Pure domain model for the structured imaging report screen (RAD-01, XCH-05).
 *
 * The screen publishes a signed interpretation, appends signed addenda that keep
 * the original revisions, and surfaces addenda the referrer has not acknowledged.
 * All rules here are side-effect free: they decide what the UI may do and how to
 * project wire values, but they never fetch, store or log clinical content.
 */

/** Wire name of an addendum acknowledgment state. */
export type AcknowledgmentState = 'OPEN' | 'ACKNOWLEDGED';

/** Wire name of an interpretation revision kind. */
export type InterpretationKind = 'INITIAL' | 'ADDENDUM';

/** One immutable interpretation revision returned by the report API. */
export interface InterpretationRevision {
  organizationId: string;
  orderId: string;
  version: number;
  supersedesVersion: number | null;
  kind: InterpretationKind;
  patientId: string | null;
  studyInstanceUid: string | null;
  technique: string | null;
  comparison: string | null;
  findings: string | null;
  impression: string | null;
  followUp: string | null;
  signer: string | null;
  attestation: string | null;
  signedAt: string | null;
  templateVersion: string | null;
  reason: string | null;
}

/** One addendum acknowledgment receipt returned by the report API. */
export interface AddendumReceiptView {
  organizationId: string;
  orderId: string;
  version: number;
  referrer: string;
  notifiedAt: string;
  state: AcknowledgmentState;
  acknowledgedAt: string | null;
  acknowledgedBy: string | null;
  /** Derived in the UI from /addenda/overdue membership; never a wire field. */
  overdue: boolean;
}

/** The delivered report aggregate projected for the screen. */
export interface ImagingReport {
  organizationId: string;
  orderId: string;
  patientId: string | null;
  referrer: string;
  version: number;
  revisions: readonly InterpretationRevision[];
  addenda: readonly AddendumReceiptView[];
}

/** Typed draft the clinician edits before publishing or amending a report. */
export interface ReportDraft {
  referrer: string;
  patientId: string;
  studyInstanceUid: string;
  technique: string;
  comparison: string;
  findings: string;
  impression: string;
  followUp: string;
  attestation: string;
  signedAt: string;
  templateVersion: string;
  reason: string;
}

/** Outcome of comparing entered study labels with the report/order context. */
export interface StudyContextCheck {
  ok: boolean;
  patientMatches: boolean;
  studyMatches: boolean;
}

/** Context identity known from the loaded report (or order context when present). */
export interface ReportContext {
  patientId: string | null;
  studyInstanceUid: string | null;
}

/**
 * Build an empty draft. Callers prefill known order context when available so
 * the clinician does not retype identifiers the route already carries.
 */
export function emptyDraft(orderContext?: {
  referrer?: string;
  patientId?: string;
  studyInstanceUid?: string;
}): ReportDraft {
  return {
    referrer: orderContext?.referrer ?? '',
    patientId: orderContext?.patientId ?? '',
    studyInstanceUid: orderContext?.studyInstanceUid ?? '',
    technique: '',
    comparison: '',
    findings: '',
    impression: '',
    followUp: '',
    attestation: '',
    signedAt: '',
    templateVersion: 'v1',
    reason: '',
  };
}

const ISO_INSTANT_PATTERN =
  /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})(?:\.\d{1,9})?Z$/;

const DRAFT_FIELDS: readonly (keyof ReportDraft)[] = [
  'referrer',
  'patientId',
  'studyInstanceUid',
  'technique',
  'comparison',
  'findings',
  'impression',
  'followUp',
  'attestation',
  'signedAt',
  'templateVersion',
  'reason',
];

/** True when a value contains non-whitespace content. */
export function hasText(value: string): boolean {
  return value.trim().length > 0;
}

/**
 * True when `value` is a strict UTC ISO-8601 instant matching Java
 * `Instant.parse` (`YYYY-MM-DDTHH:MM:SS(.frac)?Z` with a valid calendar date
 * and wall-clock time).
 */
export function isValidIsoInstant(value: string): boolean {
  const match = ISO_INSTANT_PATTERN.exec(value);
  if (match === null) {
    return false;
  }
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const hour = Number(match[4]);
  const minute = Number(match[5]);
  const second = Number(match[6]);
  if (month < 1 || month > 12 || hour > 23 || minute > 59 || second > 59) {
    return false;
  }
  const probe = new Date(0);
  probe.setUTCFullYear(year, month - 1, day);
  return probe.getUTCFullYear() === year && probe.getUTCMonth() === month - 1;
}

/** True when any editable field of `draft` differs from `baseline`. */
export function isDraftDirty(draft: ReportDraft, baseline: ReportDraft): boolean {
  return DRAFT_FIELDS.some((field) => draft[field] !== baseline[field]);
}

/**
 * Compare the draft's patient/study labels with the known report context.
 *
 * A report may only be amended for the same patient and study. When there is no
 * known context (no report loaded yet), the check passes and the server remains
 * the authority; when context exists, a mismatch is refused locally so a
 * wrong-patient study is never submitted (RAD-01).
 */
export function checkStudyContext(
  draft: Pick<ReportDraft, 'patientId' | 'studyInstanceUid'>,
  context: ReportContext | undefined,
): StudyContextCheck {
  if (context === undefined) {
    return { ok: true, patientMatches: true, studyMatches: true };
  }
  const patientMatches =
    context.patientId === null || draft.patientId.trim() === context.patientId.trim();
  const studyMatches =
    context.studyInstanceUid === null ||
    draft.studyInstanceUid.trim() === context.studyInstanceUid.trim();
  return { ok: patientMatches && studyMatches, patientMatches, studyMatches };
}

/** True when the signed narrative fields are all present and `signedAt` is a valid UTC instant. */
function hasSignedNarrative(draft: ReportDraft): boolean {
  return (
    hasText(draft.technique) &&
    hasText(draft.comparison) &&
    hasText(draft.findings) &&
    hasText(draft.impression) &&
    hasText(draft.followUp) &&
    hasText(draft.attestation) &&
    isValidIsoInstant(draft.signedAt) &&
    hasText(draft.templateVersion)
  );
}

/** True when patient/study identity fields are present. */
function hasStudyIdentity(draft: Pick<ReportDraft, 'patientId' | 'studyInstanceUid'>): boolean {
  return hasText(draft.patientId) && hasText(draft.studyInstanceUid);
}

/**
 * Whether the publish action may be attempted.
 *
 * Publishing creates the initial signed report. It requires the signed fields
 * and a matching study context; once a report exists the screen uses addendum
 * instead of a second publish.
 */
export function canPublish(
  report: ImagingReport | undefined,
  draft: ReportDraft,
  context?: ReportContext,
): boolean {
  if (report !== undefined) {
    return false;
  }
  return (
    checkStudyContext(draft, context).ok &&
    hasText(draft.referrer) &&
    hasStudyIdentity(draft) &&
    hasSignedNarrative(draft)
  );
}

/**
 * Whether a signed addendum may be attempted for the current report.
 *
 * Addenda keep the original revision; they require a loaded report, a signed
 * draft, a reason, and the same patient/study context as the report.
 */
export function canAddAddendum(
  report: ImagingReport | undefined,
  draft: ReportDraft,
): boolean {
  if (report === undefined) {
    return false;
  }
  const contextOk = checkStudyContext(draft, {
    patientId: report.patientId,
    studyInstanceUid: currentStudyInstanceUid(report),
  }).ok;
  return contextOk && hasStudyIdentity(draft) && hasSignedNarrative(draft) && hasText(draft.reason);
}

/** Return the study instance UID of the current revision, when present. */
export function currentStudyInstanceUid(report: ImagingReport): string | null {
  return report.revisions[report.revisions.length - 1]?.studyInstanceUid ?? null;
}

/** Return the current (latest) revision, if any. */
export function currentRevision(report: ImagingReport): InterpretationRevision | undefined {
  return report.revisions[report.revisions.length - 1];
}

/**
 * True when the report has a signed current revision and the form should be
 * read-only for the signed content. A new addendum is composed separately.
 */
export function isSigned(report: ImagingReport | undefined): boolean {
  if (report === undefined) {
    return false;
  }
  const current = currentRevision(report);
  return current !== undefined && hasText(current.signedAt ?? '');
}

/** Whether an addendum receipt is still awaiting referrer acknowledgment. */
export function isOpenAddendum(receipt: Pick<AddendumReceiptView, 'state'>): boolean {
  return receipt.state === 'OPEN';
}

/** Mark overdue receipts by version for the given order using the overdue list. */
export function markOverdue(
  addenda: readonly AddendumReceiptView[],
  overdueVersions: ReadonlySet<number>,
): AddendumReceiptView[] {
  return addenda.map((receipt) => ({
    ...receipt,
    overdue: overdueVersions.has(receipt.version),
  }));
}

/** Collect overdue addendum versions for one order from the overdue endpoint rows. */
export function overdueVersionSet(
  receipts: readonly Pick<AddendumReceiptView, 'orderId' | 'version'>[],
  orderId: string,
): ReadonlySet<number> {
  return new Set(receipts.filter((r) => r.orderId === orderId).map((r) => r.version));
}

/** Filter addenda that are open (unacknowledged) for display emphasis. */
export function openAddenda(addenda: readonly AddendumReceiptView[]): AddendumReceiptView[] {
  return addenda.filter((receipt) => isOpenAddendum(receipt));
}

/**
 * Project a draft from the current revision for compose/display.
 * Missing values become empty strings for controlled inputs. The addendum
 * reason is intentionally left blank so a new addendum cannot reuse a stale
 * reason from the previous revision (RAD-01).
 */
export function draftFromRevision(
  revision: InterpretationRevision,
  referrer: string,
): ReportDraft {
  return {
    referrer,
    patientId: revision.patientId ?? '',
    studyInstanceUid: revision.studyInstanceUid ?? '',
    technique: revision.technique ?? '',
    comparison: revision.comparison ?? '',
    findings: revision.findings ?? '',
    impression: revision.impression ?? '',
    followUp: revision.followUp ?? '',
    attestation: revision.attestation ?? '',
    signedAt: revision.signedAt ?? '',
    templateVersion: revision.templateVersion ?? 'v1',
    reason: '',
  };
}

/** Format a revision label for history lists. */
export function revisionLabel(revision: Pick<InterpretationRevision, 'version' | 'kind'>): string {
  return `v${revision.version} ${revision.kind}`;
}

/**
 * True when the report text indicates a critical finding that needs urgent
 * communication (XCH-05). This is a local UI cue only; the critical-result
 * workflow owns the actual communication/acknowledgment record.
 */
export function hasCriticalFinding(draft: Pick<ReportDraft, 'findings' | 'impression'>): boolean {
  const haystack = `${draft.findings} ${draft.impression}`.toLowerCase();
  return haystack.includes('critical');
}
