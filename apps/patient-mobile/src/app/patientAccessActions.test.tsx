/**
 * PAT-03 acceptance: the installed Account tab wires enrollment, recovery,
 * support and sensitive-change flows to the patient-access controller.
 * Synthetic fixtures only; no real patient data or credentials.
 */
import { jest } from '@jest/globals';
import { fireEvent, render, waitFor } from '@testing-library/react-native';

import { TransportError } from '../api/transport';
import { clearToken } from '../api/tokenStore';
import type { Transport } from '../api/transport';

import { RootNavigator } from './RootNavigator';

jest.mock('expo', () => ({
  registerRootComponent: jest.fn(),
}));

jest.mock('expo-secure-store', () => ({
  getItemAsync: jest.fn(async () => null),
  setItemAsync: jest.fn(async () => undefined),
  deleteItemAsync: jest.fn(async () => undefined),
}));

jest.mock('../api/tokenStore', () => ({
  clearToken: jest.fn(async () => undefined),
  loadToken: jest.fn(async () => null),
  saveToken: jest.fn(async () => undefined),
}));

type PostMock = jest.Mock<(path: string, body?: unknown, headers?: unknown) => Promise<unknown>>;
let postMock: PostMock;
let getMock: jest.Mock<(path: string) => Promise<unknown>>;

function makeTransport(): Transport {
  getMock = jest.fn(async (path: string) => {
    if (path.includes('/conversations/inbox')) {
      return {
        entries: [{
          conversation: {
            id: 'conv-1',
            version: 1,
            patientId: 'synthetic-patient',
            patientSubject: 'synthetic-subject',
            unitKey: 'synthetic-lab',
            connectionId: 'conn-1',
            topic: 'follow up',
            state: 'awaiting_staff',
            assigneeSubject: null,
            patientReadSequence: 0,
            staffReadSequence: 1,
            createdAt: '2026-11-21T10:00:00Z',
          },
          unreadCount: 1,
        }],
      };
    }
    if (path.includes('/patient/reports')) {
      return [{
        reportId: 'report-1',
        revision: 1,
        issuingOrganization: 'Synthetic clinic',
        effectiveDate: '2026-11-20',
        language: 'en',
        correctionReason: null,
        supersedesRevision: null,
      }];
    }
    return [{
      id: 'apt-1',
      version: 1,
      patientId: 'synthetic-patient',
      facilityCode: 'synthetic-facility',
      facilityTimeZone: 'Asia/Riyadh',
      startsAt: '2026-11-21T10:00:00Z',
      status: 'booked',
      confirmationEnabled: true,
      confirmedAt: null,
    }];
  }) as jest.Mock<(path: string) => Promise<unknown>>;
  postMock = jest.fn(async () => ({})) as PostMock;
  return {
    get: getMock as Transport['get'],
    post: postMock as Transport['post'],
    put: jest.fn(async () => undefined) as Transport['put'],
  };
}

let mockTransport: Transport;

jest.mock('./providers', () => {
  const actual = jest.requireActual<Record<string, unknown>>('./providers');
  return {
    ...actual,
    createPatientTransport: jest.fn(() => mockTransport),
  };
});

jest.mock('./direction', () => ({
  applyDirection: jest.fn(),
}));

jest.mock('react-native-safe-area-context', () => {
  const actual = jest.requireActual<Record<string, unknown>>('react-native-safe-area-context');
  return {
    ...actual,
    initialWindowMetrics: {
      frame: { x: 0, y: 0, width: 320, height: 640 },
      insets: { top: 0, left: 0, right: 0, bottom: 0 },
    },
    useSafeAreaInsets: () => ({ top: 0, left: 0, right: 0, bottom: 0 }),
    SafeAreaProvider: ({ children }: { children?: unknown }) => children,
  };
});

async function openAccount(view: Awaited<ReturnType<typeof render>>): Promise<void> {
  await fireEvent.press(view.getByTestId('tab-button-account'));
  await waitFor(() => expect(view.getByTestId('stack-account')).toBeTruthy());
}

describe('Account tab patient-access wiring', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockTransport = makeTransport();
  });

  it('sends one correctly versioned redeem request on successful enrollment', async () => {
    postMock.mockResolvedValueOnce({ id: 'acct-1' });
    const view = await render(<RootNavigator locale="en" />);
    await openAccount(view);
    await fireEvent.press(view.getByTestId('stack-account-open-enrollment'));
    await waitFor(() => expect(view.getByTestId('account-screen-enrollment')).toBeTruthy());

    await fireEvent.changeText(view.getByLabelText('Invitation code'), 'ab-cd 1234');
    await fireEvent.press(view.getByRole('button', { name: 'Verify code' }));

    await waitFor(() =>
      expect(postMock).toHaveBeenCalledWith('/api/v1/patient/access/invitations/redeem', {
        code: 'ABCD1234',
        factDigest: 'synthetic-enrollment-fact',
      }),
    );
    expect(postMock).toHaveBeenCalledTimes(1);
  });

  it('sends no redeem request when the code is declined as invalid', async () => {
    const view = await render(<RootNavigator locale="en" />);
    await openAccount(view);
    await fireEvent.press(view.getByTestId('stack-account-open-enrollment'));
    await waitFor(() => expect(view.getByTestId('account-screen-enrollment')).toBeTruthy());

    await fireEvent.changeText(view.getByLabelText('Invitation code'), '!!!');
    await fireEvent.press(view.getByRole('button', { name: 'Verify code' }));

    expect(postMock).not.toHaveBeenCalled();
  });

  it('shows a distinct generic error path for a wrong code', async () => {
    postMock.mockRejectedValueOnce(new TransportError('conflict', { correlationId: 'corr-1', code: 'INVITATION_REUSED' }));
    const view = await render(<RootNavigator locale="en" />);
    await openAccount(view);
    await fireEvent.press(view.getByTestId('stack-account-open-enrollment'));
    await waitFor(() => expect(view.getByTestId('account-screen-enrollment')).toBeTruthy());

    await fireEvent.changeText(view.getByLabelText('Invitation code'), 'ABCD1234');
    await fireEvent.press(view.getByRole('button', { name: 'Verify code' }));

    await waitFor(() => expect(view.getByText('That code could not be verified.')).toBeTruthy());
    expect(postMock).toHaveBeenCalledTimes(1);
    expect(view.queryByText('ABCD1234')).toBeNull();
  });

  it('requires reauth before a sensitive change and sends no request when declined', async () => {
    postMock.mockResolvedValueOnce({ token: 'reauth-token-1' }).mockResolvedValueOnce({ id: 'acct-1' });
    const view = await render(<RootNavigator locale="en" />);
    await openAccount(view);
    await fireEvent.press(view.getByTestId('stack-account-open-sensitiveChange'));
    await waitFor(() => expect(view.getByTestId('account-screen-sensitive-change')).toBeTruthy());

    // Declined: cancel makes no request.
    await fireEvent.press(view.getByRole('button', { name: 'Cancel' }));
    expect(postMock).not.toHaveBeenCalled();

    // Confirm: reauth first, then sensitive change with the issued token.
    await fireEvent.press(view.getByRole('button', { name: 'Confirm' }));

    await waitFor(() => expect(postMock).toHaveBeenCalledTimes(2));
    expect(postMock.mock.calls[0]).toEqual(['/api/v1/patient/access/reauth?purpose=change_contact']);
    expect(postMock.mock.calls[1]).toEqual([
      '/api/v1/patient/access/accounts/sensitive-change',
      {
        accountId: 'synthetic-account',
        action: 'change_contact',
        token: 'reauth-token-1',
        value: 'synthetic-contact-digest',
      },
    ]);
    await waitFor(() => expect(view.getByTestId('sensitive-change-success')).toBeTruthy());
  });

  it('expires the session on recovery 401', async () => {
    postMock.mockRejectedValueOnce(new TransportError('unauthenticated', { correlationId: 'corr-r' }));
    const view = await render(<RootNavigator locale="en" />);
    await openAccount(view);
    await fireEvent.press(view.getByTestId('stack-account-open-recovery'));
    await waitFor(() => expect(view.getByTestId('account-screen-recovery')).toBeTruthy());

    await fireEvent.changeText(view.getByLabelText('Recovery code'), 'ABCD1234');
    await fireEvent.changeText(view.getByLabelText('Verification detail'), 'site-facts');
    await fireEvent.press(view.getByRole('button', { name: 'Recover access' }));

    await waitFor(() => expect(clearToken).toHaveBeenCalled());
    await waitFor(() => expect(view.getByTestId('signed-out-screen')).toBeTruthy());
  });

  it('expires the session on support 401', async () => {
    postMock.mockRejectedValueOnce(new TransportError('unauthenticated', { correlationId: 'corr-s' }));
    const view = await render(<RootNavigator locale="en" />);
    await openAccount(view);
    await fireEvent.press(view.getByTestId('stack-account-open-support'));
    await waitFor(() => expect(view.getByTestId('account-screen-support')).toBeTruthy());

    await fireEvent.press(view.getByRole('radio', { name: 'accessibility' }));
    await fireEvent.changeText(view.getByLabelText('How can we help?'), 'Please help with access');
    await fireEvent.press(view.getByRole('button', { name: 'Send request' }));

    await waitFor(() => expect(clearToken).toHaveBeenCalled());
    await waitFor(() => expect(view.getByTestId('signed-out-screen')).toBeTruthy());
  });
});
