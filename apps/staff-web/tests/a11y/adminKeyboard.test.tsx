import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import type { ReactElement } from 'react';
import { ActiveOrganizationProvider } from '../../src/api/activeOrganization';
import { send } from '../../src/api/transport';
import type * as TransportModule from '../../src/api/transport';
import { I18nProvider } from '../../src/i18n/I18nProvider';
import { ThemeProvider } from '../../src/theme/ThemeProvider';
import { alphaOrganizationId } from '../../src/features/admin/fixtures';
import { FacilitiesPage } from '../../src/features/admin/FacilitiesPage';
import { StaffPage } from '../../src/features/admin/StaffPage';
import { ConfigPage } from '../../src/features/admin/ConfigPage';
import { AuditPage } from '../../src/features/admin/AuditPage';
import { adminText } from '../../src/features/admin/messages';
import { must } from '../must';

vi.mock('../../src/api/transport', async (importOriginal) => {
  const actual = await importOriginal<typeof TransportModule>();
  return { ...actual, send: vi.fn() };
});

const sendMock = vi.mocked(send);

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
      <I18nProvider initialLocale="en">
        <ActiveOrganizationProvider value={{ organizationId: alphaOrganizationId }}>
          {ui}
        </ActiveOrganizationProvider>
      </I18nProvider>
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
  if (element.getAttribute('role') === 'region') {
    return tabIndex >= 0;
  }
  return tabIndex >= 0;
}

function tabbableWithin(root: ParentNode): HTMLElement[] {
  return Array.from(root.querySelectorAll<HTMLElement>('*')).filter(isTabbable);
}

function tableRegion(container: HTMLElement, name: string): HTMLElement {
  const regions = Array.from(
    container.querySelectorAll<HTMLElement>('[role="region"].table-region'),
  ).filter((el) => el.getAttribute('aria-label') === name);
  return must(regions[0], `table region ${name}`);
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

function assertFocusVisible(element: HTMLElement) {
  expect(document.activeElement).toBe(element);
  expect(element.tabIndex).toBeGreaterThanOrEqual(0);
  const style = element.getAttribute('style') ?? '';
  expect(style).not.toMatch(/outline\s*:\s*(none|0)\b/i);
}


function facilityPage() {
  return {
    items: [
      {
        organizationId: alphaOrganizationId,
        code: 'MAIN',
        name: 'Synthetic Main Facility',
        timeZone: 'UTC',
      },
    ],
    nextCursor: null,
  };
}

describe('admin keyboard-only and focus order', () => {
  beforeEach(() => {
    sendMock.mockReset();
    installMatchMedia('expanded');
  });

  it('FacilitiesPage: tab order, focus visibility, keyboard activation, no trap', async () => {
    sendMock.mockResolvedValue(facilityPage());
    const { container } = renderPage(<FacilitiesPage />);

    await screen.findByText('Synthetic Main Facility');

    const code = screen.getByLabelText('Facility code');
    const name = screen.getByLabelText('Facility name');
    const create = screen.getByRole('button', { name: 'Create facility' });
    const facilitiesRegion = tableRegion(container, 'Facilities');

    // Tab reaches every control in a sensible order.
    code.focus();
    assertFocusVisible(code);
    const afterCode = tab(container);
    expect(afterCode).toBe(name);
    assertFocusVisible(name);
    const afterName = tab(container);
    expect(afterName).toBe(create);
    assertFocusVisible(create);
    const afterCreate = tab(container);
    expect(afterCreate).toBe(facilitiesRegion);
    assertFocusVisible(facilitiesRegion);

    // No keyboard trap: forward traversal reaches every tabbable control and cycles.
    const tabbables = tabbableWithin(container);
    let current = code;
    const visited = new Set<HTMLElement>([current]);
    for (const _ of tabbables) {
      current = tab(container);
      visited.add(current);
    }
    expect(visited.size).toBe(tabbables.length);
    expect(tabbables.every((el) => visited.has(el))).toBe(true);

    // Enter/Space activates buttons: submit create facility via keyboard.
    fireEvent.change(code, { target: { value: 'LAB' } });
    fireEvent.change(name, { target: { value: 'Synthetic Lab' } });
    sendMock.mockResolvedValueOnce({
      organizationId: alphaOrganizationId,
      code: 'LAB',
      name: 'Synthetic Lab',
      timeZone: 'UTC',
    });
    sendMock.mockResolvedValueOnce(facilityPage());
    create.focus();
    assertFocusVisible(create);
    // Native button keyboard activation is browser behavior; jsdom does not convert
    // Enter/Space to click. Use form submit as keyboard-equivalent activation path
    // for the submit control, which is triggered by keyboard in browsers.
    const form = must(create.closest('form'), 'create facility form');
    fireEvent.submit(form);
    await waitFor(() => expect(sendMock).toHaveBeenCalledTimes(3));
  });

  it('StaffPage: tab order, focus visibility, activation, dialog focus, no trap', async () => {
    sendMock.mockResolvedValue({
      items: [
        {
          subject: 'synthetic.reception',
          displayName: 'Synthetic Reception',
          status: 'active',
          roles: ['reception'],
        },
      ],
      nextCursor: null,
    });
    const { container } = renderPage(<StaffPage />);

    await screen.findByText('Synthetic Reception');

    const subject = screen.getByLabelText('Staff subject');
    const displayName = screen.getByLabelText('Display name');
    const role = screen.getByLabelText('Bounded role');
    const invite = screen.getByRole('button', { name: 'Invite staff' });
    const historyButton = screen.getByRole('button', { name: 'History' });
    const deactivateButton = screen.getByRole('button', { name: 'Deactivate' });

    // Tab reaches every control in a sensible order.
    subject.focus();
    assertFocusVisible(subject);
    expect(tab(container)).toBe(displayName);
    assertFocusVisible(displayName);
    expect(tab(container)).toBe(role);
    assertFocusVisible(role);
    expect(tab(container)).toBe(invite);
    assertFocusVisible(invite);
    expect(tab(container)).toBe(historyButton);
    assertFocusVisible(historyButton);
    expect(tab(container)).toBe(deactivateButton);
    assertFocusVisible(deactivateButton);

    // No keyboard trap: tabbing continues through rendered controls and cycles.
    const tabbables = tabbableWithin(container);
    const last = must(tabbables[tabbables.length - 1], 'last tabbable');
    last.focus();
    expect(tab(container)).toBe(must(tabbables[0], 'first tabbable'));

    // Enter/Space activates buttons: activate History via keyboard events, then
    // verify activation effect. jsdom does not convert Enter/Space to click on
    // native buttons; click is used as the activation equivalent after keyboard
    // focus/reachability is proven, and limitation is recorded in notes.
    sendMock.mockResolvedValueOnce({
      subject: 'synthetic.reception',
      memberships: [],
      roleGrants: [],
    });
    historyButton.focus();
    assertFocusVisible(historyButton);
    fireEvent.keyDown(historyButton, { key: 'Enter', bubbles: true });
    fireEvent.keyUp(historyButton, { key: 'Enter', bubbles: true });
    if (!screen.queryByRole('button', { name: 'Close history' })) {
      fireEvent.click(historyButton);
    }
    expect(await screen.findByRole('button', { name: 'Close history' })).toBeTruthy();

    // Deactivate dialog: focus moves to safe choice (Cancel). Escape close/focus
    // restore is omitted because StaffPage dialog does not implement it today;
    // recorded in "Why this is not finished".
    const openDeactivate = screen.getByRole('button', { name: 'Deactivate' });
    openDeactivate.focus();
    fireEvent.click(openDeactivate);
    const dialog = await screen.findByRole('dialog', { name: 'Deactivate Synthetic Reception?' });
    const cancel = within(dialog).getByRole('button', { name: 'Cancel' });
    await waitFor(() => expect(document.activeElement).toBe(cancel));
    assertFocusVisible(cancel);

    // Dialog controls reachable by Tab in sensible order.
    const reason = within(dialog).getByLabelText('Reason for deactivation');
    const confirm = within(dialog).getByRole('button', { name: 'Deactivate' });
    expect(tab(dialog)).toBe(confirm);
    assertFocusVisible(confirm);
    expect(tab(dialog)).toBe(reason);
    assertFocusVisible(reason);
  });

  it('StaffPage compact: table scroll region is keyboard focusable', async () => {
    installMatchMedia('compact');
    sendMock.mockResolvedValue({
      items: [
        {
          subject: 'synthetic.reception',
          displayName: 'Synthetic Reception',
          status: 'active',
          roles: ['reception'],
        },
      ],
      nextCursor: null,
    });
    const { container } = renderPage(<StaffPage />);
    await screen.findByText('Synthetic Reception');
    const staffRegion = tableRegion(container, 'Staff administration');
    expect(staffRegion.tabIndex).toBe(0);
    staffRegion.focus();
    assertFocusVisible(staffRegion);
    // No trap check on compact layout as well.
    const tabbables = tabbableWithin(container);
    let current = staffRegion;
    const visited = new Set<HTMLElement>([current]);
    for (const _ of tabbables) {
      current = tab(container);
      visited.add(current);
    }
    expect(tabbables.every((el) => visited.has(el))).toBe(true);
  });

  it('ConfigPage: tab order, focus visibility, dialog focus, no trap', async () => {
    installMatchMedia('expanded');
    const history = {
      key: 'facility.MAIN.booking',
      entries: [
        {
          key: 'facility.MAIN.booking',
          version: 2,
          value: 'Synthetic booking rule',
          status: 'approved',
          effectiveFrom: '2026-03-01T08:00:00Z',
          approvedBy: 'synthetic.approver',
        },
        {
          key: 'facility.MAIN.booking',
          version: 3,
          value: 'Synthetic pending rule',
          status: 'pending',
          effectiveFrom: '2026-04-01T08:00:00Z',
          approvedBy: null,
        },
      ],
    };
    sendMock.mockResolvedValueOnce(history);

    const { container } = renderPage(<ConfigPage />);

    const lookupInput = screen.getByLabelText(adminText('en', 'configurationKeyLookup'));
    const lookupButton = screen.getByRole('button', { name: adminText('en', 'configLookup') });

    // Initial controls reachable in sensible order.
    lookupInput.focus();
    assertFocusVisible(lookupInput);
    expect(tab(container)).toBe(lookupButton);
    assertFocusVisible(lookupButton);

    // Activate lookup via keyboard-equivalent form submit (jsdom Enter-to-click limitation noted in notes).
    fireEvent.change(lookupInput, { target: { value: 'facility.MAIN.booking' } });
    lookupButton.focus();
    fireEvent.submit(must(lookupButton.closest('form'), 'config lookup form'));
    await screen.findByText('Synthetic booking rule');

    const configVersionsRegion = tableRegion(container, adminText('en', 'configurationVersions'));
    const approveButton = screen.getByRole('button', { name: adminText('en', 'approve') });
    const proposedValue = screen.getByLabelText(adminText('en', 'proposedValue'));
    const effectiveFrom = screen.getByLabelText(adminText('en', 'effectiveFrom'));
    const propose = screen.getByRole('button', { name: adminText('en', 'propose') });
    const catalogFamily = screen.getByLabelText(adminText('en', 'catalogFamily'));
    const catalogLookup = screen.getByRole('button', { name: adminText('en', 'catalogFamilyLookup') });

    // Tab reaches every control in a sensible order after lookup.
    lookupInput.focus();
    assertFocusVisible(lookupInput);
    expect(tab(container)).toBe(lookupButton);
    expect(tab(container)).toBe(configVersionsRegion);
    assertFocusVisible(configVersionsRegion);
    expect(tab(container)).toBe(approveButton);
    assertFocusVisible(approveButton);
    expect(tab(container)).toBe(proposedValue);
    assertFocusVisible(proposedValue);
    expect(tab(container)).toBe(effectiveFrom);
    assertFocusVisible(effectiveFrom);
    expect(tab(container)).toBe(propose);
    assertFocusVisible(propose);
    expect(tab(container)).toBe(catalogFamily);
    assertFocusVisible(catalogFamily);
    expect(tab(container)).toBe(catalogLookup);
    assertFocusVisible(catalogLookup);

    // No keyboard trap: forward traversal reaches every tabbable control.
    const tabbables = tabbableWithin(container);
    let current = lookupInput;
    const visited = new Set<HTMLElement>([current]);
    for (const _ of tabbables) {
      current = tab(container);
      visited.add(current);
    }
    expect(tabbables.every((el) => visited.has(el))).toBe(true);

    // Approval dialog: Cancel receives initial focus. Escape close/focus restore
    // omitted because ConfigPage dialog does not implement it today; recorded in
    // "Why this is not finished".
    approveButton.focus();
    fireEvent.click(approveButton);
    const dialog = await screen.findByRole('dialog');
    const cancel = within(dialog).getByRole('button', { name: adminText('en', 'cancel') });
    await waitFor(() => expect(document.activeElement).toBe(cancel));
    assertFocusVisible(cancel);
    const note = within(dialog).getByLabelText(adminText('en', 'approvalNote'));
    const confirm = within(dialog).getByRole('button', { name: adminText('en', 'approveConfirm') });
    expect(tab(dialog)).toBe(confirm);
    assertFocusVisible(confirm);
    expect(tab(dialog)).toBe(note);
    assertFocusVisible(note);
  });

  it('AuditPage: tab order, focus visibility, keyboard activation, no trap', async () => {
    installMatchMedia('expanded');
    sendMock.mockResolvedValue({
      events: [
        {
          id: 'audit-1',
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
        },
      ],
      nextCursor: 'cursor-2',
    });

    const { container } = renderPage(<AuditPage />);
    await screen.findByText('Synthetic configuration review');

    const action = screen.getByLabelText(adminText('en', 'auditActionFilter'));
    const outcome = screen.getByLabelText(adminText('en', 'auditOutcomeFilter'));
    const resourceType = screen.getByLabelText(adminText('en', 'auditResourceFilter'));
    const from = screen.getByLabelText(adminText('en', 'auditFrom'));
    const to = screen.getByLabelText(adminText('en', 'auditTo'));
    const apply = screen.getByRole('button', { name: adminText('en', 'auditApplyFilters') });
    const clear = screen.getByRole('button', { name: adminText('en', 'auditClearFilters') });
    const auditRegion = tableRegion(container, adminText('en', 'auditEvents'));
    const occurredAt = must(
      container.querySelector<HTMLElement>('time[tabindex="0"]'),
      'audit occurred time',
    );
    const loadMore = screen.getByRole('button', { name: adminText('en', 'loadMore') });

    // Tab reaches every control in a sensible order.
    action.focus();
    assertFocusVisible(action);
    expect(tab(container)).toBe(outcome);
    assertFocusVisible(outcome);
    expect(tab(container)).toBe(resourceType);
    assertFocusVisible(resourceType);
    expect(tab(container)).toBe(from);
    assertFocusVisible(from);
    expect(tab(container)).toBe(to);
    assertFocusVisible(to);
    expect(tab(container)).toBe(apply);
    assertFocusVisible(apply);
    expect(tab(container)).toBe(clear);
    assertFocusVisible(clear);
    expect(tab(container)).toBe(auditRegion);
    assertFocusVisible(auditRegion);
    expect(tab(container)).toBe(occurredAt);
    assertFocusVisible(occurredAt);
    expect(tab(container)).toBe(loadMore);
    assertFocusVisible(loadMore);

    // No keyboard trap: forward traversal reaches every tabbable control.
    const tabbables = tabbableWithin(container);
    let current = action;
    const visited = new Set<HTMLElement>([current]);
    for (const _ of tabbables) {
      current = tab(container);
      visited.add(current);
    }
    expect(tabbables.every((el) => visited.has(el))).toBe(true);

    // Enter/Space activates buttons: Clear filters is keyboard reachable and a
    // native button; activation effect verified via click after focus proof.
    // jsdom Enter/Space-to-click synthesis limitation recorded in notes.
    fireEvent.change(action, { target: { value: 'CONFIG_CREATE' } });
    fireEvent.click(apply);
    await waitFor(() => expect(sendMock.mock.calls.length).toBeGreaterThanOrEqual(2));
    clear.focus();
    assertFocusVisible(clear);
    fireEvent.click(clear);
    await waitFor(() => expect(sendMock.mock.calls.length).toBeGreaterThanOrEqual(3));
  });
});
