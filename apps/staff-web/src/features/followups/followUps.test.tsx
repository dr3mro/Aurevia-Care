import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { Suspense, type ReactElement } from 'react';
import { I18nProvider } from '../../i18n/I18nProvider';
import { ThemeProvider } from '../../theme/ThemeProvider';
import { TransportError, send } from '../../api/transport';
import type * as TransportModule from '../../api/transport';
import type { RequestDescriptor } from '../../api/client';
import { FollowUpsPanel, noopRetry } from './FollowUpsPanel';
import { FollowUpsPage } from './FollowUpsPage';
import { followUpKeys, followUpText } from './messages';
import {
  completeFollowUpTask,
  confirmFollowUp,
  createFollowUpTask,
  listFollowUpTasks,
  overrideFollowUp,
  suggestFollowUp,
} from './api';
import type { CareTeamTask, FollowUpSuggestion } from './api';
import { must } from '../../../tests/must';
import * as index from './index';
import { routes } from './routes';

vi.mock('../../api/transport', async (importOriginal) => {
  const actual = await importOriginal<typeof TransportModule>();
  return { ...actual, send: vi.fn() };
});

let currentOrg = 'org-a';
vi.mock('../../api/activeOrganization', () => ({
  useActiveOrganization: () => currentOrg,
}));

vi.mock('../../components/SessionContext', () => ({
  useSession: () => ({ onSignIn: () => undefined, onSessionExpired: () => undefined }),
}));


const sendMock = vi.mocked(send);

function descriptorAt(call: number): RequestDescriptor {
  return must(sendMock.mock.calls[call])[0];
}

function suggestion(overrides: Partial<FollowUpSuggestion> = {}): FollowUpSuggestion {
  return {
    id: 'sug-1',
    organizationId: 'org-a',
    patientId: 'patient-1',
    facilityCode: 'FAC-1',
    visitType: 'FOLLOW_UP',
    encounterAt: '2026-12-28T10:00:00Z',
    timeZone: 'Asia/Riyadh',
    suggestedDate: '2027-01-11',
    intervalDays: 14,
    basis: 'CONFIGURED_INTERVAL',
    ruleExplanation: 'Configured interval of 14 days from 2026-12-28 in Asia/Riyadh.',
    override: null,
    confirmed: false,
    bookingId: null,
    version: 1,
    ...overrides,
  };
}

function task(overrides: Partial<CareTeamTask> = {}): CareTeamTask {
  return {
    id: 'task-1',
    organizationId: 'org-a',
    followUpId: 'sug-1',
    owner: 'nurse-1',
    dueDate: '2027-01-10',
    instruction: 'Call patient to confirm arrival',
    status: 'OPEN',
    outcome: null,
    createdBy: 'clinician-1',
    createdAt: '2026-12-28T10:05:00Z',
    ...overrides,
  };
}

function renderWithProviders(ui: ReactElement) {
  return render(
    <ThemeProvider>
      <I18nProvider initialLocale="en">{ui}</I18nProvider>
    </ThemeProvider>,
  );
}

beforeEach(() => {
  currentOrg = 'org-a';
  sendMock.mockReset();
  vi.restoreAllMocks();
});

describe('followups index/routes exports', () => {
  it('exports a noop retry helper', () => {
    noopRetry();
    expect(typeof noopRetry).toBe('function');
  });

  it('exports the public surface and route', () => {
    expect(index.FollowUpsPanel).toBeDefined();
    expect(index.FollowUpsPage).toBeDefined();
    expect(index.suggestFollowUp).toBeDefined();
    expect(index.overrideFollowUp).toBeDefined();
    expect(index.confirmFollowUp).toBeDefined();
    expect(index.listFollowUpTasks).toBeDefined();
    expect(index.createFollowUpTask).toBeDefined();
    expect(index.completeFollowUpTask).toBeDefined();
    expect(index.followUpText).toBeDefined();
    expect(index.followUpKeys.length).toBeGreaterThan(0);
    expect(index.routes).toBe(routes);
    expect(routes).toHaveLength(1);
    expect(routes[0]?.pattern).toBe('/follow-ups');
  });
});

describe('follow-up messages', () => {
  it('has unique keys and resolves every key in en and ar', () => {
    expect(Object.keys(followUpKeys)).toHaveLength(new Set(followUpKeys).size);
    for (const key of followUpKeys) {
      expect(followUpText('en', key).length).toBeGreaterThan(0);
      expect(followUpText('ar', key).length).toBeGreaterThan(0);
    }
  });
});

describe('follow-up API', () => {
  it('suggests a follow-up with tenant, idempotency and body', async () => {
    const created = suggestion();
    sendMock.mockResolvedValueOnce(created);
    const result = await suggestFollowUp(
      { patientId: 'patient-1', facilityCode: 'FAC-1', visitType: 'FOLLOW_UP', encounterAt: '2026-12-28T10:00:00Z' },
      'org-a',
    );
    expect(result).toEqual(created);
    const request = descriptorAt(0);
    expect(request.method).toBe('POST');
    expect(request.url).toBe('/api/v1/follow-ups/suggest');
    expect(request.headers['X-Active-Organization']).toBe('org-a');
    expect(request.headers['Idempotency-Key']).toBeTruthy();
    expect(request.headers['Content-Type']).toBe('application/json');
    expect(request.body).toMatchObject({
      patientId: 'patient-1',
      facilityCode: 'FAC-1',
      visitType: 'FOLLOW_UP',
      encounterAt: '2026-12-28T10:00:00Z',
    });
  });

  it('overrides a follow-up with encoded id, tenant, idempotency and body', async () => {
    const updated = suggestion({ version: 2 });
    sendMock.mockResolvedValueOnce(updated);
    const result = await overrideFollowUp('sug/1', { requestedDate: '2027-01-20', reason: 'Patient travel' }, 'org-a');
    expect(result.version).toBe(2);
    const request = descriptorAt(0);
    expect(request.method).toBe('POST');
    expect(request.url).toBe('/api/v1/follow-ups/sug%2F1/override');
    expect(request.headers['X-Active-Organization']).toBe('org-a');
    expect(request.headers['Idempotency-Key']).toBeTruthy();
    expect(request.body).toMatchObject({ requestedDate: '2027-01-20', reason: 'Patient travel' });
  });

  it('confirms a follow-up with If-Match, idempotency and encoded id', async () => {
    const confirmed = suggestion({ confirmed: true, bookingId: 'booking-1', version: 2 });
    sendMock.mockResolvedValueOnce(confirmed);
    const result = await confirmFollowUp('sug/1', 1, 'org-a');
    expect(result.confirmed).toBe(true);
    const request = descriptorAt(0);
    expect(request.method).toBe('POST');
    expect(request.url).toBe('/api/v1/follow-ups/sug%2F1/confirm');
    expect(request.headers['X-Active-Organization']).toBe('org-a');
    expect(request.headers['If-Match']).toBe('1');
    expect(request.headers['Idempotency-Key']).toBeTruthy();
    expect(request.body).toEqual({});
  });

  it('lists follow-up tasks with tenant header and encoded id', async () => {
    const items = [task()];
    sendMock.mockResolvedValueOnce(items);
    const result = await listFollowUpTasks('sug/1', 'org-a');
    expect(result).toEqual(items);
    const request = descriptorAt(0);
    expect(request.method).toBe('GET');
    expect(request.url).toBe('/api/v1/follow-ups/sug%2F1/tasks');
    expect(request.headers['X-Active-Organization']).toBe('org-a');
    expect(request.headers['Idempotency-Key']).toBeUndefined();
  });

  it('creates a follow-up task with tenant, idempotency and body', async () => {
    const created = task();
    sendMock.mockResolvedValueOnce(created);
    const result = await createFollowUpTask(
      'sug/1',
      { owner: 'nurse-1', dueDate: '2027-01-10', instruction: 'Call patient to confirm arrival' },
      'org-a',
    );
    expect(result).toEqual(created);
    const request = descriptorAt(0);
    expect(request.method).toBe('POST');
    expect(request.url).toBe('/api/v1/follow-ups/sug%2F1/tasks');
    expect(request.headers['X-Active-Organization']).toBe('org-a');
    expect(request.headers['Idempotency-Key']).toBeTruthy();
    expect(request.body).toMatchObject({
      owner: 'nurse-1',
      dueDate: '2027-01-10',
      instruction: 'Call patient to confirm arrival',
    });
  });

  it('completes a follow-up task with tenant, idempotency and encoded task id', async () => {
    const completed = task({ status: 'COMPLETED', outcome: 'Reached patient' });
    sendMock.mockResolvedValueOnce(completed);
    const result = await completeFollowUpTask('task/1', { outcome: 'Reached patient' }, 'org-a');
    expect(result.status).toBe('COMPLETED');
    const request = descriptorAt(0);
    expect(request.method).toBe('POST');
    expect(request.url).toBe('/api/v1/follow-ups/tasks/task%2F1/complete');
    expect(request.headers['X-Active-Organization']).toBe('org-a');
    expect(request.headers['Idempotency-Key']).toBeTruthy();
    expect(request.body).toMatchObject({ outcome: 'Reached patient' });
  });
});

describe('FollowUpsPanel', () => {
  it('suggests a follow-up, renders rule/date, and loads tasks', async () => {
    sendMock.mockResolvedValueOnce(suggestion());
    sendMock.mockResolvedValueOnce([task()]);
    renderWithProviders(<FollowUpsPanel organizationId="org-a" />);

    fireEvent.change(screen.getByLabelText('Patient ID'), { target: { value: 'patient-1' } });
    fireEvent.change(screen.getByLabelText('Facility code'), { target: { value: 'FAC-1' } });
    fireEvent.change(screen.getByLabelText('Visit type'), { target: { value: 'FOLLOW_UP' } });
    fireEvent.change(screen.getByLabelText('Encounter at (UTC)'), { target: { value: '2026-12-28T10:00:00Z' } });
    fireEvent.click(screen.getByRole('button', { name: 'Suggest follow-up' }));

    expect(await screen.findByText('2027-01-11')).toBeTruthy();
    expect(screen.getByText('Asia/Riyadh')).toBeTruthy();
    expect(screen.getByText('CONFIGURED_INTERVAL')).toBeTruthy();
    expect(screen.getByText('14')).toBeTruthy();
    expect(screen.getByText('Configured interval of 14 days from 2026-12-28 in Asia/Riyadh.')).toBeTruthy();
    expect(screen.getByText('Not confirmed')).toBeTruthy();
    expect(await screen.findByText('Owner: nurse-1')).toBeTruthy();
    expect(screen.getByText('Due date: 2027-01-10')).toBeTruthy();
    expect(screen.getByText('Outcome: —')).toBeTruthy();
  });

  it('validates required suggestion fields and does not submit', async () => {
    renderWithProviders(<FollowUpsPanel organizationId="org-a" />);
    fireEvent.click(screen.getByRole('button', { name: 'Suggest follow-up' }));
    expect((await screen.findByRole('alert')).textContent).toContain('This field is required.');
    expect(sendMock).not.toHaveBeenCalled();
  });

  it('surfaces suggest transport error and retries while preserving typed input', async () => {
    sendMock.mockRejectedValueOnce(
      new TransportError('timeout', { correlationId: 'corr-1', code: undefined, retryAfterSeconds: undefined }),
    );
    sendMock.mockResolvedValueOnce(suggestion());
    sendMock.mockResolvedValueOnce([]);
    renderWithProviders(<FollowUpsPanel organizationId="org-a" />);

    fireEvent.change(screen.getByLabelText('Patient ID'), { target: { value: 'patient-1' } });
    fireEvent.change(screen.getByLabelText('Facility code'), { target: { value: 'FAC-1' } });
    fireEvent.change(screen.getByLabelText('Visit type'), { target: { value: 'FOLLOW_UP' } });
    fireEvent.change(screen.getByLabelText('Encounter at (UTC)'), { target: { value: '2026-12-28T10:00:00Z' } });
    fireEvent.click(screen.getByRole('button', { name: 'Suggest follow-up' }));

    expect(await screen.findByRole('alert')).toBeTruthy();
    expect(screen.getByLabelText<HTMLInputElement>('Patient ID').value).toBe('patient-1');
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
    expect(await screen.findByText('2027-01-11')).toBeTruthy();
  });

  it('surfaces non-TransportError suggest failures as server error', async () => {
    sendMock.mockRejectedValueOnce(new Error('boom'));
    renderWithProviders(<FollowUpsPanel organizationId="org-a" />);
    fireEvent.change(screen.getByLabelText('Patient ID'), { target: { value: 'p' } });
    fireEvent.change(screen.getByLabelText('Facility code'), { target: { value: 'f' } });
    fireEvent.change(screen.getByLabelText('Visit type'), { target: { value: 't' } });
    fireEvent.change(screen.getByLabelText('Encounter at (UTC)'), { target: { value: '2026-01-01T00:00:00Z' } });
    fireEvent.click(screen.getByRole('button', { name: 'Suggest follow-up' }));
    expect(await screen.findByRole('alert')).toBeTruthy();
  });

  it('requires override reason/date and preserves typed values', async () => {
    sendMock.mockResolvedValueOnce(suggestion());
    sendMock.mockResolvedValueOnce([]);
    renderWithProviders(<FollowUpsPanel organizationId="org-a" />);

    fireEvent.change(screen.getByLabelText('Patient ID'), { target: { value: 'p' } });
    fireEvent.change(screen.getByLabelText('Facility code'), { target: { value: 'f' } });
    fireEvent.change(screen.getByLabelText('Visit type'), { target: { value: 't' } });
    fireEvent.change(screen.getByLabelText('Encounter at (UTC)'), { target: { value: '2026-01-01T00:00:00Z' } });
    fireEvent.click(screen.getByRole('button', { name: 'Suggest follow-up' }));
    await screen.findByText('2027-01-11');

    fireEvent.change(screen.getByLabelText('Requested date'), { target: { value: '2027-01-20' } });
    fireEvent.click(screen.getByRole('button', { name: 'Record override' }));
    expect((await screen.findByRole('alert')).textContent).toContain('A reason is required to override the suggestion.');
    expect(screen.getByLabelText<HTMLInputElement>('Requested date').value).toBe('2027-01-20');
    expect(sendMock).toHaveBeenCalledTimes(2);
  });

  it('submits override and renders updated suggestion/provenance', async () => {
    sendMock.mockResolvedValueOnce(suggestion());
    sendMock.mockResolvedValueOnce([]);
    sendMock.mockResolvedValueOnce(
      suggestion({
        version: 2,
        suggestedDate: '2027-01-20',
        ruleExplanation: 'Configured interval of 14 days from 2026-12-28 in Asia/Riyadh.; overridden by clinician-1 at 2026-12-28T11:00:00Z because Patient travel (was 2027-01-11)',
        override: {
          actor: 'clinician-1',
          reason: 'Patient travel',
          recordedAt: '2026-12-28T11:00:00Z',
          originalDate: '2027-01-11',
          replacementDate: '2027-01-20',
        },
      }),
    );
    renderWithProviders(<FollowUpsPanel organizationId="org-a" />);

    fireEvent.change(screen.getByLabelText('Patient ID'), { target: { value: 'p' } });
    fireEvent.change(screen.getByLabelText('Facility code'), { target: { value: 'f' } });
    fireEvent.change(screen.getByLabelText('Visit type'), { target: { value: 't' } });
    fireEvent.change(screen.getByLabelText('Encounter at (UTC)'), { target: { value: '2026-01-01T00:00:00Z' } });
    fireEvent.click(screen.getByRole('button', { name: 'Suggest follow-up' }));
    await screen.findByText('2027-01-11');

    fireEvent.change(screen.getByLabelText('Requested date'), { target: { value: '2027-01-20' } });
    fireEvent.change(screen.getByLabelText('Reason'), { target: { value: 'Patient travel' } });
    fireEvent.click(screen.getByRole('button', { name: 'Record override' }));

    expect(await screen.findByText('Override recorded.')).toBeTruthy();
    expect(screen.getAllByText('2027-01-20').length).toBeGreaterThan(0);
    expect(screen.getByText('clinician-1')).toBeTruthy();
    expect(screen.getAllByText('Patient travel').length).toBeGreaterThan(0);
  });

  it('keeps typed override reason on conflict and shows compare/copy/reload actions', async () => {
    sendMock.mockResolvedValueOnce(suggestion());
    sendMock.mockResolvedValueOnce([]);
    sendMock.mockRejectedValueOnce(
      new TransportError('conflict', { correlationId: 'corr-409', code: 'STALE_VERSION', retryAfterSeconds: undefined }),
    );
    renderWithProviders(<FollowUpsPanel organizationId="org-a" />);

    fireEvent.change(screen.getByLabelText('Patient ID'), { target: { value: 'p' } });
    fireEvent.change(screen.getByLabelText('Facility code'), { target: { value: 'f' } });
    fireEvent.change(screen.getByLabelText('Visit type'), { target: { value: 't' } });
    fireEvent.change(screen.getByLabelText('Encounter at (UTC)'), { target: { value: '2026-01-01T00:00:00Z' } });
    fireEvent.click(screen.getByRole('button', { name: 'Suggest follow-up' }));
    await screen.findByText('2027-01-11');

    fireEvent.change(screen.getByLabelText('Requested date'), { target: { value: '2027-01-20' } });
    fireEvent.change(screen.getByLabelText('Reason'), { target: { value: 'Patient travel' } });
    fireEvent.click(screen.getByRole('button', { name: 'Record override' }));

    expect(await screen.findByRole('heading', { name: 'This record changed' })).toBeTruthy();
    expect(screen.getByLabelText<HTMLInputElement>('Reason').value).toBe('Patient travel');
    fireEvent.click(screen.getByRole('button', { name: 'Compare' }));
    expect(screen.getByTestId('conflict-comparison').textContent).toContain('Patient travel');
    fireEvent.click(screen.getByRole('button', { name: 'Copy my changes' }));
    expect(screen.getByTestId('copied-draft').textContent).toContain('Patient travel');
    sendMock.mockResolvedValueOnce([task()]);
    fireEvent.click(screen.getByRole('button', { name: 'Reload' }));
    await waitFor(() => {
      expect(screen.queryByRole('heading', { name: 'This record changed' })).toBeNull();
    });
    expect(await screen.findByText('Owner: nurse-1')).toBeTruthy();
  });
});

describe('FollowUpsPanel confirm and tasks', () => {
  async function renderSuggested(suggestionValue = suggestion(), tasksValue: CareTeamTask[] = []) {
    sendMock.mockResolvedValueOnce(suggestionValue);
    sendMock.mockResolvedValueOnce(tasksValue);
    renderWithProviders(<FollowUpsPanel organizationId="org-a" onSignIn={() => undefined} />);
    fireEvent.change(screen.getByLabelText('Patient ID'), { target: { value: 'p' } });
    fireEvent.change(screen.getByLabelText('Facility code'), { target: { value: 'f' } });
    fireEvent.change(screen.getByLabelText('Visit type'), { target: { value: 't' } });
    fireEvent.change(screen.getByLabelText('Encounter at (UTC)'), { target: { value: '2026-01-01T00:00:00Z' } });
    fireEvent.click(screen.getByRole('button', { name: 'Suggest follow-up' }));
    await screen.findByText(suggestionValue.suggestedDate);
  }

  it('confirms an explicit booking and shows confirmed state', async () => {
    await renderSuggested();
    sendMock.mockResolvedValueOnce(suggestion({ confirmed: true, bookingId: 'booking-1', version: 2 }));
    fireEvent.click(screen.getByRole('button', { name: 'Confirm booking' }));
    expect(await screen.findByText('Follow-up booking confirmed.')).toBeTruthy();
    expect(screen.getByText('Confirmed')).toBeTruthy();
    expect(screen.getByText('booking-1')).toBeTruthy();
    const confirmRequest = descriptorAt(2);
    expect(confirmRequest.headers['If-Match']).toBe('1');
  });

  it('shows conflict on stale confirm, preserves typed reason, and reload clears error', async () => {
    await renderSuggested();
    fireEvent.change(screen.getByLabelText('Requested date'), { target: { value: '2027-01-20' } });
    fireEvent.change(screen.getByLabelText('Reason'), { target: { value: 'Keep me' } });
    sendMock.mockRejectedValueOnce(
      new TransportError('conflict', { correlationId: 'corr-409', code: 'STALE_VERSION', retryAfterSeconds: undefined }),
    );
    fireEvent.click(screen.getByRole('button', { name: 'Confirm booking' }));
    expect(await screen.findByRole('heading', { name: 'This record changed' })).toBeTruthy();
    expect(screen.getByLabelText<HTMLInputElement>('Reason').value).toBe('Keep me');
    sendMock.mockResolvedValueOnce([]);
    fireEvent.click(screen.getByRole('button', { name: 'Reload' }));
    await waitFor(() => {
      expect(screen.queryByRole('heading', { name: 'This record changed' })).toBeNull();
    });
  });

  it('shows session-expired state on 401', async () => {
    await renderSuggested();
    sendMock.mockRejectedValueOnce(
      new TransportError('session-expired', { correlationId: 'corr-401', code: undefined, retryAfterSeconds: undefined }),
    );
    fireEvent.click(screen.getByRole('button', { name: 'Confirm booking' }));
    expect(await screen.findByRole('heading', { name: 'Your session has expired' })).toBeTruthy();
  });

  it('shows forbidden state on 403', async () => {
    await renderSuggested();
    sendMock.mockRejectedValueOnce(
      new TransportError('forbidden', { correlationId: 'corr-403', code: undefined, retryAfterSeconds: undefined }),
    );
    fireEvent.click(screen.getByRole('button', { name: 'Confirm booking' }));
    expect(await screen.findByRole('heading', { name: 'You do not have access' })).toBeTruthy();
  });

  it('shows error state on timeout and supports retry action', async () => {
    await renderSuggested();
    sendMock.mockRejectedValueOnce(
      new TransportError('timeout', { correlationId: 'corr-timeout', code: undefined, retryAfterSeconds: undefined }),
    );
    fireEvent.click(screen.getByRole('button', { name: 'Confirm booking' }));
    expect(await screen.findByRole('heading', { name: 'Something went wrong' })).toBeTruthy();
    sendMock.mockResolvedValueOnce(suggestion({ confirmed: true, bookingId: 'booking-1', version: 2 }));
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
    expect(await screen.findByText('Follow-up booking confirmed.')).toBeTruthy();
  });

});

describe('FollowUpsPanel tasks', () => {
  async function renderSuggested(suggestionValue = suggestion(), tasksValue: CareTeamTask[] = []) {
    sendMock.mockResolvedValueOnce(suggestionValue);
    sendMock.mockResolvedValueOnce(tasksValue);
    renderWithProviders(<FollowUpsPanel organizationId="org-a" onSignIn={() => undefined} />);
    fireEvent.change(screen.getByLabelText('Patient ID'), { target: { value: 'p' } });
    fireEvent.change(screen.getByLabelText('Facility code'), { target: { value: 'f' } });
    fireEvent.change(screen.getByLabelText('Visit type'), { target: { value: 't' } });
    fireEvent.change(screen.getByLabelText('Encounter at (UTC)'), { target: { value: '2026-01-01T00:00:00Z' } });
    fireEvent.click(screen.getByRole('button', { name: 'Suggest follow-up' }));
    await screen.findByText(suggestionValue.suggestedDate);
  }

  it('shows loading tasks indicator while request is pending', async () => {
    sendMock.mockResolvedValueOnce(suggestion());
    let resolveTasks: (value: CareTeamTask[]) => void = () => undefined;
    sendMock.mockImplementationOnce(() => new Promise<CareTeamTask[]>((resolve) => { resolveTasks = resolve; }));
    renderWithProviders(<FollowUpsPanel organizationId="org-a" />);
    fireEvent.change(screen.getByLabelText('Patient ID'), { target: { value: 'p' } });
    fireEvent.change(screen.getByLabelText('Facility code'), { target: { value: 'f' } });
    fireEvent.change(screen.getByLabelText('Visit type'), { target: { value: 't' } });
    fireEvent.change(screen.getByLabelText('Encounter at (UTC)'), { target: { value: '2026-01-01T00:00:00Z' } });
    fireEvent.click(screen.getByRole('button', { name: 'Suggest follow-up' }));
    expect(await screen.findByText('2027-01-11')).toBeTruthy();
    expect(screen.getAllByText('Loading tasks...').length).toBeGreaterThan(0);
    resolveTasks([]);
    expect(await screen.findByText('No care-team tasks for this suggestion.')).toBeTruthy();
  });

  it('shows empty tasks state', async () => {
    await renderSuggested(suggestion(), []);
    expect(await screen.findByText('No care-team tasks for this suggestion.')).toBeTruthy();
  });

  it('shows task load error and retries', async () => {
    sendMock.mockResolvedValueOnce(suggestion());
    sendMock.mockRejectedValueOnce(
      new TransportError('offline', { correlationId: 'corr-off', code: undefined, retryAfterSeconds: undefined }),
    );
    renderWithProviders(<FollowUpsPanel organizationId="org-a" />);
    fireEvent.change(screen.getByLabelText('Patient ID'), { target: { value: 'p' } });
    fireEvent.change(screen.getByLabelText('Facility code'), { target: { value: 'f' } });
    fireEvent.change(screen.getByLabelText('Visit type'), { target: { value: 't' } });
    fireEvent.change(screen.getByLabelText('Encounter at (UTC)'), { target: { value: '2026-01-01T00:00:00Z' } });
    fireEvent.click(screen.getByRole('button', { name: 'Suggest follow-up' }));
    expect(await screen.findByRole('heading', { name: 'Something went wrong' })).toBeTruthy();
    sendMock.mockResolvedValueOnce([task()]);
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
    expect(await screen.findByText('Owner: nurse-1')).toBeTruthy();
  });

  it('refreshes tasks manually', async () => {
    await renderSuggested(suggestion(), []);
    expect(await screen.findByText('No care-team tasks for this suggestion.')).toBeTruthy();
    sendMock.mockResolvedValueOnce([task()]);
    fireEvent.click(screen.getByRole('button', { name: 'Refresh tasks' }));
    expect(await screen.findByText('Owner: nurse-1')).toBeTruthy();
  });

  it('validates create task fields', async () => {
    await renderSuggested(suggestion(), []);
    fireEvent.click(screen.getByRole('button', { name: 'Create task' }));
    expect((await screen.findByRole('alert')).textContent).toContain('This field is required.');
  });

  it('creates a task and renders it', async () => {
    await renderSuggested(suggestion(), []);
    await screen.findByText('No care-team tasks for this suggestion.');
    fireEvent.change(screen.getByLabelText('Owner'), { target: { value: 'nurse-1' } });
    fireEvent.change(screen.getByLabelText('Due date'), { target: { value: '2027-01-10' } });
    fireEvent.change(screen.getByLabelText('Instruction'), { target: { value: 'Call patient to confirm arrival' } });
    sendMock.mockResolvedValueOnce(task());
    fireEvent.click(screen.getByRole('button', { name: 'Create task' }));
    expect(await screen.findByText('Owner: nurse-1')).toBeTruthy();
    expect(screen.getByText('Instruction: Call patient to confirm arrival')).toBeTruthy();
  });

  it('validates completion outcome and completes a task', async () => {
    await renderSuggested(suggestion(), [task()]);
    await screen.findByText('Owner: nurse-1');
    fireEvent.click(screen.getByRole('button', { name: 'Complete task' }));
    expect((await screen.findByRole('alert')).textContent).toContain('This field is required.');

    fireEvent.change(screen.getByLabelText('Outcome task-1'), { target: { value: 'Reached patient' } });
    sendMock.mockResolvedValueOnce(task({ status: 'COMPLETED', outcome: 'Reached patient' }));
    fireEvent.click(screen.getByRole('button', { name: 'Complete task' }));
    expect(await screen.findByText('Outcome: Reached patient')).toBeTruthy();
    expect(screen.getByText('Status: Completed')).toBeTruthy();
  });

  it('shows override request-date validation when reason is present but date missing', async () => {
    await renderSuggested();
    fireEvent.change(screen.getByLabelText('Reason'), { target: { value: 'Some reason' } });
    fireEvent.click(screen.getByRole('button', { name: 'Record override' }));
    expect((await screen.findByRole('alert')).textContent).toContain('A reason is required to override the suggestion.');
  });

  it('disables override and confirm after confirmation', async () => {
    await renderSuggested(suggestion({ confirmed: true, bookingId: 'booking-1', version: 2 }));
    expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Confirm booking' }).disabled).toBe(true);
    expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Record override' }).disabled).toBe(true);
    expect(screen.getByLabelText<HTMLInputElement>('Requested date').disabled).toBe(true);
    expect(screen.getByLabelText<HTMLInputElement>('Reason').disabled).toBe(true);
  });

  it('renders null intervalDays and completed task outcome', async () => {
    sendMock.mockResolvedValueOnce(suggestion({ intervalDays: null, basis: 'PRIOR_FOLLOW_UP', bookingId: null, override: null }));
    sendMock.mockResolvedValueOnce([task({ id: 'task-1', status: 'OPEN', outcome: null }), task({ id: 'task-2', status: 'COMPLETED', outcome: 'Done' })]);
    renderWithProviders(<FollowUpsPanel organizationId="org-a" />);
    fireEvent.change(screen.getByLabelText('Patient ID'), { target: { value: 'p' } });
    fireEvent.change(screen.getByLabelText('Facility code'), { target: { value: 'f' } });
    fireEvent.change(screen.getByLabelText('Visit type'), { target: { value: 't' } });
    fireEvent.change(screen.getByLabelText('Encounter at (UTC)'), { target: { value: '2026-01-01T00:00:00Z' } });
    fireEvent.click(screen.getByRole('button', { name: 'Suggest follow-up' }));
    expect(await screen.findByText('PRIOR_FOLLOW_UP')).toBeTruthy();
    expect(screen.getAllByText('—').length).toBeGreaterThan(0);
    expect(screen.getByText('Outcome: Done')).toBeTruthy();

    fireEvent.change(screen.getByLabelText('Outcome task-1'), { target: { value: 'Reached patient' } });
    sendMock.mockResolvedValueOnce(task({ id: 'task-1', status: 'COMPLETED', outcome: 'Reached patient' }));
    fireEvent.click(must(screen.getAllByRole('button', { name: 'Complete task' })[0]));
    expect(await screen.findByText('Outcome: Reached patient')).toBeTruthy();
    expect(screen.getByText('Outcome: Done')).toBeTruthy();
  });
});

describe('FollowUpsPanel unsaved guard and page', () => {
  it('warns on beforeunload when dirty and not when clean', async () => {
    sendMock.mockResolvedValueOnce(suggestion());
    sendMock.mockResolvedValueOnce([]);
    renderWithProviders(<FollowUpsPanel organizationId="org-a" />);

    const clean = new Event('beforeunload', { cancelable: true });
    window.dispatchEvent(clean);
    expect(clean.defaultPrevented).toBe(false);

    fireEvent.change(screen.getByLabelText('Patient ID'), { target: { value: 'p' } });
    const dirty = new Event('beforeunload', { cancelable: true });
    window.dispatchEvent(dirty);
    expect(dirty.defaultPrevented).toBe(true);

    // make clean by completing a suggest (clears drafts)
    fireEvent.change(screen.getByLabelText('Facility code'), { target: { value: 'f' } });
    fireEvent.change(screen.getByLabelText('Visit type'), { target: { value: 't' } });
    fireEvent.change(screen.getByLabelText('Encounter at (UTC)'), { target: { value: '2026-01-01T00:00:00Z' } });
    fireEvent.click(screen.getByRole('button', { name: 'Suggest follow-up' }));
    await screen.findByText('2027-01-11');

    // The guard is removed in a passive effect, which can run after the new text is in the DOM.
    await waitFor(() => {
      const afterSave = new Event('beforeunload', { cancelable: true });
      window.dispatchEvent(afterSave);
      expect(afterSave.defaultPrevented).toBe(false);
    });
  });

  it('shows no-suggestion guidance initially', () => {
    renderWithProviders(<FollowUpsPanel organizationId="org-a" />);
    expect(screen.getByText('Suggest a follow-up before managing overrides, confirmation, or tasks.')).toBeTruthy();
  });
});

describe('FollowUpsPage', () => {
  it('lazy route resolves to the follow-ups page', async () => {
    const Component = must(routes[0]).component;
    renderWithProviders(
      <Suspense fallback={<div>loading</div>}>
        <Component />
      </Suspense>,
    );
    expect(await screen.findByRole('heading', { name: 'Follow-ups' })).toBeTruthy();
  });
  it('renders panel and clears tenant-owned state on org change', () => {
    const { rerender } = renderWithProviders(<FollowUpsPage />);
    expect(screen.getByRole('heading', { name: 'Follow-ups' })).toBeTruthy();
    fireEvent.change(screen.getByLabelText('Patient ID'), { target: { value: 'typed' } });
    expect(screen.getByLabelText<HTMLInputElement>('Patient ID').value).toBe('typed');

    currentOrg = 'org-b';
    rerender(
      <ThemeProvider>
        <I18nProvider initialLocale="en">
          <FollowUpsPage />
        </I18nProvider>
      </ThemeProvider>,
    );
    expect(screen.getByLabelText<HTMLInputElement>('Patient ID').value).toBe('');
  });
});

describe('FollowUpsPanel error branches', () => {
  async function renderSuggested() {
    sendMock.mockResolvedValueOnce(suggestion());
    sendMock.mockResolvedValueOnce([task()]);
    renderWithProviders(<FollowUpsPanel organizationId="org-a" />);
    fireEvent.change(screen.getByLabelText('Patient ID'), { target: { value: 'p' } });
    fireEvent.change(screen.getByLabelText('Facility code'), { target: { value: 'f' } });
    fireEvent.change(screen.getByLabelText('Visit type'), { target: { value: 't' } });
    fireEvent.change(screen.getByLabelText('Encounter at (UTC)'), { target: { value: '2026-01-01T00:00:00Z' } });
    fireEvent.click(screen.getByRole('button', { name: 'Suggest follow-up' }));
    await screen.findByText('2027-01-11');
  }

  it('keeps create-task draft on transport conflict, copies task context, compare is no-op', async () => {
    await renderSuggested();
    await screen.findByText('Owner: nurse-1');
    fireEvent.change(screen.getByLabelText('Owner'), { target: { value: 'nurse-2' } });
    fireEvent.change(screen.getByLabelText('Due date'), { target: { value: '2027-01-12' } });
    fireEvent.change(screen.getByLabelText('Instruction'), { target: { value: 'Follow up' } });
    sendMock.mockRejectedValueOnce(
      new TransportError('conflict', { correlationId: 'corr-409', code: 'CONFLICT', retryAfterSeconds: undefined }),
    );
    fireEvent.click(screen.getByRole('button', { name: 'Create task' }));
    expect(await screen.findByRole('heading', { name: 'This record changed' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Copy my changes' }));
    expect(screen.getByTestId('copied-draft').textContent).toContain('nurse-2');
    fireEvent.click(screen.getByRole('button', { name: 'Compare' }));
    expect(screen.queryByTestId('conflict-comparison')).toBeNull();
    expect(screen.getByLabelText<HTMLInputElement>('Owner').value).toBe('nurse-2');
    sendMock.mockResolvedValueOnce([task()]);
    fireEvent.click(screen.getByRole('button', { name: 'Reload' }));
    await waitFor(() => {
      expect(screen.queryByRole('heading', { name: 'This record changed' })).toBeNull();
    });
  });

  it('retries create-task after transport error and preserves draft', async () => {
    await renderSuggested();
    await screen.findByText('Owner: nurse-1');
    fireEvent.change(screen.getByLabelText('Owner'), { target: { value: 'nurse-2' } });
    fireEvent.change(screen.getByLabelText('Due date'), { target: { value: '2027-01-12' } });
    fireEvent.change(screen.getByLabelText('Instruction'), { target: { value: 'Follow up' } });
    sendMock.mockRejectedValueOnce(
      new TransportError('timeout', { correlationId: 'corr-t', code: undefined, retryAfterSeconds: undefined }),
    );
    fireEvent.click(screen.getByRole('button', { name: 'Create task' }));
    expect(await screen.findByRole('heading', { name: 'Something went wrong' })).toBeTruthy();
    expect(screen.getByLabelText<HTMLInputElement>('Owner').value).toBe('nurse-2');
    sendMock.mockResolvedValueOnce(task({ id: 'task-2', owner: 'nurse-2', dueDate: '2027-01-12', instruction: 'Follow up' }));
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
    expect(await screen.findByText('Owner: nurse-2')).toBeTruthy();
    expect(screen.getByLabelText<HTMLInputElement>('Owner').value).toBe('');
  });

  it('keeps completion outcome on transport error and retries', async () => {
    await renderSuggested();
    await screen.findByText('Owner: nurse-1');
    fireEvent.change(screen.getByLabelText('Outcome task-1'), { target: { value: 'Reached patient' } });
    sendMock.mockRejectedValueOnce(
      new TransportError('timeout', { correlationId: 'corr-t', code: undefined, retryAfterSeconds: undefined }),
    );
    fireEvent.click(screen.getByRole('button', { name: 'Complete task' }));
    expect(await screen.findByRole('heading', { name: 'Something went wrong' })).toBeTruthy();
    expect(screen.getByLabelText<HTMLInputElement>('Outcome task-1').value).toBe('Reached patient');
    sendMock.mockResolvedValueOnce(task({ status: 'COMPLETED', outcome: 'Reached patient' }));
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
    expect(await screen.findByText('Status: Completed')).toBeTruthy();
  });

  it('surfaces override non-conflict transport error and preserves draft', async () => {
    await renderSuggested();
    fireEvent.change(screen.getByLabelText('Requested date'), { target: { value: '2027-01-20' } });
    fireEvent.change(screen.getByLabelText('Reason'), { target: { value: 'Travel' } });
    sendMock.mockRejectedValueOnce(
      new TransportError('server', { correlationId: 'corr-500', code: undefined, retryAfterSeconds: undefined }),
    );
    fireEvent.click(screen.getByRole('button', { name: 'Record override' }));
    expect(await screen.findByRole('heading', { name: 'Something went wrong' })).toBeTruthy();
    expect(screen.getByLabelText<HTMLInputElement>('Reason').value).toBe('Travel');
    sendMock.mockResolvedValueOnce(suggestion({ version: 2, suggestedDate: '2027-01-20', override: { actor: 'a', reason: 'Travel', recordedAt: '2026-12-28T11:00:00Z', originalDate: '2027-01-11', replacementDate: '2027-01-20' } }));
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
    expect(await screen.findByText('Override recorded.')).toBeTruthy();
  });
});

describe('FollowUpsPanel extra branches', () => {
  it('reload on conflict before suggestion exists just clears error', async () => {
    sendMock.mockRejectedValueOnce(
      new TransportError('conflict', { correlationId: 'corr-1', code: undefined, retryAfterSeconds: undefined }),
    );
    renderWithProviders(<FollowUpsPanel organizationId="org-a" />);
    fireEvent.change(screen.getByLabelText('Patient ID'), { target: { value: 'p' } });
    fireEvent.change(screen.getByLabelText('Facility code'), { target: { value: 'f' } });
    fireEvent.change(screen.getByLabelText('Visit type'), { target: { value: 't' } });
    fireEvent.change(screen.getByLabelText('Encounter at (UTC)'), { target: { value: '2026-01-01T00:00:00Z' } });
    fireEvent.click(screen.getByRole('button', { name: 'Suggest follow-up' }));
    expect(await screen.findByRole('heading', { name: 'This record changed' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Reload' }));
    await waitFor(() => {
      expect(screen.queryByRole('heading', { name: 'This record changed' })).toBeNull();
    });
  });
});
