/**
 * Patient release decision panel for a signed report revision (XCH-06, PAT-02, WEB-09).
 *
 * Renders authorize/hold/lift/correct/withdraw controls and decision history.
 * Release is a separate decision from signing and from acknowledging a result.
 * The panel resets cleanly on scope changes, cancels superseded loads, guards
 * concurrent actions, keeps typed work on conflict, and exposes WEB-09 recovery.
 */
import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import { MixedScriptText } from '../../components/MixedScriptText';
import {
  ConflictState,
  ErrorState,
  ForbiddenState,
  LoadingState,
  SessionExpiredState,
} from '../../components/StateViews';
import { useI18n } from '../../i18n/I18nProvider';
import type { Locale } from '../../i18n/messages';
import { useTheme } from '../../theme/ThemeProvider';
import { TransportError } from '../../api/transport';
import {
  authorizeRelease as authorizeReleaseApi,
  correctRelease as correctReleaseApi,
  getRelease as getReleaseApi,
  getReleaseHistory as getReleaseHistoryApi,
  liftReleaseHold as liftReleaseHoldApi,
  withdrawRelease as withdrawReleaseApi,
  type AuthorizeReleaseBody,
  type CorrectBody,
  type LiftHoldBody,
  type WithdrawBody,
} from './api';
import {
  canCorrect,
  canLiftHold,
  canWithdraw,
  hasReason,
  validateAuthorizeDraft,
  validateCorrectDraft,
  visibleNow,
  type PatientRelease,
  type ReleaseEvent,
  type ReleaseKind,
} from './domain';
import {
  actionLabel,
  formatReleaseTime,
  kindKey,
  releaseMessage,
  releaseText,
  stateKey,
  stateLabel,
  type PatientReleaseMessageKey,
} from './releaseMessages';

/** Injected API surface so tests can supply deterministic transport behavior. */
export interface PatientReleaseApi {
  authorizeRelease: typeof authorizeReleaseApi;
  liftReleaseHold: typeof liftReleaseHoldApi;
  withdrawRelease: typeof withdrawReleaseApi;
  correctRelease: typeof correctReleaseApi;
  getRelease: typeof getReleaseApi;
  getReleaseHistory: typeof getReleaseHistoryApi;
}

const defaultApi: PatientReleaseApi = {
  authorizeRelease: authorizeReleaseApi,
  liftReleaseHold: liftReleaseHoldApi,
  withdrawRelease: withdrawReleaseApi,
  correctRelease: correctReleaseApi,
  getRelease: getReleaseApi,
  getReleaseHistory: getReleaseHistoryApi,
};

/** Props for {@link PatientReleasePanel}. */
export interface PatientReleasePanelProps {
  organizationId: string;
  patientId: string;
  revisionId: string;
  revisionVersion: number;
  policyVersion: number;
  releaseId?: string | undefined;
  initialRelease?: PatientRelease | null | undefined;
  initialHistory?: ReleaseEvent[] | undefined;
  now?: () => number;
  releaseApi?: PatientReleaseApi;
  generateIdempotencyKey?: () => string;
}

type ActionKey = 'authorize' | 'lift' | 'withdraw' | 'correct';
type IdempotencyKeys = Record<ActionKey, string>;

interface DraftFields {
  kind: ReleaseKind;
  effectiveFrom: string;
  holdReason: string;
  holdExpiresAt: string;
  liftNote: string;
  withdrawReason: string;
  correctedRevisionId: string;
  correctedRevisionVersion: string;
  correctionReason: string;
}

type TextDraftField = Exclude<keyof DraftFields, 'kind'>;

const EMPTY_DRAFT: DraftFields = {
  kind: 'IMMEDIATE',
  effectiveFrom: '',
  holdReason: '',
  holdExpiresAt: '',
  liftNote: '',
  withdrawReason: '',
  correctedRevisionId: '',
  correctedRevisionVersion: '',
  correctionReason: '',
};

const ACTION_FOR_FIELD: Readonly<Record<TextDraftField, ActionKey>> = {
  effectiveFrom: 'authorize',
  holdReason: 'authorize',
  holdExpiresAt: 'authorize',
  liftNote: 'lift',
  withdrawReason: 'withdraw',
  correctedRevisionId: 'correct',
  correctedRevisionVersion: 'correct',
  correctionReason: 'correct',
};

type StatusNotice =
  | { kind: 'none' }
  | { kind: 'message'; key: PatientReleaseMessageKey }
  | { kind: 'compare'; release: PatientRelease | null; snapshot: DraftFields };

function isConflictError(error: TransportError): boolean {
  return error.kind === 'conflict' || error.kind === 'precondition-required';
}

function toTransportError(value: unknown): TransportError {
  if (value instanceof TransportError) {
    return value;
  }
  return new TransportError('server', {
    correlationId: undefined,
    code: undefined,
    retryAfterSeconds: undefined,
  });
}

function defaultIdempotencyKey(): string {
  return crypto.randomUUID();
}

function formatDraftSnapshot(locale: Locale, fields: DraftFields): string {
  const entries: [PatientReleaseMessageKey, string][] = [
    ['kindLabel', releaseText(locale, kindKey(fields.kind))],
    ['effectiveFromValueLabel', fields.effectiveFrom],
    ['holdReasonValueLabel', fields.holdReason],
    ['holdExpiresAtValueLabel', fields.holdExpiresAt],
    ['liftNoteLabel', fields.liftNote],
    ['withdrawReasonLabel', fields.withdrawReason],
    ['correctedRevisionIdLabel', fields.correctedRevisionId],
    ['correctedRevisionVersionLabel', fields.correctedRevisionVersion],
    ['correctionReasonLabel', fields.correctionReason],
  ];
  return entries
    .filter(([, value]) => value.trim() !== '')
    .map(([key, value]) => `${releaseText(locale, key)}: ${value}`)
    .join('\n');
}

function formatCompareStatus(
  locale: Locale,
  release: PatientRelease | null,
  fields: DraftFields,
): string {
  const server =
    release === null
      ? releaseText(locale, 'compareNoRelease')
      : releaseMessage(locale, 'compareServerSummary', {
          state: releaseText(locale, stateKey(release.state)),
          kind: releaseText(locale, kindKey(release.kind)),
          version: String(release.version),
          effectiveFrom: release.effectiveFrom,
        });
  return releaseMessage(locale, 'compareSummary', {
    server,
    local: formatDraftSnapshot(locale, fields),
  });
}

function resolveStatusText(locale: Locale, notice: StatusNotice): string {
  if (notice.kind === 'none') {
    return '';
  }
  if (notice.kind === 'message') {
    return releaseText(locale, notice.key);
  }
  return formatCompareStatus(locale, notice.release, notice.snapshot);
}

/** Render the mapped action error state (WEB-09). */
function ActionErrorView({ error, onRetry }: { error: TransportError | null; onRetry: () => void }) {
  if (error === null || isConflictError(error)) {
    return null;
  }
  if (error.kind === 'session-expired') {
    return <SessionExpiredState onSignIn={onRetry} />;
  }
  if (error.kind === 'forbidden') {
    return <ForbiddenState />;
  }
  return <ErrorState correlationId={error.correlationId} onRetry={onRetry} />;
}

interface AuthorizeFormProps {
  locale: Locale;
  spacing: string;
  pending: boolean;
  fields: DraftFields;
  onKindChange: (kind: ReleaseKind) => void;
  onFieldChange: (field: TextDraftField, value: string) => void;
  error: string;
  onSubmit: () => void;
}

function AuthorizeForm({ locale, spacing, pending, fields, onKindChange, onFieldChange, error, onSubmit }: AuthorizeFormProps) {
  const idPrefix = useId();
  const kindId = `${idPrefix}-release-kind`;
  const effectiveId = `${idPrefix}-release-effective-from`;
  const holdReasonId = `${idPrefix}-release-hold-reason`;
  const holdExpiresId = `${idPrefix}-release-hold-expires`;

  return (
    <div style={{ display: 'grid', gap: spacing }}>
      <p>{releaseText(locale, 'noRelease')}</p>
      <form
        aria-label={releaseText(locale, 'title')}
        style={{ display: 'grid', gap: spacing }}
        onSubmit={(e) => {
          e.preventDefault();
          onSubmit();
        }}
      >
        <label htmlFor={kindId}>{releaseText(locale, 'kindLabel')}</label>
        <select
          id={kindId}
          value={fields.kind}
          disabled={pending}
          onChange={(e) => {
            const v = e.target.value;
            if (v === 'IMMEDIATE' || v === 'TIMED' || v === 'HOLD') {
              onKindChange(v);
            }
          }}
        >
          <option value="IMMEDIATE">{releaseText(locale, 'kindImmediate')}</option>
          <option value="TIMED">{releaseText(locale, 'kindTimed')}</option>
          <option value="HOLD">{releaseText(locale, 'kindHold')}</option>
        </select>
        {fields.kind === 'TIMED' ? (
          <>
            <label htmlFor={effectiveId}>{releaseText(locale, 'effectiveFromLabel')}</label>
            <input
              id={effectiveId}
              value={fields.effectiveFrom}
              disabled={pending}
              onChange={(e) => onFieldChange('effectiveFrom', e.target.value)}
            />
          </>
        ) : null}
        {fields.kind === 'HOLD' ? (
          <>
            <label htmlFor={holdReasonId}>{releaseText(locale, 'holdReasonLabel')}</label>
            <textarea
              id={holdReasonId}
              value={fields.holdReason}
              disabled={pending}
              onChange={(e) => onFieldChange('holdReason', e.target.value)}
            />
            <label htmlFor={holdExpiresId}>{releaseText(locale, 'holdExpiresAtLabel')}</label>
            <input
              id={holdExpiresId}
              value={fields.holdExpiresAt}
              disabled={pending}
              onChange={(e) => onFieldChange('holdExpiresAt', e.target.value)}
            />
          </>
        ) : null}
        {error !== '' ? <p role="alert" data-testid="authorize-error">{error}</p> : null}
        <button type="submit" disabled={pending}>
          {pending ? releaseText(locale, 'submitting') : releaseText(locale, 'authorizeButton')}
        </button>
      </form>
    </div>
  );
}

/** Render the XCH-06/PAT-02 metadata for the active release. */
function ReleaseDetails({ release, locale, now, spacing }: { release: PatientRelease; locale: Locale; now: () => number; spacing: string }) {
  const releaseVisible = visibleNow(release, now());
  return (
    <div data-testid="current-release" style={{ display: 'grid', gap: spacing }}>
      <h4>{releaseText(locale, 'currentRelease')}</h4>
      <p>{releaseText(locale, 'stateLabel')}: {releaseText(locale, stateKey(release.state))}</p>
      <p>{releaseText(locale, 'kindValueLabel')}: {releaseText(locale, kindKey(release.kind))}</p>
      <p data-testid="release-visibility">
        {releaseText(locale, 'visibilityLabel')}: {releaseVisible ? releaseText(locale, 'visibleNow') : releaseText(locale, 'notVisible')}
      </p>
      <p><code dir="ltr">{release.id}</code> v{release.version}</p>
      <p>{releaseText(locale, 'revisionLabel')}: <code dir="ltr">{release.revisionId}</code> v{release.revisionVersion}</p>
      <p>{releaseText(locale, 'policyVersionLabel')}: <code dir="ltr">v{release.policyVersion}</code></p>
      <p>{releaseText(locale, 'issuingOrganizationLabel')}: <code dir="ltr">{release.issuingOrganizationId}</code></p>
      <p>{releaseText(locale, 'effectiveFromValueLabel')}: <time dateTime={release.effectiveFrom}>{formatReleaseTime(release.effectiveFrom, locale)}</time></p>
      {release.holdReason !== null ? <p>{releaseText(locale, 'holdReasonValueLabel')}: <MixedScriptText text={release.holdReason} lang={locale} /></p> : null}
      {release.holdExpiresAt !== null ? <p>{releaseText(locale, 'holdExpiresAtValueLabel')}: <time dateTime={release.holdExpiresAt}>{formatReleaseTime(release.holdExpiresAt, locale)}</time></p> : null}
      {release.reviewedBy !== null ? <p>{releaseText(locale, 'reviewedByLabel')}: <code dir="ltr">{release.reviewedBy}</code></p> : null}
      {release.reviewedAt !== null ? <p>{releaseText(locale, 'reviewedAtLabel')}: <time dateTime={release.reviewedAt}>{formatReleaseTime(release.reviewedAt, locale)}</time></p> : null}
      {release.supersedesId !== null ? <p>{releaseText(locale, 'supersedesLabel')}: <code dir="ltr">{release.supersedesId}</code></p> : null}
    </div>
  );
}

/** Render the append-only release decision history (XCH-06). */
function HistoryList({ history, locale, border, spacing }: { history: ReleaseEvent[]; locale: Locale; border: string; spacing: string }) {
  return (
    <div style={{ display: 'grid', gap: spacing }}>
      <h4>{releaseText(locale, 'historyTitle')}</h4>
      {history.length === 0 ? (
        <p data-testid="no-history">{releaseText(locale, 'noHistory')}</p>
      ) : (
        <ul data-testid="release-history" style={{ listStyle: 'none', margin: 0, padding: 0, display: 'grid', gap: spacing }}>
          {history.map((event) => (
            <li key={event.id} data-testid={`history-${event.id}`} style={{ borderBlockEnd: `1px solid ${border}`, paddingBlock: spacing }}>
              <p><strong>{actionLabel(locale, event.action)}</strong> {event.fromState === null ? '—' : stateLabel(locale, event.fromState)} → {stateLabel(locale, event.toState)}</p>
              {event.reason !== null ? <p>{releaseText(locale, 'historyReason')}: <MixedScriptText text={event.reason} lang={locale} /></p> : null}
              <p>{releaseText(locale, 'historyActor')}: <code dir="ltr">{event.actorId}</code></p>
              <p>{releaseText(locale, 'historyAt')}: <time dateTime={event.occurredAt}>{formatReleaseTime(event.occurredAt, locale)}</time></p>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

interface ActiveReleaseViewProps {
  locale: Locale;
  tokens: { border: string; spacing: { sm: string; md: string } };
  release: PatientRelease;
  history: ReleaseEvent[];
  now: () => number;
  pending: boolean;
  fields: DraftFields;
  onFieldChange: (field: TextDraftField, value: string) => void;
  errors: { lift: string; withdraw: string; correct: string };
  onLift: () => void;
  onWithdraw: () => void;
  onCorrect: () => void;
}

function ActiveReleaseView(props: ActiveReleaseViewProps) {
  const { locale, release, fields, pending, tokens, onFieldChange, errors } = props;
  const idPrefix = useId();
  const liftNoteId = `${idPrefix}-release-lift-note`;
  const withdrawReasonId = `${idPrefix}-release-withdraw-reason`;
  const correctedId = `${idPrefix}-release-corrected-revision-id`;
  const correctedVersionId = `${idPrefix}-release-corrected-revision-version`;
  const correctionReasonId = `${idPrefix}-release-correction-reason`;

  return (
    <div style={{ display: 'grid', gap: tokens.spacing.md }}>
      <ReleaseDetails release={release} locale={locale} now={props.now} spacing={tokens.spacing.sm} />
      {canLiftHold(release.state) ? (
        <form aria-label={releaseText(locale, 'liftSection')} style={{ display: 'grid', gap: tokens.spacing.sm }} onSubmit={(e) => { e.preventDefault(); props.onLift(); }}>
          <h4>{releaseText(locale, 'liftSection')}</h4>
          <label htmlFor={liftNoteId}>{releaseText(locale, 'liftNoteLabel')}</label>
          <textarea id={liftNoteId} value={fields.liftNote} disabled={pending} onChange={(e) => onFieldChange('liftNote', e.target.value)} />
          {errors.lift !== '' ? <p role="alert" data-testid="lift-error">{errors.lift}</p> : null}
          <button type="submit" disabled={pending}>{pending ? releaseText(locale, 'submitting') : releaseText(locale, 'liftButton')}</button>
        </form>
      ) : null}
      {canWithdraw(release.state) ? (
        <form aria-label={releaseText(locale, 'withdrawSection')} style={{ display: 'grid', gap: tokens.spacing.sm }} onSubmit={(e) => { e.preventDefault(); props.onWithdraw(); }}>
          <h4>{releaseText(locale, 'withdrawSection')}</h4>
          <label htmlFor={withdrawReasonId}>{releaseText(locale, 'withdrawReasonLabel')}</label>
          <textarea id={withdrawReasonId} value={fields.withdrawReason} disabled={pending} onChange={(e) => onFieldChange('withdrawReason', e.target.value)} />
          {errors.withdraw !== '' ? <p role="alert" data-testid="withdraw-error">{errors.withdraw}</p> : null}
          <button type="submit" disabled={pending}>{pending ? releaseText(locale, 'submitting') : releaseText(locale, 'withdrawButton')}</button>
        </form>
      ) : null}
      {canCorrect(release.state) ? (
        <form aria-label={releaseText(locale, 'correctSection')} style={{ display: 'grid', gap: tokens.spacing.sm }} onSubmit={(e) => { e.preventDefault(); props.onCorrect(); }}>
          <h4>{releaseText(locale, 'correctSection')}</h4>
          <label htmlFor={correctedId}>{releaseText(locale, 'correctedRevisionIdLabel')}</label>
          <input id={correctedId} value={fields.correctedRevisionId} disabled={pending} onChange={(e) => onFieldChange('correctedRevisionId', e.target.value)} />
          <label htmlFor={correctedVersionId}>{releaseText(locale, 'correctedRevisionVersionLabel')}</label>
          <input id={correctedVersionId} value={fields.correctedRevisionVersion} disabled={pending} onChange={(e) => onFieldChange('correctedRevisionVersion', e.target.value)} />
          <label htmlFor={correctionReasonId}>{releaseText(locale, 'correctionReasonLabel')}</label>
          <textarea id={correctionReasonId} value={fields.correctionReason} disabled={pending} onChange={(e) => onFieldChange('correctionReason', e.target.value)} />
          {errors.correct !== '' ? <p role="alert" data-testid="correct-error">{errors.correct}</p> : null}
          <button type="submit" disabled={pending}>{pending ? releaseText(locale, 'submitting') : releaseText(locale, 'correctButton')}</button>
        </form>
      ) : null}
      <HistoryList history={props.history} locale={locale} border={tokens.border} spacing={tokens.spacing.sm} />
    </div>
  );
}

interface ReleaseDraftState {
  fields: DraftFields;
  setKind: (next: ReleaseKind) => void;
  setField: (field: TextDraftField, value: string) => void;
  resetGroup: (group: ActionKey) => void;
  actionKeys: IdempotencyKeys;
  rotateActionKey: (action: ActionKey) => void;
  copiedSnapshot: DraftFields | null;
  setCopiedSnapshot: (fields: DraftFields | null) => void;
}

function isDirtyDraft(fields: DraftFields): boolean {
  return (
    fields.kind !== 'IMMEDIATE' ||
    hasReason(fields.effectiveFrom) ||
    hasReason(fields.holdReason) ||
    hasReason(fields.holdExpiresAt) ||
    hasReason(fields.liftNote) ||
    hasReason(fields.withdrawReason) ||
    hasReason(fields.correctedRevisionId) ||
    hasReason(fields.correctedRevisionVersion) ||
    hasReason(fields.correctionReason)
  );
}

function useReleaseDrafts(generateIdempotencyKey: () => string): ReleaseDraftState {
  const [fields, setFields] = useState<DraftFields>(EMPTY_DRAFT);
  const [copiedSnapshot, setCopiedSnapshot] = useState<DraftFields | null>(null);
  // Scope one idempotency key per action so concurrent forms never overwrite each other's retry key.
  const [actionKeys, setActionKeys] = useState<IdempotencyKeys>(() => ({
    authorize: generateIdempotencyKey(),
    lift: generateIdempotencyKey(),
    withdraw: generateIdempotencyKey(),
    correct: generateIdempotencyKey(),
  }));

  const rotateActionKey = useCallback(
    (action: ActionKey): void => {
      setActionKeys((prev) => ({ ...prev, [action]: generateIdempotencyKey() }));
    },
    [generateIdempotencyKey],
  );

  // Clearing irrelevant fields prevents a stale hidden value from leaking into the submitted kind.
  const setKind = useCallback(
    (next: ReleaseKind): void => {
      setFields((prev) => ({
        ...prev,
        kind: next,
        effectiveFrom: next === 'TIMED' ? prev.effectiveFrom : '',
        holdReason: next === 'HOLD' ? prev.holdReason : '',
        holdExpiresAt: next === 'HOLD' ? prev.holdExpiresAt : '',
      }));
      rotateActionKey('authorize');
    },
    [rotateActionKey],
  );

  const setField = useCallback(
    (field: TextDraftField, value: string): void => {
      setFields((prev) => ({ ...prev, [field]: value }));
      rotateActionKey(ACTION_FOR_FIELD[field]);
    },
    [rotateActionKey],
  );

  const resetGroup = useCallback((group: ActionKey): void => {
    setFields((prev) => {
      if (group === 'authorize') {
        return { ...prev, kind: 'IMMEDIATE', effectiveFrom: '', holdReason: '', holdExpiresAt: '' };
      }
      if (group === 'lift') {
        return { ...prev, liftNote: '' };
      }
      if (group === 'withdraw') {
        return { ...prev, withdrawReason: '' };
      }
      return { ...prev, correctedRevisionId: '', correctedRevisionVersion: '', correctionReason: '' };
    });
  }, []);

  const dirty = useMemo(() => isDirtyDraft(fields), [fields]);
  useEffect(() => {
    if (!dirty) {
      return;
    }
    const handler = (event: BeforeUnloadEvent): void => {
      event.preventDefault();
      Reflect.set(event, 'returnValue', '');
    };
    window.addEventListener('beforeunload', handler);
    return () => {
      window.removeEventListener('beforeunload', handler);
    };
  }, [dirty]);

  return { fields, setKind, setField, resetGroup, actionKeys, rotateActionKey, copiedSnapshot, setCopiedSnapshot };
}

interface LoadRequest {
  api: PatientReleaseApi;
  id: string;
  organizationId: string;
  controller: AbortController;
  isStale: (controller: AbortController) => boolean;
  onSuccess: (release: PatientRelease, history: ReleaseEvent[]) => void;
  onError: (error: TransportError) => void;
  onDone: (controller: AbortController) => void;
}

async function runLoadRequest(req: LoadRequest): Promise<void> {
  try {
    const [release, history] = await Promise.all([
      req.api.getRelease(req.id, req.organizationId, req.controller.signal),
      req.api.getReleaseHistory(req.id, req.organizationId, req.controller.signal),
    ]);
    if (!req.isStale(req.controller)) {
      req.onSuccess(release, history);
    }
  } catch (value) {
    if (!req.isStale(req.controller)) {
      req.onError(toTransportError(value));
    }
  } finally {
    req.onDone(req.controller);
  }
}

function useAbortScope() {
  const mountedRef = useRef(true);
  const mutatingRef = useRef(false);
  const controllerRef = useRef<AbortController | null>(null);
  const isStale = useCallback(
    (c: AbortController): boolean => c.signal.aborted || !mountedRef.current || controllerRef.current !== c,
    [],
  );
  const swap = useCallback((): AbortController => {
    controllerRef.current?.abort();
    const next = new AbortController();
    controllerRef.current = next;
    return next;
  }, []);
  const release = useCallback((c: AbortController): void => {
    if (controllerRef.current === c) {
      controllerRef.current = null;
    }
  }, []);
  const beginMutation = useCallback((): boolean => {
    if (mutatingRef.current) {
      return false;
    }
    mutatingRef.current = true;
    return true;
  }, []);
  const endMutation = useCallback((): void => {
    mutatingRef.current = false;
  }, []);
  const isMutating = useCallback((): boolean => mutatingRef.current, []);
  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      controllerRef.current?.abort();
      controllerRef.current = null;
    };
  }, []);
  return useMemo(
    () => ({ mountedRef, controllerRef, isStale, swap, release, beginMutation, endMutation, isMutating }),
    [isStale, swap, release, beginMutation, endMutation, isMutating],
  );
}

interface MutationRunnerDeps {
  scope: ReturnType<typeof useAbortScope>;
  api: PatientReleaseApi;
  organizationId: string;
  rotateActionKey: (action: ActionKey) => void;
  clearCopied: () => void;
  setHistory: (events: ReleaseEvent[]) => void;
  setPending: (v: boolean) => void;
  setActionError: (err: TransportError | null) => void;
  setStatusNotice: (notice: StatusNotice) => void;
  setConflict: (v: boolean) => void;
}

function useMutationRunner(deps: MutationRunnerDeps) {
  const { scope, api, organizationId, rotateActionKey, clearCopied, setHistory, setPending, setActionError, setStatusNotice, setConflict } = deps;
  const refreshHistory = useCallback(
    async (id: string): Promise<void> => {
      const controller = scope.swap();
      try {
        const events = await api.getReleaseHistory(id, organizationId, controller.signal);
        if (!scope.isStale(controller)) {
          setHistory(events);
        }
      } catch (value) {
        if (!scope.isStale(controller)) {
          setActionError(toTransportError(value));
        }
      } finally {
        scope.release(controller);
      }
    },
    [api, organizationId, scope, setActionError, setHistory],
  );
  return useCallback(
    async <T,>(actionKey: ActionKey, request: () => Promise<T>, commit: (result: T) => string): Promise<void> => {
      if (!scope.beginMutation()) {
        return;
      }
      setPending(true);
      setActionError(null);
      setStatusNotice({ kind: 'none' });
      clearCopied();
      try {
        const result = await request();
        if (!scope.mountedRef.current) {
          return;
        }
        const nextReleaseId = commit(result);
        rotateActionKey(actionKey);
        await refreshHistory(nextReleaseId);
      } catch (value) {
        if (!scope.mountedRef.current) {
          return;
        }
        const err = toTransportError(value);
        if (isConflictError(err)) {
          setConflict(true);
          rotateActionKey(actionKey);
        }
        setActionError(err);
      } finally {
        scope.endMutation();
        if (scope.mountedRef.current) {
          setPending(false);
        }
      }
    },
    [clearCopied, refreshHistory, rotateActionKey, scope, setActionError, setConflict, setPending, setStatusNotice],
  );
}

function useReleaseController(
  props: PatientReleasePanelProps,
  api: PatientReleaseApi,
  rotateActionKey: (action: ActionKey) => void,
  clearCopied: () => void,
) {
  const [release, setRelease] = useState<PatientRelease | null>(props.initialRelease ?? null);
  const [history, setHistory] = useState<ReleaseEvent[]>(props.initialHistory ?? []);
  const [loading, setLoading] = useState<boolean>(props.releaseId !== undefined && props.initialRelease === undefined);
  const [loadError, setLoadError] = useState<TransportError | null>(null);
  const [statusNotice, setStatusNotice] = useState<StatusNotice>({ kind: 'none' });
  const [conflict, setConflict] = useState<boolean>(false);
  const [actionError, setActionError] = useState<TransportError | null>(null);
  const [pending, setPending] = useState<boolean>(false);
  const scope = useAbortScope();

  const finishLoad = useCallback(
    (c: AbortController, mode: 'initial' | 'refresh'): void => {
      const current = scope.controllerRef.current === c;
      scope.release(c);
      if (current && scope.mountedRef.current) {
        if (mode === 'initial') {
          setLoading(false);
        } else {
          setPending(false);
        }
      }
    },
    [scope],
  );

  const load = useCallback(
    (id: string, mode: 'initial' | 'refresh'): void => {
      if (scope.isMutating()) {
        return;
      }
      const controller = scope.swap();
      if (mode === 'initial') {
        setLoading(true);
        setLoadError(null);
      } else {
        setPending(true);
        setActionError(null);
      }
      void runLoadRequest({
        api,
        id,
        organizationId: props.organizationId,
        controller,
        isStale: scope.isStale,
        onSuccess: (nextRelease, nextHistory) => {
          setRelease(nextRelease);
          setHistory(nextHistory);
          setConflict(false);
          setStatusNotice({ kind: 'message', key: 'releaseLoaded' });
        },
        onError: (err) => {
          if (mode === 'initial') {
            setLoadError(err);
          } else {
            setActionError(err);
          }
        },
        onDone: (c) => finishLoad(c, mode),
      });
    },
    [api, props.organizationId, scope, finishLoad],
  );

  useEffect(() => {
    if (props.releaseId === undefined || props.initialRelease !== undefined) {
      return;
    }
    const controller = scope.swap();
    void runLoadRequest({
      api,
      id: props.releaseId,
      organizationId: props.organizationId,
      controller,
      isStale: scope.isStale,
      onSuccess: (nextRelease, nextHistory) => {
        setRelease(nextRelease);
        setHistory(nextHistory);
        setStatusNotice({ kind: 'message', key: 'releaseLoaded' });
      },
      onError: setLoadError,
      onDone: (c) => finishLoad(c, 'initial'),
    });
    return () => {
      controller.abort();
      scope.release(controller);
    };
  }, [props.releaseId, props.initialRelease, api, props.organizationId, scope, finishLoad]);

  const reloadCurrent = useCallback((): void => {
    const id = release?.id ?? props.releaseId;
    if (id !== undefined) {
      load(id, loadError !== null ? 'initial' : 'refresh');
      return;
    }
    setConflict(false);
    setActionError(null);
    setLoadError(null);
    setStatusNotice({ kind: 'none' });
  }, [release?.id, props.releaseId, load, loadError]);

  const runMutation = useMutationRunner({
    scope,
    api,
    organizationId: props.organizationId,
    rotateActionKey,
    clearCopied,
    setHistory,
    setPending,
    setActionError,
    setStatusNotice,
    setConflict,
  });

  return { release, setRelease, history, loading, loadError, statusNotice, setStatusNotice, conflict, setConflict, actionError, pending, reloadCurrent, runMutation };
}

type ReleaseController = ReturnType<typeof useReleaseController>;

function useReleaseActions(
  props: PatientReleasePanelProps,
  api: PatientReleaseApi,
  drafts: ReleaseDraftState,
  controller: ReleaseController,
) {
  const { locale } = useI18n();
  const now = props.now ?? (() => Date.now());
  const [authorizeError, setAuthorizeError] = useState('');
  const [liftError, setLiftError] = useState('');
  const [withdrawError, setWithdrawError] = useState('');
  const [correctError, setCorrectError] = useState('');

  function commitResult(group: ActionKey, next: PatientRelease, key: PatientReleaseMessageKey): string {
    controller.setRelease(next);
    controller.setConflict(false);
    drafts.resetGroup(group);
    controller.setStatusNotice({ kind: 'message', key });
    return next.id;
  }

  async function handleAuthorize(): Promise<void> {
    setAuthorizeError('');
    const { kind, effectiveFrom, holdReason, holdExpiresAt } = drafts.fields;
    const validation = validateAuthorizeDraft({ kind, effectiveFrom, holdReason, holdExpiresAt }, now());
    if (!validation.ok) {
      setAuthorizeError(releaseText(locale, validation.error));
      return;
    }
    const body: AuthorizeReleaseBody = {
      revisionId: props.revisionId,
      revisionVersion: props.revisionVersion,
      patientId: props.patientId,
      policyVersion: props.policyVersion,
      kind,
      effectiveFrom: kind === 'TIMED' ? effectiveFrom.trim() : null,
      holdReason: kind === 'HOLD' ? holdReason.trim() : null,
      holdExpiresAt: kind === 'HOLD' ? holdExpiresAt.trim() : null,
    };
    await controller.runMutation(
      'authorize',
      () => api.authorizeRelease(body, props.organizationId, drafts.actionKeys.authorize),
      (created) => commitResult('authorize', created, 'authorizedOk'),
    );
  }

  async function handleLift(current: PatientRelease): Promise<void> {
    setLiftError('');
    if (!hasReason(drafts.fields.liftNote)) {
      setLiftError(releaseText(locale, 'missingLiftNote'));
      return;
    }
    const body: LiftHoldBody = { note: drafts.fields.liftNote.trim() };
    await controller.runMutation(
      'lift',
      () => api.liftReleaseHold(current.id, current.version, body, { organizationId: props.organizationId, idempotencyKey: drafts.actionKeys.lift }),
      (updated) => commitResult('lift', updated, 'liftedOk'),
    );
  }

  async function handleWithdraw(current: PatientRelease): Promise<void> {
    setWithdrawError('');
    if (!hasReason(drafts.fields.withdrawReason)) {
      setWithdrawError(releaseText(locale, 'missingWithdrawReason'));
      return;
    }
    const body: WithdrawBody = { reason: drafts.fields.withdrawReason.trim() };
    await controller.runMutation(
      'withdraw',
      () => api.withdrawRelease(current.id, current.version, body, { organizationId: props.organizationId, idempotencyKey: drafts.actionKeys.withdraw }),
      (updated) => commitResult('withdraw', updated, 'withdrawnOk'),
    );
  }

  async function handleCorrect(current: PatientRelease): Promise<void> {
    setCorrectError('');
    const { correctedRevisionId, correctedRevisionVersion, correctionReason } = drafts.fields;
    const versionNumber = Number(correctedRevisionVersion);
    const validation = validateCorrectDraft(correctedRevisionId, versionNumber, correctionReason, current.revisionId);
    if (!validation.ok) {
      setCorrectError(releaseText(locale, validation.error));
      return;
    }
    const body: CorrectBody = {
      correctedRevisionId: correctedRevisionId.trim(),
      correctedRevisionVersion: versionNumber,
      reason: correctionReason.trim(),
    };
    await controller.runMutation(
      'correct',
      () => api.correctRelease(current.id, current.version, body, { organizationId: props.organizationId, idempotencyKey: drafts.actionKeys.correct }),
      (next) => commitResult('correct', next, 'correctedOk'),
    );
  }

  return { authorizeError, liftError, withdrawError, correctError, handleAuthorize, handleLift, handleWithdraw, handleCorrect };
}

function PatientReleasePanelInner(props: PatientReleasePanelProps) {
  const { locale } = useI18n();
  const { tokens } = useTheme();
  const api = props.releaseApi ?? defaultApi;
  const now = props.now ?? (() => Date.now());
  const generateIdempotencyKey = props.generateIdempotencyKey ?? defaultIdempotencyKey;
  const drafts = useReleaseDrafts(generateIdempotencyKey);
  const { setCopiedSnapshot } = drafts;
  const clearCopied = useCallback((): void => {
    setCopiedSnapshot(null);
  }, [setCopiedSnapshot]);
  const s = useReleaseController(props, api, drafts.rotateActionKey, clearCopied);
  const actions = useReleaseActions(props, api, drafts, s);

  const copyDraft = useCallback((): void => {
    setCopiedSnapshot(drafts.fields);
    const snapshot = formatDraftSnapshot(locale, drafts.fields);
    try {
      void navigator.clipboard.writeText(snapshot).catch(() => {
        /* shown on screen */
      });
    } catch {
      /* clipboard unavailable */
    }
  }, [drafts.fields, locale, setCopiedSnapshot]);

  const compareDraft = useCallback((): void => {
    s.setStatusNotice({ kind: 'compare', release: s.release, snapshot: drafts.fields });
  }, [s, drafts.fields]);

  if (s.loading) {
    return <LoadingState />;
  }
  if (s.loadError !== null) {
    if (s.loadError.kind === 'session-expired') {
      return <SessionExpiredState onSignIn={s.reloadCurrent} />;
    }
    if (s.loadError.kind === 'forbidden') {
      return <ForbiddenState />;
    }
    return <ErrorState correlationId={s.loadError.correlationId} onRetry={s.reloadCurrent} />;
  }

  const copiedText = drafts.copiedSnapshot === null ? '' : formatDraftSnapshot(locale, drafts.copiedSnapshot);
  const currentRelease = s.release;

  return (
    <section aria-label={releaseText(locale, 'title')} style={{ display: 'grid', gap: tokens.spacing.md, minInlineSize: 0 }}>
      <h3>{releaseText(locale, 'title')}</h3>
      <p data-testid="release-separate-decision">{releaseText(locale, 'separateDecision')}</p>
      <p role="status" data-testid="release-status">{resolveStatusText(locale, s.statusNotice)}</p>
      {s.conflict ? (
        <div style={{ display: 'grid', gap: tokens.spacing.sm }}>
          <ConflictState onCompare={compareDraft} onReload={s.reloadCurrent} onCopy={copyDraft} />
          {copiedText !== '' ? <pre data-testid="copied-draft" style={{ whiteSpace: 'pre-wrap' }}>{copiedText}</pre> : null}
        </div>
      ) : null}
      <ActionErrorView error={s.actionError} onRetry={s.reloadCurrent} />
      {currentRelease === null ? (
        <AuthorizeForm
          locale={locale}
          spacing={tokens.spacing.sm}
          pending={s.pending}
          fields={drafts.fields}
          onKindChange={drafts.setKind}
          onFieldChange={drafts.setField}
          error={actions.authorizeError}
          onSubmit={() => { void actions.handleAuthorize(); }}
        />
      ) : (
        <ActiveReleaseView
          locale={locale}
          tokens={tokens}
          release={currentRelease}
          history={s.history}
          now={now}
          pending={s.pending}
          fields={drafts.fields}
          onFieldChange={drafts.setField}
          errors={{ lift: actions.liftError, withdraw: actions.withdrawError, correct: actions.correctError }}
          onLift={() => { void actions.handleLift(currentRelease); }}
          onWithdraw={() => { void actions.handleWithdraw(currentRelease); }}
          onCorrect={() => { void actions.handleCorrect(currentRelease); }}
        />
      )}
    </section>
  );
}

/**
 * Render the patient release decision panel for one signed report revision.
 *
 * Keying the inner panel by tenant, patient, revision, and release identifier
 * clears prior state synchronously and aborts in-flight requests on scope switch.
 *
 * @param props - report context and optional injected dependencies
 * @returns the release panel
 */
export function PatientReleasePanel(props: PatientReleasePanelProps) {
  const scopeKey = `${props.organizationId}\0${props.patientId}\0${props.revisionId}\0${props.releaseId ?? ''}`;
  return <PatientReleasePanelInner key={scopeKey} {...props} />;
}
