import type { ReactElement } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { ActiveOrganizationProvider } from '../../api/activeOrganization';
import type { RequestDescriptor } from '../../api/client';
import { TransportError, send } from '../../api/transport';
import type * as TransportModule from '../../api/transport';
import { stateViewText } from '../../components/stateViewMessages';
import { I18nProvider } from '../../i18n/I18nProvider';
import type { Locale } from '../../i18n/messages';
import { ThemeProvider } from '../../theme/ThemeProvider';
import { adminText } from './messages';
import { alphaOrganizationId } from './fixtures';
import { AuditPage } from './AuditPage';
import { must } from '../../../tests/must';

vi.mock('../../api/transport', async (importOriginal) => {
  const actual = await importOriginal<typeof TransportModule>();
  return { ...actual, send: vi.fn() };
});

const sendMock = vi.mocked(send);

/** Long Arabic/mixed-script value that exercises wrapping without truncation. */
const longArabicMixed =
  'سجل-تدقيق-طويل-جداً-مع-نص-English-123-وترقيم-٠١٢-وبيانات-مختلطة-'.repeat(4);

function event(overrides: Record<string, unknown> = {}) {
  return {
    id: 'audit-edge-1',
    occurredAt: '2026-03-08T06:30:00Z',
    actorId: 'synthetic.actor',
    action: 'CONFIG_CREATE',
    resourceType: 'configuration',
    resourceId: 'cfg-1',
    purpose: 'Synthetic configuration review',
    scope: 'facility:MAIN',
    correlationId: 'synthetic-corr',
    outcome: 'SUCCESS',
    seq: 3,
    ...overrides,
  };
}

function page(events: Record<string, unknown>[] = [event()], nextCursor: string | null = null) {
  return { events, nextCursor };
}

function descriptorAt(call: number): RequestDescriptor {
  return must(sendMock.mock.calls[call])[0];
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

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((res) => {
    resolve = res;
  });
  return { promise, resolve };
}

function fillFilters(overrides: Partial<Record<string, string>> = {}) {
  const values = {
    action: 'CONFIG_CREATE',
    outcome: 'DENIED',
    resourceType: 'configuration',
    from: '2026-03-01T00:00:00Z',
    to: '2026-03-08T00:00:00Z',
    ...overrides,
  };
  fireEvent.change(screen.getByLabelText(adminText('en', 'auditActionFilter')), {
    target: { value: values.action },
  });
  fireEvent.change(screen.getByLabelText(adminText('en', 'auditOutcomeFilter')), {
    target: { value: values.outcome },
  });
  fireEvent.change(screen.getByLabelText(adminText('en', 'auditResourceFilter')), {
    target: { value: values.resourceType },
  });
  fireEvent.change(screen.getByLabelText(adminText('en', 'auditFrom')), {
    target: { value: values.from },
  });
  fireEvent.change(screen.getByLabelText(adminText('en', 'auditTo')), {
    target: { value: values.to },
  });
  fireEvent.click(screen.getByRole('button', { name: adminText('en', 'auditApplyFilters') }));
}

beforeEach(() => {
  sendMock.mockReset();
});

describe('AuditPage edge cases (WEB-09, UX-01)', () => {
  it('renders long Arabic/mixed-script values in every visible audit field and accepts mixed-script filters', async () => {
    sendMock.mockResolvedValueOnce(
      page([
        event({
          actorId: `actor-${longArabicMixed}`,
          action: `ACTION-${longArabicMixed}`,
          resourceType: 'configuration',
          resourceId: `resource-${longArabicMixed}`,
          purpose: `purpose-${longArabicMixed}`,
          scope: `scope-${longArabicMixed}`,
          correlationId: `corr-${longArabicMixed}`,
          outcome: 'SUCCESS',
        }),
      ]),
    );
    sendMock.mockResolvedValueOnce(page([]));

    wrap(<AuditPage />);

    // Every rendered event field shows the long mixed-script value (no truncation/drop).
    expect(await screen.findByText(`actor-${longArabicMixed}`)).toBeTruthy();
    expect(screen.getByText(`purpose-${longArabicMixed}`)).toBeTruthy();
    expect(screen.getByText(`scope-${longArabicMixed}`)).toBeTruthy();
    expect(screen.getByText(`corr-${longArabicMixed}`)).toBeTruthy();
    expect(screen.getByText(`ACTION-${longArabicMixed}`)).toBeTruthy();
    expect(screen.getByText(`resource-${longArabicMixed}`)).toBeTruthy();

    // Filters accept long/mixed-script input and submit it as typed (synthetic, no real data).
    fillFilters({
      action: `ACTION-${longArabicMixed}`,
      outcome: 'DENIED-مرفوض',
      resourceType: `نوع-${longArabicMixed}`,
      from: '2026-03-01T00:00:00Z',
      to: '2026-03-08T00:00:00Z',
    });

    await waitFor(() => expect(sendMock).toHaveBeenCalledTimes(2));
    expect(descriptorAt(1).url).toContain(encodeURIComponent(`ACTION-${longArabicMixed}`));
    expect(descriptorAt(1).url).toContain(encodeURIComponent('DENIED-مرفوض'));
    expect(descriptorAt(1).url).toContain(encodeURIComponent(`نوع-${longArabicMixed}`));
  });

  it('keeps the audit page usable under RTL with Arabic locale (layout direction and controls present)', async () => {
    sendMock.mockResolvedValueOnce(
      page([
        event({
          purpose: 'مراجعة تكوين اصطناعية طويلة',
          action: 'CONFIG_CREATE',
          actorId: 'synthetic.actor',
        }),
      ]),
    );

    wrap(<AuditPage />, alphaOrganizationId, 'ar');

    expect(document.documentElement.dir).toBe('rtl');
    expect(await screen.findByRole('table', { name: adminText('ar', 'auditEvents') })).toBeTruthy();
    expect(screen.getByRole('button', { name: adminText('ar', 'auditApplyFilters') })).toBeTruthy();
    expect(screen.getByRole('button', { name: adminText('ar', 'auditClearFilters') })).toBeTruthy();
    expect(screen.getByLabelText(adminText('ar', 'auditActionFilter'))).toBeTruthy();
    expect(screen.getByText('مراجعة تكوين اصطناعية طويلة')).toBeTruthy();
  });

  it('sends one request when submit is clicked twice with the same filters (deduped by request key)', async () => {
    sendMock.mockResolvedValue(page());
    wrap(<AuditPage />);
    await screen.findByText('Synthetic configuration review');
    expect(sendMock).toHaveBeenCalledTimes(1);

    // Fill once, then click submit twice before/around the same filter state.
    fireEvent.change(screen.getByLabelText(adminText('en', 'auditActionFilter')), {
      target: { value: 'CONFIG_CREATE' },
    });
    fireEvent.change(screen.getByLabelText(adminText('en', 'auditOutcomeFilter')), {
      target: { value: 'DENIED' },
    });
    fireEvent.change(screen.getByLabelText(adminText('en', 'auditResourceFilter')), {
      target: { value: 'configuration' },
    });
    fireEvent.change(screen.getByLabelText(adminText('en', 'auditFrom')), {
      target: { value: '2026-03-01T00:00:00Z' },
    });
    fireEvent.change(screen.getByLabelText(adminText('en', 'auditTo')), {
      target: { value: '2026-03-08T00:00:00Z' },
    });

    const submit = screen.getByRole('button', { name: adminText('en', 'auditApplyFilters') });
    fireEvent.click(submit);
    fireEvent.click(submit);

    await waitFor(() => expect(sendMock).toHaveBeenCalledTimes(2));
    // Exactly one follow-up query for the same filter set (initial load + one filter apply).
    expect(sendMock).toHaveBeenCalledTimes(2);
    expect(descriptorAt(1).url).toBe(
      '/api/v1/audit-events?action=CONFIG_CREATE&outcome=DENIED&resourceType=configuration' +
        '&from=2026-03-01T00%3A00%3A00Z&to=2026-03-08T00%3A00%3A00Z',
    );
  });

  it('ignores a response that resolves after unmount (no state update, no console error)', async () => {
    const pending = deferred<ReturnType<typeof page>>();
    sendMock.mockReturnValueOnce(pending.promise);
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => undefined);

    const view = wrap(<AuditPage />);
    expect(screen.getByRole('heading', { name: stateViewText('en', 'loading') })).toBeTruthy();

    view.unmount();
    pending.resolve(page([event({ purpose: 'late response' })]));

    // Flush microtasks so a bad state update would surface.
    await Promise.resolve();
    await Promise.resolve();
    await new Promise((resolve) => setTimeout(resolve, 0));

    const warnings = consoleError.mock.calls.filter((args) =>
      args.some((value) => {
        const text = String(value);
        return text.includes('not wrapped in act') || text.toLowerCase().includes('unmounted');
      }),
    );
    expect(warnings).toEqual([]);
    expect(consoleError).not.toHaveBeenCalled();
    consoleError.mockRestore();
  });
});

describe('AuditPage transport error states (WEB-09)', () => {
  it.each([
    ['session-expired', 'sessionExpired'],
    ['forbidden', 'forbidden'],
    ['conflict', 'conflict'],
    ['server', 'error'],
  ] as const)(
    'shows the %s state with words (not colour-only) for status-mapped failure',
    async (kind, messageKey) => {
      sendMock.mockRejectedValueOnce(transportFailure(kind));
      wrap(<AuditPage />);

      const heading = await screen.findByRole('heading', { name: stateViewText('en', messageKey) });
      expect(heading).toBeTruthy();

      // The blocking state is announced as an alert (semantic, not colour-only).
      expect(screen.getByRole('alert')).toBeTruthy();

      // Detail text gives a worded explanation (where the view defines one).
      if (messageKey === 'sessionExpired') {
        expect(screen.getByText(stateViewText('en', 'sessionExpiredDetail'))).toBeTruthy();
      }
      if (messageKey === 'forbidden') {
        expect(screen.getByText(stateViewText('en', 'forbiddenDetail'))).toBeTruthy();
      }
      if (messageKey === 'conflict') {
        expect(screen.getByText(stateViewText('en', 'conflictDetail'))).toBeTruthy();
      }
      if (messageKey === 'error') {
        expect(screen.getByText(stateViewText('en', 'errorDetail'))).toBeTruthy();
        expect(screen.getByText(/corr-server/)).toBeTruthy();
      }
    },
  );
});
