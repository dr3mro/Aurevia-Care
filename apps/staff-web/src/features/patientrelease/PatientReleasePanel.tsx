/**
 * Patient release decision panel for a signed report revision (XCH-06, PAT-02, WEB-09).
 *
 * Renders authorize/hold/lift/correct/withdraw controls and decision history.
 * Release is a separate decision from signing and from acknowledging a result.
 * The panel keeps typed work on conflict and exposes WEB-09 recovery states.
 */
import { useCallback, useEffect, useMemo, useState } from 'react';
import { MixedScriptText } from '../../components/MixedScriptText';
import { ConflictState, ErrorState, ForbiddenState, LoadingState, SessionExpiredState } from '../../components/StateViews';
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
  canCorrect, canLiftHold, canWithdraw, hasReason, validateAuthorizeDraft, validateCorrectDraft, visibleNow,
  type PatientRelease, type ReleaseEvent, type ReleaseKind,
} from './domain';
import { kindKey, releaseText, stateKey, formatReleaseTime } from './releaseMessages';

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
  authorizeRelease: authorizeReleaseApi, liftReleaseHold: liftReleaseHoldApi, withdrawRelease: withdrawReleaseApi,
  correctRelease: correctReleaseApi, getRelease: getReleaseApi, getReleaseHistory: getReleaseHistoryApi,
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

function toTransportError(value: unknown): TransportError {
  if (value instanceof TransportError) { return value; }
  return new TransportError('server', { correlationId: undefined, code: undefined, retryAfterSeconds: undefined });
}
function defaultIdempotencyKey(): string { return crypto.randomUUID(); }
function draftSnapshot(fields: Record<string, string>): string {
  return Object.entries(fields).filter(([, v]) => v.trim() !== '').map(([k, v]) => `${k}: ${v}`).join('\n');
}

/** Render the mapped action error state (WEB-09). */
function ActionErrorView({ error, onRetry }: { error: TransportError | null; onRetry: () => void }) {
  if (error === null || error.kind === 'conflict') { return null; }
  if (error.kind === 'session-expired') { return <SessionExpiredState onSignIn={onRetry} />; }
  if (error.kind === 'forbidden') { return <ForbiddenState />; }
  return <ErrorState correlationId={error.correlationId} onRetry={onRetry} />;
}

interface AuthorizeFormProps {
  locale: Locale; spacing: string; pending: boolean; kind: ReleaseKind; onKindChange: (kind: ReleaseKind) => void;
  effectiveFrom: string; onEffectiveFromChange: (v: string) => void; holdReason: string; onHoldReasonChange: (v: string) => void;
  holdExpiresAt: string; onHoldExpiresAtChange: (v: string) => void; error: string; onSubmit: () => void;
}
function AuthorizeForm(props: AuthorizeFormProps) {
  const { locale } = props;
  return (
    <div style={{ display: 'grid', gap: props.spacing }}>
      <p>{releaseText(locale, 'noRelease')}</p>
      <form aria-label={releaseText(locale, 'title')} style={{ display: 'grid', gap: props.spacing }} onSubmit={(e) => { e.preventDefault(); props.onSubmit(); }}>
        <label htmlFor="release-kind">{releaseText(locale, 'kindLabel')}</label>
        <select id="release-kind" value={props.kind} disabled={props.pending} onChange={(e) => {
          const v = e.target.value; if (v === 'IMMEDIATE' || v === 'TIMED' || v === 'HOLD') { props.onKindChange(v); }
        }}>
          <option value="IMMEDIATE">{releaseText(locale, 'kindImmediate')}</option>
          <option value="TIMED">{releaseText(locale, 'kindTimed')}</option>
          <option value="HOLD">{releaseText(locale, 'kindHold')}</option>
        </select>
        {props.kind === 'TIMED' ? (<>
          <label htmlFor="release-effective-from">{releaseText(locale, 'effectiveFromLabel')}</label>
          <input id="release-effective-from" value={props.effectiveFrom} disabled={props.pending} onChange={(e) => props.onEffectiveFromChange(e.target.value)} />
        </>) : null}
        {props.kind === 'HOLD' ? (<>
          <label htmlFor="release-hold-reason">{releaseText(locale, 'holdReasonLabel')}</label>
          <textarea id="release-hold-reason" value={props.holdReason} disabled={props.pending} onChange={(e) => props.onHoldReasonChange(e.target.value)} />
          <label htmlFor="release-hold-expires">{releaseText(locale, 'holdExpiresAtLabel')}</label>
          <input id="release-hold-expires" value={props.holdExpiresAt} disabled={props.pending} onChange={(e) => props.onHoldExpiresAtChange(e.target.value)} />
        </>) : null}
        {props.error !== '' ? <p role="alert" data-testid="authorize-error">{props.error}</p> : null}
        <button type="submit" disabled={props.pending}>{props.pending ? releaseText(locale, 'submitting') : releaseText(locale, 'authorizeButton')}</button>
      </form>
    </div>
  );
}

/** Render the append-only release decision history (XCH-06). */
function HistoryList({ history, locale, border, spacing }: { history: ReleaseEvent[]; locale: Locale; border: string; spacing: string }) {
  return (
    <div style={{ display: 'grid', gap: spacing }}>
      <h4>{releaseText(locale, 'historyTitle')}</h4>
      {history.length === 0 ? <p data-testid="no-history">{releaseText(locale, 'noHistory')}</p> : (
        <ul data-testid="release-history" style={{ listStyle: 'none', margin: 0, padding: 0, display: 'grid', gap: spacing }}>
          {history.map((event) => (
            <li key={event.id} data-testid={`history-${event.id}`} style={{ borderBlockEnd: `1px solid ${border}`, paddingBlock: spacing }}>
              <p><strong>{event.action}</strong> {event.fromState ?? '—'} → {event.toState}</p>
              {event.reason !== null ? <p>{releaseText(locale, 'historyReason')}: <MixedScriptText text={event.reason} lang="en" /></p> : null}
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
  locale: Locale; tokens: { border: string; spacing: { sm: string; md: string } }; release: PatientRelease; history: ReleaseEvent[]; now: () => number; pending: boolean;
  liftNote: string; onLiftNoteChange: (v: string) => void; liftError: string; onLift: () => void;
  withdrawReason: string; onWithdrawReasonChange: (v: string) => void; withdrawError: string; onWithdraw: () => void;
  correctedRevisionId: string; onCorrectedRevisionIdChange: (v: string) => void; correctedRevisionVersion: string; onCorrectedRevisionVersionChange: (v: string) => void;
  correctionReason: string; onCorrectionReasonChange: (v: string) => void; correctError: string; onCorrect: () => void;
}
function ActiveReleaseView(props: ActiveReleaseViewProps) {
  const { locale, release } = props;
  const releaseVisible = visibleNow(release, props.now());
  return (
    <div style={{ display: 'grid', gap: props.tokens.spacing.md }}>
      <div data-testid="current-release" style={{ display: 'grid', gap: props.tokens.spacing.sm }}>
        <h4>{releaseText(locale, 'currentRelease')}</h4>
        <p>{releaseText(locale, 'stateLabel')}: {releaseText(locale, stateKey(release.state))}</p>
        <p>{releaseText(locale, 'kindValueLabel')}: {releaseText(locale, kindKey(release.kind))}</p>
        <p data-testid="release-visibility">{releaseText(locale, 'visibilityLabel')}: {releaseVisible ? releaseText(locale, 'visibleNow') : releaseText(locale, 'notVisible')}</p>
        <p><code dir="ltr">{release.id}</code> v{release.version}</p>
      </div>
      {canLiftHold(release.state) ? (
        <form aria-label={releaseText(locale, 'liftSection')} style={{ display: 'grid', gap: props.tokens.spacing.sm }} onSubmit={(e) => { e.preventDefault(); props.onLift(); }}>
          <h4>{releaseText(locale, 'liftSection')}</h4>
          <label htmlFor="release-lift-note">{releaseText(locale, 'liftNoteLabel')}</label>
          <textarea id="release-lift-note" value={props.liftNote} disabled={props.pending} onChange={(e) => props.onLiftNoteChange(e.target.value)} />
          {props.liftError !== '' ? <p role="alert" data-testid="lift-error">{props.liftError}</p> : null}
          <button type="submit" disabled={props.pending}>{props.pending ? releaseText(locale, 'submitting') : releaseText(locale, 'liftButton')}</button>
        </form>
      ) : null}
      {canWithdraw(release.state) ? (
        <form aria-label={releaseText(locale, 'withdrawSection')} style={{ display: 'grid', gap: props.tokens.spacing.sm }} onSubmit={(e) => { e.preventDefault(); props.onWithdraw(); }}>
          <h4>{releaseText(locale, 'withdrawSection')}</h4>
          <label htmlFor="release-withdraw-reason">{releaseText(locale, 'withdrawReasonLabel')}</label>
          <textarea id="release-withdraw-reason" value={props.withdrawReason} disabled={props.pending} onChange={(e) => props.onWithdrawReasonChange(e.target.value)} />
          {props.withdrawError !== '' ? <p role="alert" data-testid="withdraw-error">{props.withdrawError}</p> : null}
          <button type="submit" disabled={props.pending}>{props.pending ? releaseText(locale, 'submitting') : releaseText(locale, 'withdrawButton')}</button>
        </form>
      ) : null}
      {canCorrect(release.state) ? (
        <form aria-label={releaseText(locale, 'correctSection')} style={{ display: 'grid', gap: props.tokens.spacing.sm }} onSubmit={(e) => { e.preventDefault(); props.onCorrect(); }}>
          <h4>{releaseText(locale, 'correctSection')}</h4>
          <label htmlFor="release-corrected-revision-id">{releaseText(locale, 'correctedRevisionIdLabel')}</label>
          <input id="release-corrected-revision-id" value={props.correctedRevisionId} disabled={props.pending} onChange={(e) => props.onCorrectedRevisionIdChange(e.target.value)} />
          <label htmlFor="release-corrected-revision-version">{releaseText(locale, 'correctedRevisionVersionLabel')}</label>
          <input id="release-corrected-revision-version" value={props.correctedRevisionVersion} disabled={props.pending} onChange={(e) => props.onCorrectedRevisionVersionChange(e.target.value)} />
          <label htmlFor="release-correction-reason">{releaseText(locale, 'correctionReasonLabel')}</label>
          <textarea id="release-correction-reason" value={props.correctionReason} disabled={props.pending} onChange={(e) => props.onCorrectionReasonChange(e.target.value)} />
          {props.correctError !== '' ? <p role="alert" data-testid="correct-error">{props.correctError}</p> : null}
          <button type="submit" disabled={props.pending}>{props.pending ? releaseText(locale, 'submitting') : releaseText(locale, 'correctButton')}</button>
        </form>
      ) : null}
      <HistoryList history={props.history} locale={locale} border={props.tokens.border} spacing={props.tokens.spacing.sm} />
    </div>
  );
}

function useReleaseLoader(props: PatientReleasePanelProps, api: PatientReleaseApi, locale: Locale) {
  const [release, setRelease] = useState<PatientRelease | null>(props.initialRelease ?? null);
  const [history, setHistory] = useState<ReleaseEvent[]>(props.initialHistory ?? []);
  const [loading, setLoading] = useState<boolean>(props.releaseId !== undefined && props.initialRelease === undefined);
  const [loadError, setLoadError] = useState<TransportError | null>(null);
  const [status, setStatus] = useState<string>('');
  const [conflict, setConflict] = useState<boolean>(false);
  const [actionError, setActionError] = useState<TransportError | null>(null);
  const [pending, setPending] = useState<boolean>(false);

  const load = useCallback(async (id: string, mode: 'initial' | 'refresh'): Promise<void> => {
    if (mode === 'initial') { setLoading(true); setLoadError(null); } else { setPending(true); setActionError(null); }
    try {
      const [nextRelease, nextHistory] = await Promise.all([api.getRelease(id, props.organizationId), api.getReleaseHistory(id, props.organizationId)]);
      setRelease(nextRelease); setHistory(nextHistory); setConflict(false); setStatus(releaseText(locale, 'releaseLoaded'));
    } catch (value) {
      const err = toTransportError(value);
      if (mode === 'initial') { setLoadError(err); } else { setActionError(err); }
    } finally {
      if (mode === 'initial') { setLoading(false); } else { setPending(false); }
    }
  }, [api, props.organizationId, locale]);

  useEffect(() => {
    const releaseId = props.releaseId;
    if (releaseId === undefined || props.initialRelease !== undefined) { return; }
    let cancelled = false;
    const run = async (): Promise<void> => {
      try {
        const [nextRelease, nextHistory] = await Promise.all([api.getRelease(releaseId, props.organizationId), api.getReleaseHistory(releaseId, props.organizationId)]);
        if (!cancelled) { setRelease(nextRelease); setHistory(nextHistory); setStatus(releaseText(locale, 'releaseLoaded')); }
      } catch (value) { if (!cancelled) { setLoadError(toTransportError(value)); } }
      finally { if (!cancelled) { setLoading(false); } }
    };
    void run();
    return () => { cancelled = true; };
  }, [props.releaseId, props.initialRelease, api, props.organizationId, locale]);

  const reloadCurrent = useCallback((): void => {
    const id = release?.id ?? props.releaseId;
    if (id !== undefined) { void load(id, loadError !== null ? 'initial' : 'refresh'); }
    else { setConflict(false); setActionError(null); setLoadError(null); setStatus(''); }
  }, [release?.id, props.releaseId, load, loadError]);

  return { release, setRelease, history, setHistory, loading, loadError, status, setStatus, conflict, setConflict, actionError, setActionError, pending, setPending, reloadCurrent };
}

/**
 * Render the patient release decision panel for one signed report revision.
 *
 * @param props - report context and optional injected dependencies
 * @returns the release panel
 */
export function PatientReleasePanel(props: PatientReleasePanelProps) {
  const { locale } = useI18n();
  const { tokens } = useTheme();
  const api = props.releaseApi ?? defaultApi;
  const now = props.now ?? (() => Date.now());
  const generateIdempotencyKey = props.generateIdempotencyKey ?? defaultIdempotencyKey;
  const s = useReleaseLoader(props, api, locale);

  const [kind, setKind] = useState<ReleaseKind>('IMMEDIATE');
  const [effectiveFrom, setEffectiveFrom] = useState(''); const [holdReason, setHoldReason] = useState(''); const [holdExpiresAt, setHoldExpiresAt] = useState('');
  const [authorizeError, setAuthorizeError] = useState<string>('');
  const [liftNote, setLiftNote] = useState(''); const [liftError, setLiftError] = useState<string>('');
  const [withdrawReason, setWithdrawReason] = useState(''); const [withdrawError, setWithdrawError] = useState<string>('');
  const [correctedRevisionId, setCorrectedRevisionId] = useState(''); const [correctedRevisionVersion, setCorrectedRevisionVersion] = useState('');
  const [correctionReason, setCorrectionReason] = useState(''); const [correctError, setCorrectError] = useState<string>('');
  const [copied, setCopied] = useState<string>('');
  // Reuse one idempotency key per logical submission so an ambiguous retry does not create a duplicate.
  const [submissionIdempotencyKey, setSubmissionIdempotencyKey] = useState<string>(() => generateIdempotencyKey());
  const resetSubmissionIdempotencyKey = useCallback((): void => {
    setSubmissionIdempotencyKey(generateIdempotencyKey());
  }, [generateIdempotencyKey]);
  // Clearing irrelevant fields prevents a stale hidden value from leaking into the submitted kind.
  const handleKindChange = useCallback((next: ReleaseKind): void => {
    setKind(next);
    if (next !== 'TIMED') { setEffectiveFrom(''); }
    if (next !== 'HOLD') { setHoldReason(''); setHoldExpiresAt(''); }
    setSubmissionIdempotencyKey(generateIdempotencyKey());
  }, [generateIdempotencyKey]);

  const dirty = useMemo(() => hasReason(effectiveFrom) || hasReason(holdReason) || hasReason(holdExpiresAt) || hasReason(liftNote) || hasReason(withdrawReason) || hasReason(correctedRevisionId) || hasReason(correctedRevisionVersion) || hasReason(correctionReason) || kind !== 'IMMEDIATE',
    [effectiveFrom, holdReason, holdExpiresAt, liftNote, withdrawReason, correctedRevisionId, correctedRevisionVersion, correctionReason, kind]);
  // A changed draft is a different logical submission; rotate the key so it cannot replay the old body.
  useEffect(() => {
    if (!dirty) { return; }
    const handler = (event: BeforeUnloadEvent): void => { event.preventDefault(); };
    window.addEventListener('beforeunload', handler);
    return () => { window.removeEventListener('beforeunload', handler); };
  }, [dirty]);

  const copyDraft = useCallback((): void => {
    const snapshot = draftSnapshot({ kind, effectiveFrom, holdReason, holdExpiresAt, liftNote, withdrawReason, correctedRevisionId, correctedRevisionVersion, correctionReason });
    setCopied(snapshot);
    try { void navigator.clipboard.writeText(snapshot).catch(() => { /* shown on screen */ }); } catch { /* clipboard unavailable */ }
  }, [kind, effectiveFrom, holdReason, holdExpiresAt, liftNote, withdrawReason, correctedRevisionId, correctedRevisionVersion, correctionReason]);

  const compareDraft = useCallback((): void => {
    const server = s.release ? `state=${s.release.state}, kind=${s.release.kind}, version=${s.release.version}, effectiveFrom=${s.release.effectiveFrom}` : 'no release loaded';
    const local = draftSnapshot({ kind, effectiveFrom, holdReason, holdExpiresAt, liftNote, withdrawReason, correctedRevisionId, correctedRevisionVersion, correctionReason });
    s.setStatus(`Server: ${server}\nLocal: ${local}`);
  }, [s, kind, effectiveFrom, holdReason, holdExpiresAt, liftNote, withdrawReason, correctedRevisionId, correctedRevisionVersion, correctionReason]);

  async function refreshHistory(id: string): Promise<void> {
    try { s.setHistory(await api.getReleaseHistory(id, props.organizationId)); }
    catch (value) { s.setActionError(toTransportError(value)); }
  }
  async function runAction(action: () => Promise<void>): Promise<void> {
    s.setPending(true); s.setActionError(null); s.setStatus(''); setCopied('');
    try { await action(); resetSubmissionIdempotencyKey(); }
    catch (value) { const err = toTransportError(value); if (err.kind === 'conflict') { s.setConflict(true); resetSubmissionIdempotencyKey(); } s.setActionError(err); }
    finally { s.setPending(false); }
  }
  async function handleAuthorize(): Promise<void> {
    setAuthorizeError('');
    const validation = validateAuthorizeDraft(kind, effectiveFrom, holdReason, holdExpiresAt);
    if (!validation.ok) { setAuthorizeError(releaseText(locale, validation.error)); return; }
    await runAction(async () => {
      // Only send fields relevant to the selected kind so a hidden stale value cannot leak.
      const body: AuthorizeReleaseBody = {
        revisionId: props.revisionId, revisionVersion: props.revisionVersion, patientId: props.patientId, policyVersion: props.policyVersion, kind,
        effectiveFrom: kind === 'TIMED' && hasReason(effectiveFrom) ? effectiveFrom : null,
        holdReason: kind === 'HOLD' && hasReason(holdReason) ? holdReason : null,
        holdExpiresAt: kind === 'HOLD' && hasReason(holdExpiresAt) ? holdExpiresAt : null,
      };
      const created = await api.authorizeRelease(body, props.organizationId, submissionIdempotencyKey);
      s.setRelease(created); s.setConflict(false); s.setStatus(releaseText(locale, 'authorizedOk')); setKind('IMMEDIATE'); setEffectiveFrom(''); setHoldReason(''); setHoldExpiresAt('');
      await refreshHistory(created.id);
    });
  }
  async function handleLift(current: PatientRelease): Promise<void> {
    setLiftError(''); if (!hasReason(liftNote)) { setLiftError(releaseText(locale, 'missingLiftNote')); return; }
    await runAction(async () => {
      const body: LiftHoldBody = { note: liftNote };
      const updated = await api.liftReleaseHold(current.id, current.version, body, { organizationId: props.organizationId, idempotencyKey: submissionIdempotencyKey });
      s.setRelease(updated); s.setConflict(false); setLiftNote(''); s.setStatus(releaseText(locale, 'liftedOk')); await refreshHistory(updated.id);
    });
  }
  async function handleWithdraw(current: PatientRelease): Promise<void> {
    setWithdrawError(''); if (!hasReason(withdrawReason)) { setWithdrawError(releaseText(locale, 'missingWithdrawReason')); return; }
    await runAction(async () => {
      const body: WithdrawBody = { reason: withdrawReason };
      const updated = await api.withdrawRelease(current.id, current.version, body, { organizationId: props.organizationId, idempotencyKey: submissionIdempotencyKey });
      s.setRelease(updated); s.setConflict(false); setWithdrawReason(''); s.setStatus(releaseText(locale, 'withdrawnOk')); await refreshHistory(updated.id);
    });
  }
  async function handleCorrect(current: PatientRelease): Promise<void> {
    setCorrectError('');
    const versionNumber = Number(correctedRevisionVersion);
    const validation = validateCorrectDraft(correctedRevisionId, versionNumber, correctionReason);
    if (!validation.ok) { setCorrectError(releaseText(locale, validation.error)); return; }
    await runAction(async () => {
      const body: CorrectBody = { correctedRevisionId, correctedRevisionVersion: versionNumber, reason: correctionReason };
      const next = await api.correctRelease(current.id, current.version, body, { organizationId: props.organizationId, idempotencyKey: submissionIdempotencyKey });
      s.setRelease(next); s.setConflict(false); setCorrectedRevisionId(''); setCorrectedRevisionVersion(''); setCorrectionReason(''); s.setStatus(releaseText(locale, 'correctedOk')); await refreshHistory(next.id);
    });
  }

  if (s.loading) { return <LoadingState />; }
  if (s.loadError !== null) {
    if (s.loadError.kind === 'session-expired') { return <SessionExpiredState onSignIn={s.reloadCurrent} />; }
    if (s.loadError.kind === 'forbidden') { return <ForbiddenState />; }
    return <ErrorState correlationId={s.loadError.correlationId} onRetry={s.reloadCurrent} />;
  }

  return (
    <section aria-label={releaseText(locale, 'title')} style={{ display: 'grid', gap: tokens.spacing.md, minInlineSize: 0 }}>
      <h3>{releaseText(locale, 'title')}</h3>
      <p data-testid="release-separate-decision">{releaseText(locale, 'separateDecision')}</p>
      <p role="status" data-testid="release-status">{s.status}</p>
      {s.conflict ? (
        <div style={{ display: 'grid', gap: tokens.spacing.sm }}>
          <ConflictState onCompare={compareDraft} onReload={s.reloadCurrent} onCopy={copyDraft} />
          {copied !== '' ? <pre data-testid="copied-draft" style={{ whiteSpace: 'pre-wrap' }}>{copied}</pre> : null}
        </div>
      ) : null}
      <ActionErrorView error={s.actionError} onRetry={s.reloadCurrent} />
      {s.release === null ? (
        <AuthorizeForm locale={locale} spacing={tokens.spacing.sm} pending={s.pending} kind={kind} onKindChange={handleKindChange}
          effectiveFrom={effectiveFrom} onEffectiveFromChange={(v) => { setEffectiveFrom(v); resetSubmissionIdempotencyKey(); }} holdReason={holdReason} onHoldReasonChange={(v) => { setHoldReason(v); resetSubmissionIdempotencyKey(); }}
          holdExpiresAt={holdExpiresAt} onHoldExpiresAtChange={(v) => { setHoldExpiresAt(v); resetSubmissionIdempotencyKey(); }} error={authorizeError} onSubmit={() => { void handleAuthorize(); }} />
      ) : (() => {
        const current = s.release;
        return (
          <ActiveReleaseView locale={locale} tokens={tokens} release={current} history={s.history} now={now} pending={s.pending}
            liftNote={liftNote} onLiftNoteChange={(v) => { setLiftNote(v); resetSubmissionIdempotencyKey(); }} liftError={liftError} onLift={() => { void handleLift(current); }}
            withdrawReason={withdrawReason} onWithdrawReasonChange={(v) => { setWithdrawReason(v); resetSubmissionIdempotencyKey(); }} withdrawError={withdrawError} onWithdraw={() => { void handleWithdraw(current); }}
            correctedRevisionId={correctedRevisionId} onCorrectedRevisionIdChange={(v) => { setCorrectedRevisionId(v); resetSubmissionIdempotencyKey(); }} correctedRevisionVersion={correctedRevisionVersion} onCorrectedRevisionVersionChange={(v) => { setCorrectedRevisionVersion(v); resetSubmissionIdempotencyKey(); }}
            correctionReason={correctionReason} onCorrectionReasonChange={(v) => { setCorrectionReason(v); resetSubmissionIdempotencyKey(); }} correctError={correctError} onCorrect={() => { void handleCorrect(current); }} />
        );
      })()}
    </section>
  );
}
