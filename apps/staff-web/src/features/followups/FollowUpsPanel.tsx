import { useEffect, useRef, useState } from 'react';
import type { Dispatch, SetStateAction } from 'react';
import { Button } from '../../components/Button';
import { StateView } from '../../components/StateViews';
import type { StateViewActions } from '../../components/StateViews';
import { TransportError } from '../../api/transport';
import { useI18n } from '../../i18n/I18nProvider';
import { useTheme } from '../../theme/ThemeProvider';
import {
  completeFollowUpTask,
  confirmFollowUp,
  createFollowUpTask,
  listFollowUpTasks,
  overrideFollowUp,
  suggestFollowUp,
} from './api';
import type { CareTeamTask, FollowUpSuggestion } from './api';
import { followUpText } from './messages';

/** Props for the follow-up suggestion and care-team task panel (CLN-06, WEB-09). */
export interface FollowUpsPanelProps {
  /** Active organization scope. */
  organizationId: string;
  /** Starts sign-in when the session has expired. */
  onSignIn?: (() => void) | undefined;
}

interface SuggestionDraft { patientId: string; facilityCode: string; visitType: string; encounterAt: string; }
interface OverrideDraft { requestedDate: string; reason: string; }
interface TaskDraft { owner: string; dueDate: string; instruction: string; }

const emptySuggestionDraft: SuggestionDraft = { patientId: '', facilityCode: '', visitType: '', encounterAt: '' };
const emptyOverrideDraft: OverrideDraft = { requestedDate: '', reason: '' };
const emptyTaskDraft: TaskDraft = { owner: '', dueDate: '', instruction: '' };

/** No-op retry used when no failed command is pending. */
export const noopRetry = (): void => undefined;

function useUnsavedGuard(dirty: boolean): void {
  useEffect(() => {
    if (!dirty) {
      return undefined;
    }
    const warn = (event: BeforeUnloadEvent): void => {
      event.preventDefault();
      Reflect.set(event, 'returnValue', '');
    };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);
}

function toTransportError(caught: unknown): TransportError {
  if (caught instanceof TransportError) {
    return caught;
  }
  return new TransportError('server', { correlationId: undefined, code: undefined, retryAfterSeconds: undefined });
}

function isBlank(...values: string[]): boolean {
  return values.some((value) => value.trim() === '');
}

interface Controller {
  locale: string; tokens: ReturnType<typeof useTheme>['tokens'];
  suggestionDraft: SuggestionDraft; setSuggestionDraft: Dispatch<SetStateAction<SuggestionDraft>>;
  overrideDraft: OverrideDraft; setOverrideDraft: Dispatch<SetStateAction<OverrideDraft>>;
  taskDraft: TaskDraft; setTaskDraft: Dispatch<SetStateAction<TaskDraft>>;
  suggestion: FollowUpSuggestion | null; tasks: readonly CareTeamTask[]; tasksLoaded: boolean;
  commandError: TransportError | null; notice: string | null; copied: string | null; comparing: boolean;
  suggesting: boolean; overriding: boolean; confirming: boolean; loadingTasks: boolean; creatingTask: boolean;
  completingTaskId: string | null; taskOutcomes: Record<string, string>; setTaskOutcomes: Dispatch<SetStateAction<Record<string, string>>>;
  suggestionFieldError: string | null; overrideFieldError: string | null; taskFieldError: string | null;
  actions: StateViewActions;
  onSuggest: () => Promise<void>; onOverride: (s: FollowUpSuggestion) => Promise<void>; onConfirm: (s: FollowUpSuggestion) => Promise<void>;
  loadTasks: (id: string) => Promise<void>; onCreateTask: (id: string) => Promise<void>; onCompleteTask: (task: CareTeamTask) => Promise<void>;
}

function useFollowUpsController(organizationId: string, onSignIn?: () => void): Controller {
  const { locale } = useI18n();
  const { tokens } = useTheme();
  const [suggestionDraft, setSuggestionDraft] = useState<SuggestionDraft>(emptySuggestionDraft);
  const [overrideDraft, setOverrideDraft] = useState<OverrideDraft>(emptyOverrideDraft);
  const [taskDraft, setTaskDraft] = useState<TaskDraft>(emptyTaskDraft);
  const [suggestion, setSuggestion] = useState<FollowUpSuggestion | null>(null);
  const [tasks, setTasks] = useState<readonly CareTeamTask[]>([]);
  const [tasksLoaded, setTasksLoaded] = useState(false);
  const [commandError, setCommandError] = useState<TransportError | null>(null);
  const [retry, setRetry] = useState<() => void>(() => noopRetry);
  const [notice, setNotice] = useState<string | null>(null);
  const [copied, setCopied] = useState<string | null>(null);
  const [comparing, setComparing] = useState(false);
  const [suggesting, setSuggesting] = useState(false);
  const [overriding, setOverriding] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [loadingTasks, setLoadingTasks] = useState(false);
  const [creatingTask, setCreatingTask] = useState(false);
  const [completingTaskId, setCompletingTaskId] = useState<string | null>(null);
  const [taskOutcomes, setTaskOutcomes] = useState<Record<string, string>>({});
  const [suggestionFieldError, setSuggestionFieldError] = useState<string | null>(null);
  const [overrideFieldError, setOverrideFieldError] = useState<string | null>(null);
  const [taskFieldError, setTaskFieldError] = useState<string | null>(null);

  const latest = { suggestionDraft, overrideDraft, taskDraft, taskOutcomes, suggestion };
  const latestRef = useRef(latest);
  latestRef.current = latest;
  const conflictContextRef = useRef<'override' | 'confirm' | 'task'>('override');

  const dirty = [suggestionDraft.patientId, suggestionDraft.facilityCode, suggestionDraft.visitType, suggestionDraft.encounterAt, overrideDraft.requestedDate, overrideDraft.reason, taskDraft.owner, taskDraft.dueDate, taskDraft.instruction].some((v) => v.trim() !== '') || Object.values(taskOutcomes).some((v) => v.trim() !== '');
  useUnsavedGuard(dirty);

  function clearError(): void { setCommandError(null); setRetry(() => noopRetry); setComparing(false); }
  function fail(caught: unknown, retryAction: () => void): void { setCommandError(toTransportError(caught)); setRetry(() => retryAction); }

  async function loadTasks(suggestionId: string): Promise<void> {
    setLoadingTasks(true); clearError();
    try { const loaded = await listFollowUpTasks(suggestionId, organizationId); setTasks(loaded); setTasksLoaded(true); }
    catch (caught) { fail(caught, () => { void loadTasks(suggestionId); }); }
    finally { setLoadingTasks(false); }
  }

  async function onSuggest(): Promise<void> {
    const draft = latestRef.current.suggestionDraft;
    setSuggestionFieldError(null); setNotice(null);
    if (isBlank(draft.patientId, draft.facilityCode, draft.visitType, draft.encounterAt)) { setSuggestionFieldError(followUpText(locale, 'required')); return; }
    setSuggesting(true); clearError();
    try {
      const result = await suggestFollowUp({ patientId: draft.patientId.trim(), facilityCode: draft.facilityCode.trim(), visitType: draft.visitType.trim(), encounterAt: draft.encounterAt.trim() }, organizationId);
      setSuggestion(result); setSuggestionDraft(emptySuggestionDraft); setOverrideDraft(emptyOverrideDraft); setTasks([]); setTasksLoaded(false); setTaskOutcomes({}); setNotice(null); setCopied(null); setComparing(false);
      await loadTasks(result.id);
    } catch (caught) { fail(caught, () => { void onSuggest(); }); }
    finally { setSuggesting(false); }
  }

  async function onOverride(current: FollowUpSuggestion): Promise<void> {
    const draft = latestRef.current.overrideDraft;
    setOverrideFieldError(null); setNotice(null);
    if (isBlank(draft.requestedDate, draft.reason)) { setOverrideFieldError(followUpText(locale, 'overrideReasonRequired')); return; }
    setOverriding(true); clearError();
    try {
      const updated = await overrideFollowUp(current.id, { requestedDate: draft.requestedDate.trim(), reason: draft.reason.trim() }, organizationId);
      setSuggestion(updated); setOverrideDraft(emptyOverrideDraft); setNotice(followUpText(locale, 'overrideRecorded')); setCopied(null); setComparing(false);
    } catch (caught) { conflictContextRef.current = 'override'; fail(caught, () => { void onOverride(latestRef.current.suggestion ?? current); }); }
    finally { setOverriding(false); }
  }

  async function onConfirm(current: FollowUpSuggestion): Promise<void> {
    const target = latestRef.current.suggestion ?? current;
    setNotice(null); setConfirming(true); clearError();
    try {
      const confirmed = await confirmFollowUp(target.id, target.version, organizationId);
      setSuggestion(confirmed); setNotice(followUpText(locale, 'confirmRecorded')); setCopied(null); setComparing(false);
    } catch (caught) { conflictContextRef.current = 'confirm'; fail(caught, () => { void onConfirm(latestRef.current.suggestion ?? current); }); }
    finally { setConfirming(false); }
  }

  async function onCreateTask(suggestionId: string): Promise<void> {
    const draft = latestRef.current.taskDraft;
    setTaskFieldError(null); setNotice(null);
    if (isBlank(draft.owner, draft.dueDate, draft.instruction)) { setTaskFieldError(followUpText(locale, 'required')); return; }
    setCreatingTask(true); clearError();
    try {
      const created = await createFollowUpTask(suggestionId, { owner: draft.owner.trim(), dueDate: draft.dueDate.trim(), instruction: draft.instruction.trim() }, organizationId);
      setTasks((current) => [...current, created]); setTasksLoaded(true); setTaskDraft(emptyTaskDraft);
    } catch (caught) { conflictContextRef.current = 'task'; fail(caught, () => { void onCreateTask(suggestionId); }); }
    finally { setCreatingTask(false); }
  }

  async function onCompleteTask(task: CareTeamTask): Promise<void> {
    const outcome = (latestRef.current.taskOutcomes[task.id] ?? '').trim();
    if (outcome === '') { setTaskFieldError(followUpText(locale, 'required')); return; }
    setTaskFieldError(null); setNotice(null); setCompletingTaskId(task.id); clearError();
    try {
      const completed = await completeFollowUpTask(task.id, { outcome }, organizationId);
      setTasks((current) => current.map((item) => (item.id === completed.id ? completed : item)));
      setTaskOutcomes((current) => Object.fromEntries(Object.entries(current).filter(([id]) => id !== task.id)));
    } catch (caught) { conflictContextRef.current = 'task'; fail(caught, () => { void onCompleteTask(task); }); }
    finally { setCompletingTaskId(null); }
  }

  const actions: StateViewActions = {
    onRetry: retry,
    onReload: () => { clearError(); if (suggestion !== null) { void loadTasks(suggestion.id); } },
    onCopy: () => {
      const ctx = conflictContextRef.current;
      if (ctx === 'task') {
        setCopied(JSON.stringify({ taskDraft: latestRef.current.taskDraft, taskOutcomes: latestRef.current.taskOutcomes }));
      } else {
        setCopied(JSON.stringify({ requestedDate: latestRef.current.overrideDraft.requestedDate, reason: latestRef.current.overrideDraft.reason }));
      }
    },
    onCompare: () => {
      if (conflictContextRef.current !== 'task') {
        setComparing(true);
      }
    },
    onSignIn,
  };

  return { locale, tokens, suggestionDraft, setSuggestionDraft, overrideDraft, setOverrideDraft, taskDraft, setTaskDraft, suggestion, tasks, tasksLoaded, commandError, notice, copied, comparing, suggesting, overriding, confirming, loadingTasks, creatingTask, completingTaskId, taskOutcomes, setTaskOutcomes, suggestionFieldError, overrideFieldError, taskFieldError, actions, onSuggest, onOverride, onConfirm, loadTasks, onCreateTask, onCompleteTask };
}

function Field(props: { label: string; value: string; disabled?: boolean; onChange: (v: string) => void }) {
  const { tokens } = useTheme();
  return (
    <label style={{ display: 'grid', gap: tokens.spacing.sm }}>
      {props.label}
      <input aria-label={props.label} value={props.value} disabled={props.disabled === true} onChange={(e) => props.onChange(e.target.value)} />
    </label>
  );
}

function SuggestionFormSection(c: Controller) {
  const t = (k: Parameters<typeof followUpText>[1]) => followUpText(c.locale, k);
  return (
    <section aria-label={t('suggestionHeading')} style={{ display: 'grid', gap: c.tokens.spacing.sm }}>
      <h2 style={{ marginBlock: 0 }}>{t('suggestionHeading')}</h2>
      <Field label={t('patientId')} value={c.suggestionDraft.patientId} onChange={(v) => c.setSuggestionDraft((s) => ({ ...s, patientId: v }))} />
      <Field label={t('facilityCode')} value={c.suggestionDraft.facilityCode} onChange={(v) => c.setSuggestionDraft((s) => ({ ...s, facilityCode: v }))} />
      <Field label={t('visitType')} value={c.suggestionDraft.visitType} onChange={(v) => c.setSuggestionDraft((s) => ({ ...s, visitType: v }))} />
      <Field label={t('encounterAt')} value={c.suggestionDraft.encounterAt} onChange={(v) => c.setSuggestionDraft((s) => ({ ...s, encounterAt: v }))} />
      {c.suggestionFieldError !== null ? <p role="alert">{c.suggestionFieldError}</p> : null}
      <Button onClick={() => { void c.onSuggest(); }} disabled={c.suggesting}>{c.suggesting ? t('suggesting') : t('suggestAction')}</Button>
    </section>
  );
}

function SuggestionDetailsSection(c: Controller & { suggestion: FollowUpSuggestion }) {
  const t = (k: Parameters<typeof followUpText>[1]) => followUpText(c.locale, k);
  const s = c.suggestion;
  return (
    <section aria-label={t('confirmHeading')} style={{ display: 'grid', gap: c.tokens.spacing.sm }}>
      <h3 style={{ marginBlock: 0 }}>{t('confirmHeading')}</h3>
      <dl style={{ margin: 0, display: 'grid', gap: c.tokens.spacing.sm }}>
        <div><dt>{t('suggestedDate')}</dt><dd>{s.suggestedDate}</dd></div>
        <div><dt>{t('timeZone')}</dt><dd>{s.timeZone}</dd></div>
        <div><dt>{t('basis')}</dt><dd>{s.basis}</dd></div>
        <div><dt>{t('intervalDays')}</dt><dd>{s.intervalDays === null ? '—' : String(s.intervalDays)}</dd></div>
        <div><dt>{t('ruleExplanation')}</dt><dd>{s.ruleExplanation}</dd></div>
        <div><dt>{t('version')}</dt><dd>{String(s.version)}</dd></div>
        <div><dt>{t('confirmed')}</dt><dd>{s.confirmed ? t('confirmedValue') : t('notConfirmed')}</dd></div>
        <div><dt>{t('bookingId')}</dt><dd>{s.bookingId ?? '—'}</dd></div>
      </dl>
      {s.override !== null ? (
        <dl aria-label={t('overrideRecorded')} style={{ margin: 0, display: 'grid', gap: c.tokens.spacing.sm }}>
          <div><dt>{t('overrideActor')}</dt><dd>{s.override.actor}</dd></div>
          <div><dt>{t('overrideRecordedAt')}</dt><dd>{s.override.recordedAt}</dd></div>
          <div><dt>{t('overrideOriginalDate')}</dt><dd>{s.override.originalDate}</dd></div>
          <div><dt>{t('overrideReplacementDate')}</dt><dd>{s.override.replacementDate}</dd></div>
          <div><dt>{t('reason')}</dt><dd>{s.override.reason}</dd></div>
        </dl>
      ) : null}
      <Button onClick={() => { void c.onConfirm(s); }} disabled={c.confirming || c.overriding || s.confirmed}>{c.confirming ? t('confirming') : t('confirmAction')}</Button>
    </section>
  );
}

function OverrideSection(c: Controller & { suggestion: FollowUpSuggestion }) {
  const t = (k: Parameters<typeof followUpText>[1]) => followUpText(c.locale, k);
  return (
    <section aria-label={t('overrideHeading')} style={{ display: 'grid', gap: c.tokens.spacing.sm }}>
      <h3 style={{ marginBlock: 0 }}>{t('overrideHeading')}</h3>
      <Field label={t('requestedDate')} value={c.overrideDraft.requestedDate} disabled={c.suggestion.confirmed} onChange={(v) => c.setOverrideDraft((s) => ({ ...s, requestedDate: v }))} />
      <Field label={t('reason')} value={c.overrideDraft.reason} disabled={c.suggestion.confirmed} onChange={(v) => c.setOverrideDraft((s) => ({ ...s, reason: v }))} />
      {c.overrideFieldError !== null ? <p role="alert">{c.overrideFieldError}</p> : null}
      <Button onClick={() => { void c.onOverride(c.suggestion); }} disabled={c.overriding || c.confirming || c.suggestion.confirmed}>{c.overriding ? t('overriding') : t('overrideAction')}</Button>
    </section>
  );
}

function TaskItem(props: { task: CareTeamTask; locale: string; tokens: ReturnType<typeof useTheme>['tokens']; completingTaskId: string | null; outcome: string; onOutcome: (v: string) => void; onComplete: () => void }) {
  const t = (k: Parameters<typeof followUpText>[1]) => followUpText(props.locale, k);
  const isOpen = props.task.status === 'OPEN';
  const isCompleting = props.completingTaskId === props.task.id;
  return (
    <li data-task-id={props.task.id} style={{ border: `1px solid ${props.tokens.border}`, padding: props.tokens.spacing.sm, display: 'grid', gap: props.tokens.spacing.sm }}>
      <p style={{ marginBlock: 0 }}>{t('taskOwner')}: {props.task.owner}</p>
      <p style={{ marginBlock: 0 }}>{t('taskDueDate')}: {props.task.dueDate}</p>
      <p style={{ marginBlock: 0 }}>{t('taskInstruction')}: {props.task.instruction}</p>
      <p style={{ marginBlock: 0 }}>{t('taskStatus')}: {isOpen ? t('taskStatusOpen') : t('taskStatusCompleted')}</p>
      <p style={{ marginBlock: 0 }}>{t('taskOutcome')}: {props.task.outcome ?? '—'}</p>
      {isOpen ? (
        <div style={{ display: 'grid', gap: props.tokens.spacing.sm }}>
          <label style={{ display: 'grid', gap: props.tokens.spacing.sm }}>
            {t('completeOutcomeLabel')}
            <input aria-label={`${t('completeOutcomeLabel')} ${props.task.id}`} value={props.outcome} onChange={(e) => props.onOutcome(e.target.value)} />
          </label>
          <Button onClick={props.onComplete} disabled={isCompleting}>{isCompleting ? t('completingTask') : t('completeTaskAction')}</Button>
        </div>
      ) : null}
    </li>
  );
}

function TasksSection(c: Controller & { suggestion: FollowUpSuggestion }) {
  const t = (k: Parameters<typeof followUpText>[1]) => followUpText(c.locale, k);
  return (
    <section aria-label={t('tasksHeading')} style={{ display: 'grid', gap: c.tokens.spacing.sm }}>
      <h3 style={{ marginBlock: 0 }}>{t('tasksHeading')}</h3>
      <Button onClick={() => { void c.loadTasks(c.suggestion.id); }} disabled={c.loadingTasks}>{c.loadingTasks ? t('loadingTasks') : t('loadTasksAction')}</Button>
      {c.loadingTasks ? <p>{t('loadingTasks')}</p> : null}
      {!c.loadingTasks && c.tasksLoaded && c.tasks.length === 0 ? <p>{t('noTasks')}</p> : null}
      {!c.loadingTasks && c.tasksLoaded && c.tasks.length > 0 ? (
        <ul style={{ listStyle: 'none', padding: 0, margin: 0, display: 'grid', gap: c.tokens.spacing.sm }}>
          {c.tasks.map((task) => (
            <TaskItem key={task.id} task={task} locale={c.locale} tokens={c.tokens} completingTaskId={c.completingTaskId} outcome={c.taskOutcomes[task.id] ?? ''} onOutcome={(v) => c.setTaskOutcomes((cur) => ({ ...cur, [task.id]: v }))} onComplete={() => { void c.onCompleteTask(task); }} />
          ))}
        </ul>
      ) : null}
      {c.taskFieldError !== null ? <p role="alert">{c.taskFieldError}</p> : null}
      <div style={{ display: 'grid', gap: c.tokens.spacing.sm }}>
        <h4 style={{ marginBlock: 0 }}>{t('createTaskHeading')}</h4>
        <Field label={t('taskOwner')} value={c.taskDraft.owner} onChange={(v) => c.setTaskDraft((s) => ({ ...s, owner: v }))} />
        <Field label={t('taskDueDate')} value={c.taskDraft.dueDate} onChange={(v) => c.setTaskDraft((s) => ({ ...s, dueDate: v }))} />
        <Field label={t('taskInstruction')} value={c.taskDraft.instruction} onChange={(v) => c.setTaskDraft((s) => ({ ...s, instruction: v }))} />
        <Button onClick={() => { void c.onCreateTask(c.suggestion.id); }} disabled={c.creatingTask}>{c.creatingTask ? t('creatingTask') : t('createTaskAction')}</Button>
      </div>
    </section>
  );
}

/**
 * Follow-up suggestions and care-team tasks panel.
 *
 * Shows the suggested date with its rule, allows an explicit override with a
 * recorded reason, and confirms booking only on explicit action. Care-team
 * tasks show owner, due date and outcome and can be completed. Typed work is
 * preserved when a command fails.
 */
export function FollowUpsPanel({ organizationId, onSignIn }: FollowUpsPanelProps) {
  const c = useFollowUpsController(organizationId, onSignIn);
  const t = (k: Parameters<typeof followUpText>[1]) => followUpText(c.locale, k);
  return (
    <div data-follow-ups-panel style={{ display: 'grid', gap: c.tokens.spacing.lg }}>
      <SuggestionFormSection {...c} />
      {c.notice !== null ? <p role="status">{c.notice}</p> : null}
      {c.commandError !== null ? (
        <div>
          {StateView.forTransportError(c.commandError, c.actions)}
          {c.comparing ? <p data-testid="conflict-comparison">{t('requestedDate')}: {c.overrideDraft.requestedDate} | {t('reason')}: {c.overrideDraft.reason}</p> : null}
          {c.copied !== null ? <p data-testid="copied-draft">{c.copied}</p> : null}
        </div>
      ) : null}
      {c.suggestion === null ? <p>{t('noSuggestion')}</p> : <SuggestionDetailsSection {...c} suggestion={c.suggestion} />}
      {c.suggestion !== null ? <OverrideSection {...c} suggestion={c.suggestion} /> : null}
      {c.suggestion !== null ? <TasksSection {...c} suggestion={c.suggestion} /> : null}
    </div>
  );
}
