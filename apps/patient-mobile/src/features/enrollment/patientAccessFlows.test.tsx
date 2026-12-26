import { jest } from '@jest/globals';
import { fireEvent, render, waitFor } from '@testing-library/react-native';

import { TransportError } from '../../api/transport';
import type { Transport } from '../../api/transport';

import {
  EnrollmentFlow,
  RecoveryFlow,
  SensitiveChangeFlow,
  SupportFlow,
} from './PatientAccessFlows';

function transportFor(post: unknown): Transport {
  return {
    get: jest.fn() as unknown as Transport['get'],
    post: post as Transport['post'],
    put: jest.fn() as unknown as Transport['put'],
  };
}

const enrollmentStrings = {
  codeLabel: 'Invitation code',
  codeHint: 'Enter the single-use code from your clinic',
  submit: 'Verify code',
  expired: 'This code has expired.',
  reused: 'This code has already been used.',
  locked: 'Access is temporarily locked.',
  invalid: 'That code could not be verified.',
};

const recoveryStrings = {
  codeLabel: 'Recovery code',
  verificationLabel: 'Verification detail',
  submit: 'Recover access',
  expired: 'This code has expired.',
  reused: 'This code has already been used.',
  locked: 'Access is temporarily locked.',
  invalid: 'That code could not be verified.',
};

const supportStrings = {
  title: 'Contact support',
  messageLabel: 'How can we help?',
  submit: 'Send request',
  category: 'Reason for contact',
  invalidCategory: 'Choose a reason.',
  empty: 'Enter a short description.',
  tooLong: 'Description is too long.',
  phi: 'Remove phone numbers or email addresses.',
};

const stepUpStrings = {
  unlink: 'Re-authenticate to remove this chart link.',
  changeContact: 'Re-authenticate to change your contact details.',
  confirm: 'Confirm',
  cancel: 'Cancel',
  success: 'Change confirmed.',
  error: 'We could not complete that change. Please try again.',
};

describe('EnrollmentFlow', () => {
  it('shows success after redeem', async () => {
    const post = jest.fn(async () => ({ id: 'acct-1' }));
    const view = await render(
      <EnrollmentFlow transport={transportFor(post)} onSessionExpired={jest.fn()} strings={enrollmentStrings} isRTL={false} />,
    );
    await fireEvent.changeText(view.getByLabelText('Invitation code'), 'ABCD1234');
    await fireEvent.press(view.getByRole('button', { name: 'Verify code' }));
    await waitFor(() => expect(post).toHaveBeenCalledTimes(1));
    expect(view.queryByText('That code could not be verified.')).toBeNull();
  });

  it('ignores a double submit while pending', async () => {
    let resolvePost!: (value: unknown) => void;
    const post = jest.fn(() => new Promise((resolve) => { resolvePost = resolve; }));
    const view = await render(
      <EnrollmentFlow transport={transportFor(post)} onSessionExpired={jest.fn()} strings={enrollmentStrings} isRTL={false} />,
    );
    await fireEvent.changeText(view.getByLabelText('Invitation code'), 'ABCD1234');
    await fireEvent.press(view.getByRole('button', { name: 'Verify code' }));
    await fireEvent.press(view.getByRole('button', { name: 'Verify code' }));
    expect(post).toHaveBeenCalledTimes(1);
    resolvePost({ id: 'acct-1' });
    await waitFor(() => expect(post).toHaveBeenCalledTimes(1));
  });

  it('does not resend after a successful enrollment', async () => {
    const post = jest.fn(async () => ({ id: 'acct-1' }));
    const view = await render(
      <EnrollmentFlow transport={transportFor(post)} onSessionExpired={jest.fn()} strings={enrollmentStrings} isRTL={false} />,
    );
    await fireEvent.changeText(view.getByLabelText('Invitation code'), 'ABCD1234');
    await fireEvent.press(view.getByRole('button', { name: 'Verify code' }));
    await waitFor(() => expect(post).toHaveBeenCalledTimes(1));
    await fireEvent.press(view.getByRole('button', { name: 'Verify code' }));
    expect(post).toHaveBeenCalledTimes(1);
  });

  it('reports unauthenticated to session expiry', async () => {
    const onSessionExpired = jest.fn();
    const post = jest.fn(async () => {
      throw new TransportError('unauthenticated', { correlationId: 'c1' });
    });
    const view = await render(
      <EnrollmentFlow transport={transportFor(post)} onSessionExpired={onSessionExpired} strings={enrollmentStrings} isRTL={false} />,
    );
    await fireEvent.changeText(view.getByLabelText('Invitation code'), 'ABCD1234');
    await fireEvent.press(view.getByRole('button', { name: 'Verify code' }));
    await waitFor(() => expect(onSessionExpired).toHaveBeenCalledTimes(1));
  });
});

describe('RecoveryFlow', () => {
  it('submits recovery and shows no generic error on success', async () => {
    const post = jest.fn(async () => ({ id: 'acct-1' }));
    const view = await render(
      <RecoveryFlow transport={transportFor(post)} onSessionExpired={jest.fn()} accountId="synthetic-account" strings={recoveryStrings} isRTL={false} />,
    );
    await fireEvent.changeText(view.getByLabelText('Recovery code'), 'ABCD1234');
    await fireEvent.changeText(view.getByLabelText('Verification detail'), 'facts');
    await fireEvent.press(view.getByRole('button', { name: 'Recover access' }));
    await waitFor(() =>
      expect(post).toHaveBeenCalledWith('/api/v1/patient/access/accounts/recovery/redeem', {
        accountId: 'synthetic-account',
        code: 'ABCD1234',
        factDigest: 'facts',
      }),
    );
    expect(view.queryByText('That code could not be verified.')).toBeNull();
  });

  it('shows generic error on server failure', async () => {
    const post = jest.fn(async () => {
      throw new TransportError('conflict', { correlationId: 'c2' });
    });
    const view = await render(
      <RecoveryFlow transport={transportFor(post)} onSessionExpired={jest.fn()} accountId="synthetic-account" strings={recoveryStrings} isRTL={false} />,
    );
    await fireEvent.changeText(view.getByLabelText('Recovery code'), 'ABCD1234');
    await fireEvent.changeText(view.getByLabelText('Verification detail'), 'facts');
    await fireEvent.press(view.getByRole('button', { name: 'Recover access' }));
    await waitFor(() => expect(view.getByText('That code could not be verified.')).toBeTruthy());
  });

  it('ignores a double submit while pending', async () => {
    let resolvePost!: (value: unknown) => void;
    const post = jest.fn(() => new Promise((resolve) => { resolvePost = resolve; }));
    const view = await render(
      <RecoveryFlow transport={transportFor(post)} onSessionExpired={jest.fn()} accountId="synthetic-account" strings={recoveryStrings} isRTL={false} />,
    );
    await fireEvent.changeText(view.getByLabelText('Recovery code'), 'ABCD1234');
    await fireEvent.changeText(view.getByLabelText('Verification detail'), 'facts');
    await fireEvent.press(view.getByRole('button', { name: 'Recover access' }));
    await fireEvent.press(view.getByRole('button', { name: 'Recover access' }));
    expect(post).toHaveBeenCalledTimes(1);
    resolvePost({ id: 'acct-1' });
    await waitFor(() => expect(post).toHaveBeenCalledTimes(1));
  });

  it('does not resend after a successful recovery', async () => {
    const post = jest.fn(async () => ({ id: 'acct-1' }));
    const view = await render(
      <RecoveryFlow transport={transportFor(post)} onSessionExpired={jest.fn()} accountId="synthetic-account" strings={recoveryStrings} isRTL={false} />,
    );
    await fireEvent.changeText(view.getByLabelText('Recovery code'), 'ABCD1234');
    await fireEvent.changeText(view.getByLabelText('Verification detail'), 'facts');
    await fireEvent.press(view.getByRole('button', { name: 'Recover access' }));
    await waitFor(() => expect(post).toHaveBeenCalledTimes(1));
    await fireEvent.press(view.getByRole('button', { name: 'Recover access' }));
    expect(post).toHaveBeenCalledTimes(1);
  });
});

describe('SupportFlow', () => {
  it('submits a support case and shows the notice', async () => {
    const post = jest.fn(async () => ({ id: 'case-1' }));
    const view = await render(
      <SupportFlow transport={transportFor(post)} onSessionExpired={jest.fn()} patientId="pat-1" strings={supportStrings} isRTL={false} />,
    );
    await fireEvent.press(view.getByRole('radio', { name: 'accessibility' }));
    await fireEvent.changeText(view.getByLabelText('How can we help?'), 'Need help');
    await fireEvent.press(view.getByRole('button', { name: 'Send request' }));
    await waitFor(() => expect(post).toHaveBeenCalledWith('/api/v1/patient/access/cases', {
      patientId: 'pat-1',
      kind: 'accessibility',
      summary: 'Need help',
    }));
    await waitFor(() => expect(view.getByText('Your request was received. The care unit will reply in this app.')).toBeTruthy());
  });

  it('does not submit when no category is selected', async () => {
    const post = jest.fn(async () => ({ id: 'case-1' }));
    const view = await render(
      <SupportFlow transport={transportFor(post)} onSessionExpired={jest.fn()} patientId="pat-1" strings={supportStrings} isRTL={false} />,
    );
    await fireEvent.press(view.getByRole('button', { name: 'Send request' }));
    expect(post).not.toHaveBeenCalled();
  });

  it('keeps notice hidden on non-auth server error', async () => {
    const post = jest.fn(async () => {
      throw new TransportError('server', { correlationId: 'c3' });
    });
    const view = await render(
      <SupportFlow transport={transportFor(post)} onSessionExpired={jest.fn()} patientId="pat-1" strings={supportStrings} isRTL={false} />,
    );
    await fireEvent.press(view.getByRole('radio', { name: 'accessibility' }));
    await fireEvent.changeText(view.getByLabelText('How can we help?'), 'Need help');
    await fireEvent.press(view.getByRole('button', { name: 'Send request' }));
    await waitFor(() => expect(post).toHaveBeenCalledTimes(1));
    expect(view.queryByText('Your request was received. The care unit will reply in this app.')).toBeNull();
  });

  it('ignores a double submit while pending', async () => {
    let resolvePost!: (value: unknown) => void;
    const post = jest.fn(() => new Promise((resolve) => { resolvePost = resolve; }));
    const view = await render(
      <SupportFlow transport={transportFor(post)} onSessionExpired={jest.fn()} patientId="pat-1" strings={supportStrings} isRTL={false} />,
    );
    await fireEvent.press(view.getByRole('radio', { name: 'accessibility' }));
    await fireEvent.changeText(view.getByLabelText('How can we help?'), 'Need help');
    await fireEvent.press(view.getByRole('button', { name: 'Send request' }));
    await fireEvent.press(view.getByRole('button', { name: 'Send request' }));
    expect(post).toHaveBeenCalledTimes(1);
    resolvePost({ id: 'case-1' });
    await waitFor(() => expect(post).toHaveBeenCalledTimes(1));
  });

  it('does not resend after a successful support request', async () => {
    const post = jest.fn(async () => ({ id: 'case-1' }));
    const view = await render(
      <SupportFlow transport={transportFor(post)} onSessionExpired={jest.fn()} patientId="pat-1" strings={supportStrings} isRTL={false} />,
    );
    await fireEvent.press(view.getByRole('radio', { name: 'accessibility' }));
    await fireEvent.changeText(view.getByLabelText('How can we help?'), 'Need help');
    await fireEvent.press(view.getByRole('button', { name: 'Send request' }));
    await waitFor(() => expect(view.getByText('Your request was received. The care unit will reply in this app.')).toBeTruthy());
    await fireEvent.press(view.getByRole('button', { name: 'Send request' }));
    expect(post).toHaveBeenCalledTimes(1);
  });
});

describe('SensitiveChangeFlow', () => {
  it('reports session expiry when reauth fails with 401 and does not submit change', async () => {
    const onSessionExpired = jest.fn();
    const post = jest.fn(async () => {
      throw new TransportError('unauthenticated', { correlationId: 'c4' });
    });
    const view = await render(
      <SensitiveChangeFlow transport={transportFor(post)} onSessionExpired={onSessionExpired} accountId="synthetic-account" action="change_contact" value="synthetic-contact-digest" strings={stepUpStrings} isRTL={false} />,
    );
    await fireEvent.press(view.getByRole('button', { name: 'Confirm' }));
    await waitFor(() => expect(onSessionExpired).toHaveBeenCalledTimes(1));
    expect(post).toHaveBeenCalledTimes(1);
    expect(post).toHaveBeenCalledWith('/api/v1/patient/access/reauth?purpose=change_contact');
  });

  it('reports session expiry when sensitive change fails with 401', async () => {
    const onSessionExpired = jest.fn();
    const post = jest.fn(async (_path: string) => ({ token: 'tok-1' }));
    post.mockResolvedValueOnce({ token: 'tok-1' });
    post.mockRejectedValueOnce(new TransportError('unauthenticated', { correlationId: 'c5' }));
    const view = await render(
      <SensitiveChangeFlow transport={transportFor(post)} onSessionExpired={onSessionExpired} accountId="synthetic-account" action="unlink_chart" value="chart-1" strings={stepUpStrings} isRTL={false} />,
    );
    await fireEvent.press(view.getByRole('button', { name: 'Confirm' }));
    await waitFor(() => expect(onSessionExpired).toHaveBeenCalledTimes(1));
    expect(post).toHaveBeenCalledTimes(2);
  });

  it('shows an error on non-auth failure', async () => {
    const post = jest.fn(async () => {
      throw new TransportError('server', { correlationId: 'c6' });
    });
    const view = await render(
      <SensitiveChangeFlow transport={transportFor(post)} onSessionExpired={jest.fn()} accountId="synthetic-account" action="change_contact" value="synthetic-contact-digest" strings={stepUpStrings} isRTL={false} />,
    );
    await fireEvent.press(view.getByRole('button', { name: 'Confirm' }));
    await waitFor(() => expect(view.getByTestId('sensitive-change-error')).toBeTruthy());
  });

  it('ignores a double confirm while pending', async () => {
    let resolveReauth!: (value: unknown) => void;
    const post = jest.fn();
    (post as unknown as { mockImplementationOnce: (fn: () => Promise<unknown>) => unknown }).mockImplementationOnce(
      () => new Promise((resolve) => { resolveReauth = resolve; }),
    );
    (post as unknown as { mockResolvedValueOnce: (value: unknown) => unknown }).mockResolvedValueOnce({ id: 'acct-1' });
    const view = await render(
      <SensitiveChangeFlow transport={transportFor(post)} onSessionExpired={jest.fn()} accountId="synthetic-account" action="change_contact" value="synthetic-contact-digest" strings={stepUpStrings} isRTL={false} />,
    );
    await fireEvent.press(view.getByRole('button', { name: 'Confirm' }));
    await fireEvent.press(view.getByRole('button', { name: 'Confirm' }));
    expect(post).toHaveBeenCalledTimes(1);
    resolveReauth({ token: 'tok-1' });
    await waitFor(() => expect(post).toHaveBeenCalledTimes(2));
  });

  it('does not resend after a successful sensitive change', async () => {
    const post = jest.fn(async (_path: string) => ({ token: 'tok-1', id: 'acct-1' }));
    const view = await render(
      <SensitiveChangeFlow transport={transportFor(post)} onSessionExpired={jest.fn()} accountId="synthetic-account" action="change_contact" value="synthetic-contact-digest" strings={stepUpStrings} isRTL={false} />,
    );
    await fireEvent.press(view.getByRole('button', { name: 'Confirm' }));
    await waitFor(() => expect(view.getByTestId('sensitive-change-success')).toBeTruthy());
    expect(post).toHaveBeenCalledTimes(2);
    await fireEvent.press(view.getByRole('button', { name: 'Confirm' }));
    expect(post).toHaveBeenCalledTimes(2);
  });

  it('renders localized sensitive-change outcomes (Arabic)', async () => {
    const arabicStrings = {
      ...stepUpStrings,
      confirm: 'تأكيد',
      cancel: 'إلغاء',
      success: 'تم تأكيد التغيير.',
      error: 'تعذّر إتمام هذا التغيير. يُرجى المحاولة مرة أخرى.',
    };
    const post = jest.fn(async (_path: string) => ({ token: 'tok-1', id: 'acct-1' }));
    const view = await render(
      <SensitiveChangeFlow transport={transportFor(post)} onSessionExpired={jest.fn()} accountId="synthetic-account" action="change_contact" value="synthetic-contact-digest" strings={arabicStrings} isRTL={true} />,
    );
    await fireEvent.press(view.getByRole('button', { name: 'تأكيد' }));
    await waitFor(() => expect(view.getByText('تم تأكيد التغيير.')).toBeTruthy());
    expect(view.queryByText('done')).toBeNull();
  });
});
