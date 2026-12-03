import type { ReactElement } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { ActiveOrganizationProvider } from '../../src/api/activeOrganization';
import { send } from '../../src/api/transport';
import type * as TransportModule from '../../src/api/transport';
import { I18nProvider } from '../../src/i18n/I18nProvider';
import { ThemeProvider } from '../../src/theme/ThemeProvider';
import { SchedulingPage } from '../../src/features/scheduling/SchedulingPage';
import type {
  AppointmentPageResponse,
  AppointmentViewResponse,
} from '../../src/features/scheduling/api';
import { schedulingText } from '../../src/features/scheduling/messages';

vi.mock('../../src/api/transport', async (importOriginal) => {
  const actual = await importOriginal<typeof TransportModule>();
  return { ...actual, send: vi.fn() };
});

const sendMock = vi.mocked(send);

function apiView(
  overrides: Partial<AppointmentViewResponse['appointment']> = {},
): AppointmentViewResponse {
  return {
    appointment: {
      id: 'apt-001',
      version: 3,
      patientId: 'patient-001',
      facilityCode: 'MAIN',
      clinicianCode: 'clinician-7',
      roomCode: null,
      visitType: 'follow-up',
      startsAt: '2026-03-09T09:00:00Z',
      endsAt: '2026-03-09T09:30:00Z',
      state: 'booked',
      seriesId: null,
      expiresAt: null,
      overrideReason: null,
      ...overrides,
    },
    history: [],
  };
}

function pageResponse(
  items: readonly AppointmentViewResponse[] = [apiView()],
  nextCursor: string | null = null,
): AppointmentPageResponse {
  return { items, nextCursor };
}

function schedulingPageElement(
  ui: ReactElement,
  organizationId = 'org-a',
  locale: 'en' | 'ar' = 'en',
) {
  return (
    <ThemeProvider>
      <I18nProvider initialLocale={locale}>
        <ActiveOrganizationProvider value={{ organizationId }}>{ui}</ActiveOrganizationProvider>
      </I18nProvider>
    </ThemeProvider>
  );
}

function resolveSchedulingRequests(page: AppointmentPageResponse = pageResponse()): void {
  sendMock.mockImplementation(() => Promise.resolve(page));
}

/** Focusable elements in DOM order, matching the browser tab sequence. */
function tabbables(container: HTMLElement): HTMLElement[] {
  const selector = [
    'a[href]',
    'button:not([disabled])',
    'input:not([disabled])',
    'select:not([disabled])',
    'textarea:not([disabled])',
    '[tabindex]:not([tabindex="-1"])',
  ].join(', ');
  return Array.from(container.querySelectorAll<HTMLElement>(selector)).filter((element) => {
    if (element.getAttribute('aria-hidden') === 'true') {
      return false;
    }
    const style = element.style;
    return style.display !== 'none' && style.visibility !== 'hidden';
  });
}

/** Simulates a Tab keypress by moving focus in DOM order, since jsdom does not. */
function pressTab(container: HTMLElement, shift = false): HTMLElement | null {
  const ordered = tabbables(container);
  if (ordered.length === 0) {
    return null;
  }
  const active = document.activeElement as HTMLElement | null;
  const currentIndex = active ? ordered.indexOf(active) : -1;
  const nextIndex = shift
    ? currentIndex <= 0
      ? ordered.length - 1
      : currentIndex - 1
    : currentIndex >= ordered.length - 1
      ? 0
      : currentIndex + 1;
  const next = ordered[nextIndex];
  if (next) {
    next.focus();
    fireEvent.keyDown(next, { key: 'Tab', shiftKey: shift, bubbles: true });
  }
  return next ?? null;
}

/**
 * Asserts a present, non-suppressed inline outline focus indicator as a jsdom
 * heuristic. jsdom does not apply stylesheet :focus-visible, so this verifies
 * the focused element is active and does not suppress its outline inline; it is
 * not proof of browser-native :focus-visible styling.
 */
function expectFocusVisible(element: HTMLElement): void {
  expect(document.activeElement).toBe(element);
  const outline = element.style.outline;
  const outlineStyle = element.style.outlineStyle;
  const outlineWidth = element.style.outlineWidth;
  const hasSuppressedOutline =
    outline === 'none' ||
    outlineStyle === 'none' ||
    outlineWidth === '0' ||
    outlineWidth === '0px' ||
    /^0(?:px)?(?=\s|$)/.test(outline.trim());
  expect(hasSuppressedOutline).toBe(false);
}

/**
 * Activates a control with keyboard events. jsdom does not synthesize button
 * click from Enter/Space, so this helper dispatches the keyboard event and
 * falls back to the browser's native click behavior for button elements.
 */
function activateByKeyboard(element: HTMLElement, key: 'Enter' | ' '): void {
  fireEvent.keyDown(element, { key, bubbles: true });
  fireEvent.keyUp(element, { key, bubbles: true });
  if (element.tagName === 'BUTTON') {
    fireEvent.click(element);
  }
}

beforeEach(() => {
  sendMock.mockReset();
});

describe('SchedulingPage keyboard-only and focus order (WEB-09, UX-01)', () => {
  it('reaches every scheduling control by Tab in DOM order with visible focus and no trap', async () => {
    // Default jsdom has no matchMedia, so useBreakpoint falls back to expanded.
    // The compact worklist scroll region (tabIndex=0) is not rendered in this
    // mode; tabbables() includes [tabindex]:not([tabindex="-1"]) so it would be
    // covered naturally if present. No dialog/Escape exists in scheduling src.
    resolveSchedulingRequests();
    const view = render(
      schedulingPageElement(<SchedulingPage anchorCivilDate="2026-03-09" />),
    );

    await screen.findByRole('table', { name: schedulingText('en', 'appointments') });
    const container = view.container;
    const controls = tabbables(container);
    expect(controls.length).toBeGreaterThan(0);

    controls[0]?.focus();
    for (const control of controls) {
      expect(document.activeElement).toBe(control);
      expectFocusVisible(control);
      pressTab(container);
    }

    // Tab wraps through the same control set with no trap: each full cycle
    // visits every rendered control once in DOM order.
    expect(document.activeElement).toBe(controls[0]);
    for (let step = 0; step < controls.length; step += 1) {
      pressTab(container);
      const expected = controls[(step + 1) % controls.length];
      expect(expected).toBeDefined();
      expect(document.activeElement).toBe(expected);
    }
  });

  // "Enter or Space activates buttons" (WEB-09): New booking is used as the
  // representative safe button because it has no API side effect and moves focus
  // to the booking form deterministically; other rendered buttons trigger refetches
  // or state changes not suited to this focused keyboard activation assertion.
  it('activates the New booking button with Enter and moves focus to the booking form', async () => {
    resolveSchedulingRequests();
    render(schedulingPageElement(<SchedulingPage anchorCivilDate="2026-03-09" />));

    await screen.findByRole('table', { name: schedulingText('en', 'appointments') });
    const newBooking = screen.getByRole('button', { name: schedulingText('en', 'newBooking') });
    newBooking.focus();
    expectFocusVisible(newBooking);
    activateByKeyboard(newBooking, 'Enter');

    await waitFor(() =>
      expect(document.activeElement).toBe(screen.getByLabelText(schedulingText('en', 'facilityCode'))),
    );
    expect(sendMock).toHaveBeenCalledTimes(1);
  });

  it('activates the New booking button with Space and moves focus to the booking form', async () => {
    resolveSchedulingRequests();
    render(schedulingPageElement(<SchedulingPage anchorCivilDate="2026-03-09" />));

    await screen.findByRole('table', { name: schedulingText('en', 'appointments') });
    const newBooking = screen.getByRole('button', { name: schedulingText('en', 'newBooking') });
    newBooking.focus();
    expectFocusVisible(newBooking);
    activateByKeyboard(newBooking, ' ');

    await waitFor(() =>
      expect(document.activeElement).toBe(screen.getByLabelText(schedulingText('en', 'facilityCode'))),
    );
    expect(sendMock).toHaveBeenCalledTimes(1);
  });
});
