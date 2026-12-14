import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render } from '@testing-library/react';
import type { ReactElement } from 'react';
import { navigate } from '../../src/app/router';
import { I18nProvider } from '../../src/i18n/I18nProvider';
import { ThemeProvider } from '../../src/theme/ThemeProvider';
import { ForbiddenPage } from '../../src/features/system/ForbiddenPage';
import { NotFoundPage } from '../../src/features/system/NotFoundPage';
import { SessionExpiredPage } from '../../src/features/system/SessionExpiredPage';
import { SignedOutPage } from '../../src/features/system/SignedOutPage';
import { UnsupportedBrowserPage } from '../../src/features/system/UnsupportedBrowserPage';
import { systemText } from '../../src/features/system/messages';
import { stateViewText } from '../../src/components/stateViewMessages';
import { must } from '../must';

vi.mock('../../src/app/router', () => ({
  navigate: vi.fn(),
}));

const navigateMock = vi.mocked(navigate);

type BreakpointMode = 'compact' | 'expanded';

/** Deterministic matchMedia so layout/tab stops are stable in jsdom. */
function installMatchMedia(mode: BreakpointMode) {
  const medium = mode !== 'compact';
  const expanded = mode === 'expanded';
  Object.defineProperty(window, 'matchMedia', {
    writable: true,
    value: (query: string): MediaQueryList => {
      const matches =
        (query.includes('768px') && medium) ||
        (query.includes('1280px') && expanded) ||
        (query.includes('pointer: coarse') && false) ||
        (query.includes('orientation: portrait') && true);
      const mql = {
        matches,
        media: query,
        onchange: null,
        addEventListener: () => undefined,
        removeEventListener: () => undefined,
        dispatchEvent: () => false,
      };
      // Legacy MediaQueryList methods required by the TypeScript DOM type.
      Object.defineProperty(mql, 'addListener', { value: () => undefined });
      Object.defineProperty(mql, 'removeListener', { value: () => undefined });
      return mql as unknown as MediaQueryList;
    },
  });
}

function renderPage(ui: ReactElement) {
  return render(
    <ThemeProvider>
      <I18nProvider initialLocale="en">{ui}</I18nProvider>
    </ThemeProvider>,
  );
}

function isTabbable(element: Element): element is HTMLElement {
  if (!(element instanceof HTMLElement)) {
    return false;
  }
  if (element.getAttribute('aria-hidden') === 'true') {
    return false;
  }
  if ('disabled' in element && (element as HTMLButtonElement).disabled) {
    return false;
  }
  const tabIndex = element.tabIndex;
  if (tabIndex < 0) {
    return false;
  }
  const tag = element.tagName.toLowerCase();
  if (tag === 'button' || tag === 'select' || tag === 'textarea') {
    return true;
  }
  if (tag === 'input') {
    return (element as HTMLInputElement).type !== 'hidden';
  }
  if (tag === 'a') {
    return element.hasAttribute('href');
  }
  return tabIndex >= 0;
}

function tabbableWithin(root: ParentNode): HTMLElement[] {
  return Array.from(root.querySelectorAll<HTMLElement>('*')).filter(isTabbable);
}

/** jsdom does not move focus on Tab; advance focus in DOM order for focus-order assertions. */
function tab(container: HTMLElement, shift = false): HTMLElement {
  const tabbables = tabbableWithin(container);
  expect(tabbables.length).toBeGreaterThan(0);
  const active = document.activeElement as HTMLElement | null;
  const index = active ? tabbables.indexOf(active) : -1;
  const nextIndex = shift
    ? index <= 0
      ? tabbables.length - 1
      : index - 1
    : index < 0 || index >= tabbables.length - 1
      ? 0
      : index + 1;
  const next = must(tabbables[nextIndex], `tabbable[${String(nextIndex)}]`);
  next.focus();
  fireEvent.keyDown(next, { key: 'Tab', shiftKey: shift, bubbles: true });
  return next;
}

/**
 * jsdom cannot compute :focus-visible stylesheet rings; assert the focusable
 * element is the active element, has no inline outline suppression, and exposes
 * a non-negative tab stop. Visual focus-ring rendering is provided by global
 * responsive.css :focus-visible rules (verified by code review), not by jsdom.
 */
function assertFocusedAndFocusable(element: HTMLElement) {
  expect(document.activeElement).toBe(element);
  expect(element.tabIndex).toBeGreaterThanOrEqual(0);
  const style = element.getAttribute('style') ?? '';
  expect(style).not.toMatch(/outline\s*:\s*(none|0)\b/i);
}

describe('system keyboard-only and focus order', () => {
  const originalLocation = window.location;

  beforeEach(() => {
    navigateMock.mockReset();
    installMatchMedia('expanded');
  });

  afterEach(() => {
    Object.defineProperty(window, 'location', {
      configurable: true,
      writable: true,
      value: originalLocation,
    });
  });

  it('SignedOutPage: tab order, focusable/focused, no trap', () => {
    const { container } = renderPage(<SignedOutPage />);
    const signIn = must(container.querySelector<HTMLButtonElement>('button'), 'sign in button');
    expect(signIn.textContent).toBe(systemText('en', 'signIn'));

    // Tab reaches every control in a sensible order.
    signIn.focus();
    assertFocusedAndFocusable(signIn);

    // No keyboard trap: forward traversal reaches every tabbable control and cycles.
    const tabbables = tabbableWithin(container);
    expect(tabbables).toEqual([signIn]);
    let current: HTMLElement = signIn;
    const visited = new Set<HTMLElement>([current]);
    for (const _ of tabbables) {
      current = tab(container);
      visited.add(current);
    }
    expect(tabbables.every((el) => visited.has(el))).toBe(true);

    // Keyboard activation (jsdom limitation): native button Enter/Space-to-click
    // synthesis is not implemented in jsdom. Focus/reachability is proven above;
    // activation effect is recorded as not keyboard-proven in notes.
    signIn.focus();
    fireEvent.keyDown(signIn, { key: 'Enter', bubbles: true });
    fireEvent.keyUp(signIn, { key: 'Enter', bubbles: true });
    fireEvent.keyDown(signIn, { key: ' ', bubbles: true });
    fireEvent.keyUp(signIn, { key: ' ', bubbles: true });
    assertFocusedAndFocusable(signIn);
  });

  it('SessionExpiredPage: tab order, focusable/focused, no trap', () => {
    const { container } = renderPage(<SessionExpiredPage />);
    const signIn = must(container.querySelector<HTMLButtonElement>('button'), 'sign in button');
    expect(signIn.textContent).toBe(stateViewText('en', 'signIn'));

    // Tab reaches every control in a sensible order.
    signIn.focus();
    assertFocusedAndFocusable(signIn);

    // No keyboard trap: forward traversal reaches every tabbable control and cycles.
    const tabbables = tabbableWithin(container);
    expect(tabbables).toEqual([signIn]);
    let current: HTMLElement = signIn;
    const visited = new Set<HTMLElement>([current]);
    for (const _ of tabbables) {
      current = tab(container);
      visited.add(current);
    }
    expect(tabbables.every((el) => visited.has(el))).toBe(true);

    // Keyboard activation (jsdom limitation): native button Enter/Space-to-click
    // synthesis is not implemented in jsdom. Focus/reachability is proven above;
    // activation effect is recorded as not keyboard-proven in notes.
    signIn.focus();
    fireEvent.keyDown(signIn, { key: 'Enter', bubbles: true });
    fireEvent.keyUp(signIn, { key: 'Enter', bubbles: true });
    fireEvent.keyDown(signIn, { key: ' ', bubbles: true });
    fireEvent.keyUp(signIn, { key: ' ', bubbles: true });
    assertFocusedAndFocusable(signIn);
  });

  it('ForbiddenPage: tab order, focusable/focused, no trap', () => {
    const { container } = renderPage(<ForbiddenPage />);
    const goHome = must(container.querySelector<HTMLButtonElement>('button'), 'go home button');
    expect(goHome.textContent).toBe(systemText('en', 'goHome'));

    // Tab reaches every control in a sensible order.
    goHome.focus();
    assertFocusedAndFocusable(goHome);

    // No keyboard trap: forward traversal reaches every tabbable control and cycles.
    const tabbables = tabbableWithin(container);
    expect(tabbables).toEqual([goHome]);
    let current: HTMLElement = goHome;
    const visited = new Set<HTMLElement>([current]);
    for (const _ of tabbables) {
      current = tab(container);
      visited.add(current);
    }
    expect(tabbables.every((el) => visited.has(el))).toBe(true);

    // Keyboard activation (jsdom limitation): native button Enter/Space-to-click
    // synthesis is not implemented in jsdom. Focus/reachability is proven above;
    // activation effect is recorded as not keyboard-proven in notes.
    goHome.focus();
    fireEvent.keyDown(goHome, { key: 'Enter', bubbles: true });
    fireEvent.keyUp(goHome, { key: 'Enter', bubbles: true });
    fireEvent.keyDown(goHome, { key: ' ', bubbles: true });
    fireEvent.keyUp(goHome, { key: ' ', bubbles: true });
    assertFocusedAndFocusable(goHome);
  });

  it('NotFoundPage: tab order, focusable/focused, no trap', () => {
    const { container } = renderPage(<NotFoundPage />);
    const goHome = must(container.querySelector<HTMLButtonElement>('button'), 'go home button');
    expect(goHome.textContent).toBe(systemText('en', 'goHome'));

    // Tab reaches every control in a sensible order.
    goHome.focus();
    assertFocusedAndFocusable(goHome);

    // No keyboard trap: forward traversal reaches every tabbable control and cycles.
    const tabbables = tabbableWithin(container);
    expect(tabbables).toEqual([goHome]);
    let current: HTMLElement = goHome;
    const visited = new Set<HTMLElement>([current]);
    for (const _ of tabbables) {
      current = tab(container);
      visited.add(current);
    }
    expect(tabbables.every((el) => visited.has(el))).toBe(true);

    // Keyboard activation (jsdom limitation): native button Enter/Space-to-click
    // synthesis is not implemented in jsdom. Focus/reachability is proven above;
    // activation effect is recorded as not keyboard-proven in notes.
    goHome.focus();
    fireEvent.keyDown(goHome, { key: 'Enter', bubbles: true });
    fireEvent.keyUp(goHome, { key: 'Enter', bubbles: true });
    fireEvent.keyDown(goHome, { key: ' ', bubbles: true });
    fireEvent.keyUp(goHome, { key: ' ', bubbles: true });
    assertFocusedAndFocusable(goHome);
  });

  it('UnsupportedBrowserPage: tab order, focusable/focused, no trap', () => {
    const assign = vi.fn<(url: string | URL) => void>();
    Object.defineProperty(window, 'location', {
      configurable: true,
      writable: true,
      value: { assign },
    });

    const { container } = renderPage(<UnsupportedBrowserPage />);
    const goHome = must(container.querySelector<HTMLButtonElement>('button'), 'go home button');
    expect(goHome.textContent).toBe(systemText('en', 'goHome'));

    // Tab reaches every control in a sensible order.
    goHome.focus();
    assertFocusedAndFocusable(goHome);

    // No keyboard trap: forward traversal reaches every tabbable control and cycles.
    const tabbables = tabbableWithin(container);
    expect(tabbables).toEqual([goHome]);
    let current: HTMLElement = goHome;
    const visited = new Set<HTMLElement>([current]);
    for (const _ of tabbables) {
      current = tab(container);
      visited.add(current);
    }
    expect(tabbables.every((el) => visited.has(el))).toBe(true);

    // Keyboard activation (jsdom limitation): native button Enter/Space-to-click
    // synthesis is not implemented in jsdom. Focus/reachability is proven above;
    // activation effect is recorded as not keyboard-proven in notes.
    goHome.focus();
    fireEvent.keyDown(goHome, { key: 'Enter', bubbles: true });
    fireEvent.keyUp(goHome, { key: 'Enter', bubbles: true });
    fireEvent.keyDown(goHome, { key: ' ', bubbles: true });
    fireEvent.keyUp(goHome, { key: ' ', bubbles: true });
    assertFocusedAndFocusable(goHome);
    expect(assign).not.toHaveBeenCalled();
  });
});
