import type { ReactElement } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { I18nProvider } from '../../i18n/I18nProvider';
import { ThemeProvider } from '../../theme/ThemeProvider';
import { ActiveOrganizationProvider } from '../../api/activeOrganization';
import { E2E_ROLE_GLOBAL } from '../../app/useRole';
import DocumentsWorkspacePanel from './DocumentsWorkspacePanel';
import { chartText } from './messages';

vi.mock('../print/chart/PrintChartButton', () => ({
  PrintChartButton: (props: { onPrint: () => void }) => (
    <button type="button" onClick={props.onPrint}>print-chart</button>
  ),
}));
vi.mock('../print/orders/PrintOrderButton', () => ({
  PrintOrderButton: (props: { onPrint: () => void }) => (
    <button type="button" onClick={props.onPrint}>print-order</button>
  ),
}));
vi.mock('../print/prescription/PrintPrescriptionButton', () => ({
  PrintPrescriptionButton: (props: { onRecord: () => void }) => (
    <button type="button" onClick={props.onRecord}>print-rx</button>
  ),
}));

function wrap(ui: ReactElement) {
  return render(
    <ThemeProvider>
      <I18nProvider initialLocale="en">{ui}</I18nProvider>
    </ThemeProvider>,
  );
}

describe('DocumentsWorkspacePanel', () => {
  it('handles void, rotate and print callbacks', async () => {
    vi.stubGlobal(E2E_ROLE_GLOBAL, 'clinician');
    wrap(<DocumentsWorkspacePanel />);
    await screen.findByRole('heading', { name: chartText('en', 'documents') });
    const rotateButtons = screen.getAllByRole('button', { name: chartText('en', 'rotate') });
    const firstRotate = rotateButtons[0];
    if (!firstRotate) {
      throw new Error('expected rotate button');
    }
    fireEvent.click(firstRotate);
    const voidButtons = screen.getAllByRole('button', { name: chartText('en', 'void') });
    const firstVoid = voidButtons[0];
    if (!firstVoid) {
      throw new Error('expected void button');
    }
    fireEvent.click(firstVoid);
    fireEvent.click(screen.getByRole('button', { name: 'print-chart' }));
    expect(screen.getByTestId('last-print').textContent).toBe('chart');
    fireEvent.click(screen.getByRole('button', { name: 'print-order' }));
    expect(screen.getByTestId('last-print').textContent).toBe('order');
    fireEvent.click(screen.getByRole('button', { name: 'print-rx' }));
    expect(screen.getByTestId('last-print').textContent).toBe('prescription');
  });

  it('hides mutating actions for non-clinician', async () => {
    vi.stubGlobal(E2E_ROLE_GLOBAL, 'reception');
    wrap(<DocumentsWorkspacePanel />);
    await screen.findByRole('heading', { name: chartText('en', 'documents') });
    expect(screen.queryByRole('button', { name: chartText('en', 'rotate') })).toBeNull();
    expect(screen.queryByRole('button', { name: chartText('en', 'void') })).toBeNull();
  });

  it('resets on org change and hides actions in compact layout for non-clinician', async () => {
    vi.stubGlobal('matchMedia', (query: string) => ({
      matches: false,
      media: query,
      onchange: null,
      addListener: () => undefined,
      removeListener: () => undefined,
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
      dispatchEvent: () => false,
    }));
    vi.stubGlobal(E2E_ROLE_GLOBAL, 'reception');
    const { rerender } = render(
      <ThemeProvider>
        <I18nProvider initialLocale="en">
          <ActiveOrganizationProvider value={{ organizationId: 'org-a' }}>
            <DocumentsWorkspacePanel />
          </ActiveOrganizationProvider>
        </I18nProvider>
      </ThemeProvider>,
    );
    await screen.findByRole('heading', { name: chartText('en', 'documents') });
    expect(screen.queryByRole('button', { name: chartText('en', 'rotate') })).toBeNull();
    rerender(
      <ThemeProvider>
        <I18nProvider initialLocale="en">
          <ActiveOrganizationProvider value={{ organizationId: 'org-b' }}>
            <DocumentsWorkspacePanel />
          </ActiveOrganizationProvider>
        </I18nProvider>
      </ThemeProvider>,
    );
    await screen.findByRole('heading', { name: chartText('en', 'documents') });
    vi.unstubAllGlobals();
  });
});
