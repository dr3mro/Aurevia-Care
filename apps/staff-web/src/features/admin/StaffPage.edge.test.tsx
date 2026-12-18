import type { ReactElement } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { ActiveOrganizationProvider } from '../../api/activeOrganization';
import { TransportError, send } from '../../api/transport';
import type * as TransportModule from '../../api/transport';
import { stateViewText } from '../../components/stateViewMessages';
import { I18nProvider } from '../../i18n/I18nProvider';
import type { Locale } from '../../i18n/messages';
import { ThemeProvider } from '../../theme/ThemeProvider';
import type { StaffPageResponse } from './api';
import { alphaOrganizationId } from './fixtures';
import { StaffPage } from './StaffPage';

vi.mock('../../api/transport', async (importOriginal) => {
  const actual = await importOriginal<typeof TransportModule>();
  return { ...actual, send: vi.fn() };
});

const sendMock = vi.mocked(send);

function staffPage(
  items: StaffPageResponse['items'] = [],
  nextCursor: string | null = null,
): StaffPageResponse {
  return { items, nextCursor };
}

function member(
  overrides: Partial<StaffPageResponse['items'][number]> = {},
): StaffPageResponse['items'][number] {
  return {
    subject: 'synthetic.reception',
    displayName: 'Synthetic Reception',
    status: 'active',
    roles: ['reception'],
    ...overrides,
  };
}


function element(ui: ReactElement, organizationId: string, locale: Locale = 'en') {
  return (
    <ThemeProvider>
      <I18nProvider initialLocale={locale}>
        <ActiveOrganizationProvider value={{ organizationId }}>{ui}</ActiveOrganizationProvider>
      </I18nProvider>
    </ThemeProvider>
  );
}

function wrap(ui: ReactElement, organizationId = alphaOrganizationId, locale: Locale = 'en') {
  return render(element(ui, organizationId, locale));
}

function transportFailure(kind: ConstructorParameters<typeof TransportError>[0], code?: string) {
  return new TransportError(kind, {
    correlationId: `corr-${kind}`,
    code,
    retryAfterSeconds: undefined,
  });
}

function fillInviteForm() {
  fireEvent.change(screen.getByLabelText('Staff subject'), {
    target: { value: 'synthetic.auditor' },
  });
  fireEvent.change(screen.getByLabelText('Display name'), {
    target: { value: 'Synthetic Auditor' },
  });
  fireEvent.change(screen.getByLabelText('Bounded role'), { target: { value: 'privacy_auditor' } });
}

function openConfirmation() {
  fireEvent.click(screen.getByRole('button', { name: 'Deactivate' }));
  return screen.getByRole('dialog', { name: 'Deactivate Synthetic Reception?' });
}

beforeEach(() => {
  sendMock.mockReset();
});

describe('StaffPage edge cases (START-210)', () => {
  it('renders long mixed-script values and Arabic admin labels under RTL', async () => {
    const longName =
      'موظف استقبال طويل الاسم جداً مع نص Latin مختلط 1234567890 '.repeat(3).trim();
    const longSubject = 'synthetic.long.subject.with-many-segments-0123456789-abcdef';
    const longRole = 'reception_tenant_admin_privacy_auditor_long_role_label';
    sendMock.mockResolvedValueOnce(
      staffPage([
        member({
          subject: longSubject,
          displayName: longName,
          status: 'active',
          roles: [longRole],
        }),
      ]),
    );

    wrap(<StaffPage />, alphaOrganizationId, 'ar');

    expect(document.documentElement.dir).toBe('rtl');
    expect(await screen.findByRole('table', { name: 'إدارة الموظفين' })).toBeTruthy();
    expect(await screen.findByText(longName)).toBeTruthy();
    expect(screen.getByText(longSubject)).toBeTruthy();
    expect(screen.getByText(longRole)).toBeTruthy();
    // Arabic labels render (worded, not icon-only).
    expect(screen.getByRole('columnheader', { name: 'معرّف الموظف' })).toBeTruthy();
    expect(screen.getByRole('columnheader', { name: 'الاسم المعروض' })).toBeTruthy();
  });

  it('retains long Arabic and Latin text in every invite field', async () => {
    sendMock.mockResolvedValueOnce(staffPage([member()]));
    wrap(<StaffPage />);
    await screen.findByText('Synthetic Reception');

    const longSubject = 'موضوع-عربي-طويل-جداً-مع-latin-'.repeat(4);
    const longName = 'اسم عربي طويل جداً مع English text and 12345 '.repeat(5).trim();
    const longRole = 'دور-طويل-very-long-role-name-'.repeat(6);

    fireEvent.change(screen.getByLabelText('Staff subject'), {
      target: { value: longSubject },
    });
    fireEvent.change(screen.getByLabelText('Display name'), {
      target: { value: longName },
    });
    fireEvent.change(screen.getByLabelText('Bounded role'), {
      target: { value: longRole },
    });

    expect(screen.getByLabelText<HTMLInputElement>('Staff subject').value).toBe(longSubject);
    expect(screen.getByLabelText<HTMLInputElement>('Display name').value).toBe(longName);
    expect(screen.getByLabelText<HTMLInputElement>('Bounded role').value).toBe(longRole);
  });

  it('retains a long Arabic reason in the deactivation dialog and shows it after success', async () => {
    sendMock.mockResolvedValue(staffPage([member()]));
    wrap(<StaffPage />);
    await screen.findByText('Synthetic Reception');

    const longReason =
      'سبب إيقاف طويل جداً يتضمن نصاً عربياً وEnglish mixed 12345 '.repeat(4).trim();
    const dialog = openConfirmation();
    const reasonInput = within(dialog).getByLabelText('Reason for deactivation');
    fireEvent.change(reasonInput, { target: { value: longReason } });
    expect((reasonInput as HTMLInputElement).value).toBe(longReason);

    fireEvent.click(within(dialog).getByRole('button', { name: 'Deactivate' }));

    const status = await screen.findByTestId('staff-deactivation-status');
    expect(status.textContent).toContain(longReason);
    expect(status.textContent).toContain('Synthetic Reception');
  });

});

describe('StaffPage edge cases (START-210): error states', () => {
  it('shows session-expired words on 401 list response', async () => {
    sendMock.mockRejectedValueOnce(transportFailure('session-expired'));

    wrap(<StaffPage />);

    expect(await screen.findByText(stateViewText('en', 'sessionExpired'))).toBeTruthy();
    expect(screen.getByText(stateViewText('en', 'sessionExpiredDetail'))).toBeTruthy();
    expect(screen.getByRole('button', { name: stateViewText('en', 'signIn') })).toBeTruthy();
  });

  it('shows forbidden words on 403 invite response', async () => {
    sendMock.mockResolvedValueOnce(staffPage([member()]));
    wrap(<StaffPage />);
    await screen.findByText('Synthetic Reception');
    fillInviteForm();
    sendMock.mockRejectedValueOnce(transportFailure('forbidden'));

    fireEvent.click(screen.getByRole('button', { name: 'Invite staff' }));

    const alert = await screen.findByTestId('staff-command-error');
    expect(within(alert).getByText(stateViewText('en', 'forbidden'))).toBeTruthy();
    expect(within(alert).getByText(stateViewText('en', 'forbiddenDetail'))).toBeTruthy();
  });

  it('shows conflict words on 409 invite and keeps the typed form', async () => {
    sendMock.mockResolvedValueOnce(staffPage([member()]));
    wrap(<StaffPage />);
    await screen.findByText('Synthetic Reception');
    fillInviteForm();
    sendMock.mockRejectedValueOnce(transportFailure('conflict'));

    fireEvent.click(screen.getByRole('button', { name: 'Invite staff' }));

    const alert = await screen.findByTestId('staff-command-error');
    expect(within(alert).getByText(stateViewText('en', 'conflict'))).toBeTruthy();
    expect(within(alert).getByText(stateViewText('en', 'conflictDetail'))).toBeTruthy();
    // Typed work is preserved.
    expect(screen.getByLabelText<HTMLInputElement>('Staff subject').value).toBe(
      'synthetic.auditor',
    );
    expect(screen.getByLabelText<HTMLInputElement>('Display name').value).toBe(
      'Synthetic Auditor',
    );
    expect(screen.getByLabelText<HTMLInputElement>('Bounded role').value).toBe('privacy_auditor');
  });

  it('shows server error words and correlation id on 500 invite response', async () => {
    sendMock.mockResolvedValueOnce(staffPage([member()]));
    wrap(<StaffPage />);
    await screen.findByText('Synthetic Reception');
    fillInviteForm();
    sendMock.mockRejectedValueOnce(transportFailure('server'));

    fireEvent.click(screen.getByRole('button', { name: 'Invite staff' }));

    const alert = await screen.findByTestId('staff-command-error');
    expect(within(alert).getByText(stateViewText('en', 'error'))).toBeTruthy();
    expect(within(alert).getByText(stateViewText('en', 'errorDetail'))).toBeTruthy();
    expect(within(alert).getByText('corr-server')).toBeTruthy();
  });

  it('shows session-expired words on 401 invite response and keeps the typed form', async () => {
    sendMock.mockResolvedValueOnce(staffPage([member()]));
    wrap(<StaffPage />);
    await screen.findByText('Synthetic Reception');
    fillInviteForm();
    sendMock.mockRejectedValueOnce(transportFailure('session-expired'));

    fireEvent.click(screen.getByRole('button', { name: 'Invite staff' }));

    const alert = await screen.findByTestId('staff-command-error');
    expect(within(alert).getByText(stateViewText('en', 'sessionExpired'))).toBeTruthy();
    expect(within(alert).getByText(stateViewText('en', 'sessionExpiredDetail'))).toBeTruthy();
    expect(screen.getByLabelText<HTMLInputElement>('Staff subject').value).toBe(
      'synthetic.auditor',
    );
    expect(screen.getByLabelText<HTMLInputElement>('Display name').value).toBe(
      'Synthetic Auditor',
    );
    expect(screen.getByLabelText<HTMLInputElement>('Bounded role').value).toBe('privacy_auditor');
  });

  it('shows session-expired words on 401 deactivate response and keeps the dialog', async () => {
    sendMock.mockResolvedValue(staffPage([member()]));
    wrap(<StaffPage />);
    await screen.findByText('Synthetic Reception');

    const dialog = openConfirmation();
    fireEvent.change(within(dialog).getByLabelText('Reason for deactivation'), {
      target: { value: 'Synthetic offboarding' },
    });
    sendMock.mockRejectedValueOnce(transportFailure('session-expired'));
    fireEvent.click(within(dialog).getByRole('button', { name: 'Deactivate' }));

    expect(await screen.findByText(stateViewText('en', 'sessionExpired'))).toBeTruthy();
    expect(screen.getByText(stateViewText('en', 'sessionExpiredDetail'))).toBeTruthy();
    expect(screen.getByRole('dialog')).toBeTruthy();
    expect(screen.getByLabelText<HTMLInputElement>('Reason for deactivation').value).toBe(
      'Synthetic offboarding',
    );
  });

  it('shows conflict words on 409 deactivate response and keeps the typed reason', async () => {
    sendMock.mockResolvedValue(staffPage([member()]));
    wrap(<StaffPage />);
    await screen.findByText('Synthetic Reception');

    const dialog = openConfirmation();
    const reason = 'سبب الرفض عربي conflict reason';
    fireEvent.change(within(dialog).getByLabelText('Reason for deactivation'), {
      target: { value: reason },
    });
    sendMock.mockRejectedValueOnce(transportFailure('conflict'));
    fireEvent.click(within(dialog).getByRole('button', { name: 'Deactivate' }));

    expect(await screen.findByText(stateViewText('en', 'conflict'))).toBeTruthy();
    expect(screen.getByText(stateViewText('en', 'conflictDetail'))).toBeTruthy();
    expect(screen.getByRole('dialog')).toBeTruthy();
    expect(
      screen.getByLabelText<HTMLInputElement>('Reason for deactivation').value,
    ).toBe(reason);
  });

  it('shows server error words and correlation id on 500 deactivate response', async () => {
    sendMock.mockResolvedValue(staffPage([member()]));
    wrap(<StaffPage />);
    await screen.findByText('Synthetic Reception');

    const dialog = openConfirmation();
    fireEvent.change(within(dialog).getByLabelText('Reason for deactivation'), {
      target: { value: 'Synthetic offboarding' },
    });
    sendMock.mockRejectedValueOnce(transportFailure('server'));
    fireEvent.click(within(dialog).getByRole('button', { name: 'Deactivate' }));

    expect(await screen.findByText(stateViewText('en', 'error'))).toBeTruthy();
    expect(screen.getByText(stateViewText('en', 'errorDetail'))).toBeTruthy();
    expect(screen.getByText('corr-server')).toBeTruthy();
    expect(screen.getByRole('dialog')).toBeTruthy();
  });
});
