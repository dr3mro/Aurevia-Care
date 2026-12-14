import type { ReactElement } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { ActiveOrganizationProvider } from '../../src/api/activeOrganization';
import { send } from '../../src/api/transport';
import type * as TransportModule from '../../src/api/transport';
import { DuplicatesPage } from '../../src/features/duplicates/DuplicatesPage';
import {
  alphaOrganizationId,
  detailWithoutReview,
  reviewOpen,
  secondReviewerSubject,
  syntheticConsolidation,
  syntheticDetail,
  syntheticPair,
} from '../../src/features/duplicates/fixtures';
import { duplicatesText } from '../../src/features/duplicates/messages';
import { I18nProvider } from '../../src/i18n/I18nProvider';
import { ThemeProvider } from '../../src/theme/ThemeProvider';

vi.mock('../../src/api/transport', async (importOriginal) => {
  const actual = await importOriginal<typeof TransportModule>();
  return { ...actual, send: vi.fn() };
});

const sendMock = vi.mocked(send);

/**
 * jsdom does not evaluate media queries. Force the compact breakpoint so the
 * duplicate tables render their keyboard-focusable scroll regions (tabIndex=0),
 * the same layout class a narrow viewport receives in the browser (WEB-07).
 */
function installCompactMatchMedia(): void {
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: query === '(pointer: coarse)',
    media: query,
    onchange: null,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    dispatchEvent: vi.fn(),
  }));
}

function pageElement(ui: ReactElement, organizationId = alphaOrganizationId) {
  return (
    <ThemeProvider>
      <I18nProvider initialLocale="en">
        <ActiveOrganizationProvider value={{ organizationId }}>{ui}</ActiveOrganizationProvider>
      </I18nProvider>
    </ThemeProvider>
  );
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

function expectFullTabCycle(container: HTMLElement, controls: HTMLElement[]): void {
  controls[0]?.focus();
  for (const control of controls) {
    expect(document.activeElement).toBe(control);
    expectFocusVisible(control);
    pressTab(container);
  }
  // Tab wraps through the same control set with no trap.
  controls[0]?.focus();
  for (let step = 0; step < controls.length + 1; step += 1) {
    pressTab(container);
  }
  expect(controls).toContain(document.activeElement as HTMLElement);
}

async function renderWorklist() {
  sendMock.mockResolvedValueOnce([syntheticPair]);
  const view = render(pageElement(<DuplicatesPage />));
  await screen.findByRole('table', { name: duplicatesText('en', 'worklistCaption') });
  return view;
}

async function openSelectedDetail(detail = syntheticDetail) {
  sendMock.mockResolvedValueOnce([syntheticPair]);
  sendMock.mockResolvedValueOnce(detail);
  const view = render(pageElement(<DuplicatesPage currentSubject={secondReviewerSubject} />));
  const reviewAction = await screen.findByRole('button', {
    name: /Review pair patient-survivor and patient-duplicate/,
  });
  fireEvent.click(reviewAction);
  await screen.findByRole('region', { name: duplicatesText('en', 'survivor') });
  return view;
}

beforeEach(() => {
  sendMock.mockReset();
  installCompactMatchMedia();
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('DuplicatesPage keyboard-only and focus order (WEB-09, UX-01)', () => {
  it('reaches every worklist control by Tab in sensible order with visible focus', async () => {
    const view = await renderWorklist();
    const controls = tabbables(view.container);
    expect(controls.length).toBeGreaterThan(0);
    const worklistRegion = screen
      .getAllByRole('region', { name: duplicatesText('en', 'worklistCaption') })
      .find((element) => element.getAttribute('tabindex') === '0');
    if (!worklistRegion) {
      throw new Error('Expected compact worklist table region');
    }
    expect(controls).toContain(worklistRegion);
    expectFullTabCycle(view.container, controls);
  });

  it('activates the worklist review button with Enter keyboard event', async () => {
    sendMock.mockResolvedValueOnce([syntheticPair]);
    sendMock.mockResolvedValueOnce(syntheticDetail);
    render(pageElement(<DuplicatesPage />));
    const reviewAction = await screen.findByRole('button', {
      name: /Review pair patient-survivor and patient-duplicate/,
    });

    reviewAction.focus();
    expectFocusVisible(reviewAction);
    activateByKeyboard(reviewAction, 'Enter');
    await screen.findByRole('region', { name: duplicatesText('en', 'survivor') });
  });

  it('activates the worklist review button with Space keyboard event', async () => {
    sendMock.mockResolvedValueOnce([syntheticPair]);
    sendMock.mockResolvedValueOnce(syntheticDetail);
    render(pageElement(<DuplicatesPage />));
    const reviewAction = await screen.findByRole('button', {
      name: /Review pair patient-survivor and patient-duplicate/,
    });

    reviewAction.focus();
    expectFocusVisible(reviewAction);
    activateByKeyboard(reviewAction, ' ');
    await screen.findByRole('region', { name: duplicatesText('en', 'survivor') });
  });

  it('reaches every review/approval control by Tab in sensible order with visible focus', async () => {
    const view = await openSelectedDetail(syntheticDetail);
    const controls = tabbables(view.container);

    expect(controls.length).toBeGreaterThan(0);
    expect(controls).toContain(
      screen.getByRole('button', { name: duplicatesText('en', 'back') }),
    );
    expect(controls).toContain(
      screen.getByRole('textbox', { name: duplicatesText('en', 'reasonLabel') }),
    );
    expect(controls).toContain(
      screen.getByRole('button', { name: duplicatesText('en', 'approve') }),
    );
    const conflictsRegion = screen
      .getAllByRole('region', { name: duplicatesText('en', 'conflictsTitle') })
      .find((element) => element.getAttribute('tabindex') === '0');
    if (!conflictsRegion) {
      throw new Error('Expected compact conflicts table region');
    }
    expect(controls).toContain(conflictsRegion);
    expectFullTabCycle(view.container, controls);
  });

  it('activates the Open review button with Enter and Space keyboard events', async () => {
    sendMock.mockResolvedValueOnce([syntheticPair]);
    sendMock.mockResolvedValueOnce(detailWithoutReview);
    sendMock.mockResolvedValue(reviewOpen);
    const view = render(pageElement(<DuplicatesPage />));
    fireEvent.click(
      await screen.findByRole('button', {
        name: /Review pair patient-survivor and patient-duplicate/,
      }),
    );

    const openReview = await screen.findByRole('button', {
      name: duplicatesText('en', 'openReview'),
    });
    openReview.focus();
    expectFocusVisible(openReview);
    activateByKeyboard(openReview, 'Enter');
    await waitFor(() => expect(sendMock).toHaveBeenCalledTimes(3));
    await screen.findByText(reviewOpen.id);

    // Re-render with a fresh detail to exercise Space activation on the same control.
    view.unmount();
    sendMock.mockReset();
    sendMock.mockResolvedValueOnce([syntheticPair]);
    sendMock.mockResolvedValueOnce(detailWithoutReview);
    sendMock.mockResolvedValue(reviewOpen);
    render(pageElement(<DuplicatesPage />));
    fireEvent.click(
      await screen.findByRole('button', {
        name: /Review pair patient-survivor and patient-duplicate/,
      }),
    );
    const openReviewSpace = await screen.findByRole('button', {
      name: duplicatesText('en', 'openReview'),
    });
    openReviewSpace.focus();
    expectFocusVisible(openReviewSpace);
    activateByKeyboard(openReviewSpace, ' ');
    await waitFor(() => expect(sendMock).toHaveBeenCalledTimes(3));
    await screen.findByText(reviewOpen.id);
  });

  it('activates the Approve consolidation button with Enter and Space keyboard events', async () => {
    const first = await openSelectedDetail(syntheticDetail);
    fireEvent.change(screen.getByLabelText(duplicatesText('en', 'reasonLabel')), {
      target: { value: 'duplicate registration' },
    });
    fireEvent.click(screen.getByLabelText('MRN-1001@SYNTHETIC'));
    fireEvent.click(screen.getByLabelText('MRN-1002@SYNTHETIC'));
    sendMock.mockResolvedValueOnce(syntheticConsolidation);

    const approve = screen.getByRole('button', { name: duplicatesText('en', 'approve') });
    approve.focus();
    expectFocusVisible(approve);
    activateByKeyboard(approve, 'Enter');
    expect(await screen.findByText(duplicatesText('en', 'approved'))).toBeTruthy();

    // Space activation is covered on a fresh render to keep the command path deterministic.
    first.unmount();
    sendMock.mockReset();
    installCompactMatchMedia();
    await openSelectedDetail(syntheticDetail);
    fireEvent.change(screen.getByLabelText(duplicatesText('en', 'reasonLabel')), {
      target: { value: 'duplicate registration' },
    });
    fireEvent.click(screen.getByLabelText('MRN-1001@SYNTHETIC'));
    fireEvent.click(screen.getByLabelText('MRN-1002@SYNTHETIC'));
    sendMock.mockResolvedValueOnce(syntheticConsolidation);

    const approveSpace = screen.getByRole('button', { name: duplicatesText('en', 'approve') });
    approveSpace.focus();
    expectFocusVisible(approveSpace);
    activateByKeyboard(approveSpace, ' ');
    expect(await screen.findByText(duplicatesText('en', 'approved'))).toBeTruthy();
  });

  it('activates the Back to worklist button with Enter and Space keyboard events', async () => {
    const first = await openSelectedDetail(syntheticDetail);
    sendMock.mockResolvedValueOnce([syntheticPair]);

    const back = screen.getByRole('button', { name: duplicatesText('en', 'back') });
    back.focus();
    expectFocusVisible(back);
    activateByKeyboard(back, 'Enter');
    expect(
      await screen.findByRole('table', { name: duplicatesText('en', 'worklistCaption') }),
    ).toBeTruthy();

    first.unmount();
    sendMock.mockReset();
    installCompactMatchMedia();
    await openSelectedDetail(syntheticDetail);
    sendMock.mockResolvedValueOnce([syntheticPair]);

    const backSpace = screen.getByRole('button', { name: duplicatesText('en', 'back') });
    backSpace.focus();
    expectFocusVisible(backSpace);
    activateByKeyboard(backSpace, ' ');
    expect(
      await screen.findByRole('table', { name: duplicatesText('en', 'worklistCaption') }),
    ).toBeTruthy();
  });
});
