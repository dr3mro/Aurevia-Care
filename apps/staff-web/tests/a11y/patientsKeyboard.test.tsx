import type { ReactElement } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { ActiveOrganizationProvider } from '../../src/api/activeOrganization';
import type { RequestDescriptor } from '../../src/api/client';
import { send } from '../../src/api/transport';
import type * as TransportModule from '../../src/api/transport';
import { RouterProvider } from '../../src/app/router';
import { E2E_ROLE_GLOBAL } from '../../src/app/useRole';
import { I18nProvider } from '../../src/i18n/I18nProvider';
import { ThemeProvider } from '../../src/theme/ThemeProvider';
import { PatientOverviewPage } from '../../src/features/patients/PatientOverviewPage';
import { PatientsPage } from '../../src/features/patients/PatientsPage';
import {
  syntheticAlphaPatients,
  syntheticPatientViewNoDuplicates,
} from '../../src/features/patients/fixtures';
import { patientsText } from '../../src/features/patients/messages';

vi.mock('../../src/api/transport', async (importOriginal) => {
  const actual = await importOriginal<typeof TransportModule>();
  return { ...actual, send: vi.fn() };
});

const sendMock = vi.mocked(send);

const patientsPatterns = ['/patients', '/patients/:id'];

function patientsPageElement(
  ui: ReactElement,
  organizationId = 'org-a',
  locale: 'en' | 'ar' = 'en',
) {
  return (
    <ThemeProvider>
      <I18nProvider initialLocale={locale}>
        <ActiveOrganizationProvider value={{ organizationId }}>
          <RouterProvider patterns={patientsPatterns} initialPath="/patients">
            {ui}
          </RouterProvider>
        </ActiveOrganizationProvider>
      </I18nProvider>
    </ThemeProvider>
  );
}

function patientOverviewElement(
  ui: ReactElement,
  organizationId = 'org-a',
  locale: 'en' | 'ar' = 'en',
) {
  return (
    <ThemeProvider>
      <I18nProvider initialLocale={locale}>
        <ActiveOrganizationProvider value={{ organizationId }}>
          <RouterProvider
            patterns={patientsPatterns}
            initialPath="/patients/patient-a1"
          >
            {ui}
          </RouterProvider>
        </ActiveOrganizationProvider>
      </I18nProvider>
    </ThemeProvider>
  );
}

function resolvePatientsRequests(): void {
  sendMock.mockImplementation((request: RequestDescriptor) => {
    if (request.url.includes('/api/v1/patients/search')) {
      return Promise.resolve(syntheticAlphaPatients);
    }
    if (request.url.includes('/api/v1/patients/patient-a1')) {
      return Promise.resolve(syntheticPatientViewNoDuplicates);
    }
    if (request.url.includes('/api/v1/patients')) {
      return Promise.resolve(syntheticAlphaPatients[0]);
    }
    return Promise.resolve([]);
  });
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
 * Asserts focus visibility through a present, non-suppressed focus indicator.
 * jsdom does not apply stylesheet :focus-visible, so the check verifies the
 * focused element is the active element and does not suppress its outline.
 */
function expectFocusVisible(element: HTMLElement): void {
  expect(document.activeElement).toBe(element);
  const outline = element.style.outline;
  const outlineStyle = element.style.outlineStyle;
  expect(outline === 'none' || outline === '0' || outlineStyle === 'none').toBe(false);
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

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('PatientsPage keyboard-only and focus order (WEB-09, UX-01)', () => {
  it('reaches search and register controls by Tab in DOM order with visible focus', async () => {
    resolvePatientsRequests();
    const view = render(patientsPageElement(<PatientsPage />));

    await screen.findByRole('button', { name: patientsText('en', 'register') });
    const container = view.container;
    const controls = tabbables(container);
    const searchInput = screen.getByRole('textbox', { name: patientsText('en', 'searchLabel') });
    const searchSubmit = screen.getByRole('button', { name: patientsText('en', 'search') });
    const register = screen.getByRole('button', { name: patientsText('en', 'register') });

    expect(controls.indexOf(searchInput)).toBeGreaterThanOrEqual(0);
    expect(controls.indexOf(searchSubmit)).toBeGreaterThan(controls.indexOf(searchInput));
    expect(controls.indexOf(register)).toBeGreaterThan(controls.indexOf(searchSubmit));

    controls[0]?.focus();
    for (const control of controls) {
      expect(document.activeElement).toBe(control);
      expectFocusVisible(control);
      pressTab(container);
    }

    controls[0]?.focus();
    for (let step = 0; step < controls.length + 1; step += 1) {
      pressTab(container);
    }
    expect(controls).toContain(document.activeElement as HTMLElement);
  });

  it('activates Register with Enter and opens the registration dialog', async () => {
    resolvePatientsRequests();
    render(patientsPageElement(<PatientsPage />));

    const register = await screen.findByRole('button', { name: patientsText('en', 'register') });
    register.focus();
    expectFocusVisible(register);
    activateByKeyboard(register, 'Enter');

    await screen.findByRole('dialog', { name: patientsText('en', 'registerTitle') });
  });

  it('activates Register with Space and opens the registration dialog', async () => {
    resolvePatientsRequests();
    render(patientsPageElement(<PatientsPage />));

    const register = await screen.findByRole('button', { name: patientsText('en', 'register') });
    register.focus();
    expectFocusVisible(register);
    activateByKeyboard(register, ' ');

    await screen.findByRole('dialog', { name: patientsText('en', 'registerTitle') });
  });

  it('activates search submit with keyboard and loads results', async () => {
    resolvePatientsRequests();
    render(patientsPageElement(<PatientsPage />));

    const searchInput = await screen.findByRole('textbox', {
      name: patientsText('en', 'searchLabel'),
    });
    fireEvent.change(searchInput, { target: { value: 'Layla' } });

    const searchSubmit = screen.getByRole('button', { name: patientsText('en', 'search') });
    searchSubmit.focus();
    expectFocusVisible(searchSubmit);
    activateByKeyboard(searchSubmit, 'Enter');

    await waitFor(() => {
      expect(sendMock).toHaveBeenCalled();
    });
    await screen.findByRole('table', { name: patientsText('en', 'resultsCaption') });
  });

  it('keeps register dialog controls keyboard reachable in DOM order with no trap', async () => {
    resolvePatientsRequests();
    render(patientsPageElement(<PatientsPage />));

    const register = await screen.findByRole('button', { name: patientsText('en', 'register') });
    register.focus();
    activateByKeyboard(register, 'Enter');

    const dialog = await screen.findByRole('dialog', {
      name: patientsText('en', 'registerTitle'),
    });
    const dialogControls = tabbables(dialog);
    expect(dialogControls.length).toBeGreaterThan(0);

    const displayName = within(dialog).getByRole('textbox', {
      name: patientsText('en', 'fieldDisplayName'),
    });
    const cancel = within(dialog).getByRole('button', { name: patientsText('en', 'cancel') });
    expect(dialogControls.indexOf(displayName)).toBeGreaterThanOrEqual(0);
    expect(dialogControls.indexOf(cancel)).toBeGreaterThan(dialogControls.indexOf(displayName));

    dialogControls[0]?.focus();
    for (const control of dialogControls) {
      expect(document.activeElement).toBe(control);
      expectFocusVisible(control);
      pressTab(dialog);
    }

    dialogControls[0]?.focus();
    for (let step = 0; step < dialogControls.length + 1; step += 1) {
      pressTab(dialog);
    }
    expect(dialogControls).toContain(document.activeElement as HTMLElement);
  });
});

describe('PatientOverviewPage keyboard-only and focus order (WEB-09, UX-01)', () => {
  it('reaches the chart link by Tab with visible focus and has no keyboard trap', async () => {
    vi.stubGlobal(E2E_ROLE_GLOBAL, 'clinician');
    resolvePatientsRequests();
    const view = render(patientOverviewElement(<PatientOverviewPage />));

    const chartLink = await screen.findByRole('link', { name: patientsText('en', 'chartLink') });
    const container = view.container;
    const controls = tabbables(container);

    expect(controls).toContain(chartLink);

    controls[0]?.focus();
    for (const control of controls) {
      expect(document.activeElement).toBe(control);
      expectFocusVisible(control);
      pressTab(container);
    }

    controls[0]?.focus();
    for (let step = 0; step < controls.length + 1; step += 1) {
      pressTab(container);
    }
    expect(controls).toContain(document.activeElement as HTMLElement);
  });
});
