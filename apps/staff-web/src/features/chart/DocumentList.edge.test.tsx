import type { ReactElement } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { I18nProvider } from '../../i18n/I18nProvider';
import type { Locale } from '../../i18n/messages';
import { BREAKPOINT_MEDIA_QUERIES } from '../../theme/breakpoints';
import { ThemeProvider } from '../../theme/ThemeProvider';
import { DocumentList } from './DocumentList';
import type { DocumentAssociation } from './domain';
import { alphaOrganizationId } from './fixtures';
import { chartText } from './messages';
import { must } from '../../../tests/must';

function wrap(ui: ReactElement, locale: Locale = 'en') {
  return render(
    <ThemeProvider>
      <I18nProvider initialLocale={locale}>{ui}</I18nProvider>
    </ThemeProvider>,
  );
}

/** Install a deterministic matchMedia stand-in for the requested band. */
function installMatchMedia(band: 'compact' | 'expanded'): void {
  const answers: Record<string, boolean> = {
    [BREAKPOINT_MEDIA_QUERIES.medium]: band !== 'compact',
    [BREAKPOINT_MEDIA_QUERIES.expanded]: band === 'expanded',
  };
  vi.stubGlobal(
    'matchMedia',
    vi.fn((query: string) => ({
      matches: answers[query] ?? false,
      media: query,
      onchange: null,
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
      addListener: () => undefined,
      removeListener: () => undefined,
      dispatchEvent: () => false,
    })),
  );
}

const longMixed =
  'Synthetic document مريض-١٢٣ ليلى Haddad ' + 'very-long-field-'.repeat(20) + 'نهاية-النص';

const longMixedLocal =
  'عنوان تجريبي طويل مريض-١٢٣ Layla Haddad ' + 'حقل-طويل-'.repeat(10) + 'mixed-end';

function edgeDocuments(): readonly DocumentAssociation[] {
  return [
    {
      organizationId: alphaOrganizationId,
      id: 'edge-doc-live',
      chartLocalId: 'chart-001',
      kind: 'pdf',
      title: `title ${longMixed}`,
      titleLocal: longMixedLocal,
      version: 7,
      language: 'ar',
      checksum: `sha256:${longMixed}`,
      linkedTo: `chart:${longMixed}`,
      rotationDegrees: 90,
    },
    {
      organizationId: alphaOrganizationId,
      id: 'edge-doc-voided',
      chartLocalId: 'chart-001',
      kind: 'png',
      title: `voided ${longMixed}`,
      version: 3,
      language: 'en',
      checksum: `sha256:void-${longMixed}`,
      linkedTo: `result:${longMixed}`,
      rotationDegrees: 270,
      void: {
        actor: 'synthetic.clinician',
        reason: `Synthetic void reason ${longMixed}`,
        voidedAt: '2026-03-05T09:00:00Z',
      },
    },
  ];
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('DocumentList edge cases (expanded layout)', () => {
  it('renders long Arabic/mixed-script text in every displayed field', () => {
    installMatchMedia('expanded');
    const documents = edgeDocuments();
    const onVoid = vi.fn();
    const onRotate = vi.fn();
    wrap(<DocumentList documents={documents} locale="en" onVoid={onVoid} onRotate={onRotate} />);

    expect(screen.getByRole('table', { name: chartText('en', 'documentList') })).toBeTruthy();

    // Long mixed-script values render in the table (unique per doc so getByText is unambiguous).
    const live = must(documents[0]);
    const voided = must(documents[1]);
    expect(screen.getByText(live.title)).toBeTruthy();
    expect(screen.getByText(voided.title)).toBeTruthy();
    expect(screen.getByText(live.checksum)).toBeTruthy();
    expect(screen.getByText(voided.checksum)).toBeTruthy();
    expect(screen.getByText(live.linkedTo)).toBeTruthy();
    expect(screen.getByText(voided.linkedTo)).toBeTruthy();
    expect(screen.getByText(String(live.version))).toBeTruthy();
    expect(screen.getByText(String(voided.version))).toBeTruthy();
    expect(screen.getByText('PDF')).toBeTruthy();
    expect(screen.getByText('PNG')).toBeTruthy();
    expect(screen.getByText(chartText('en', 'languageAr'))).toBeTruthy();
    expect(screen.getByText(chartText('en', 'languageEn'))).toBeTruthy();
    expect(screen.getByText('90°')).toBeTruthy();
    expect(screen.getByText('270°')).toBeTruthy();
    expect(screen.getByText(chartText('en', 'documentLive'))).toBeTruthy();
    expect(
      screen.getByText(`${chartText('en', 'documentVoided')}: Synthetic void reason ${longMixed}`),
    ).toBeTruthy();

    // Button order follows document order: [0]=live, [1]=voided.
    const voidButtons = screen.getAllByRole('button', { name: chartText('en', 'void') });
    expect((must(voidButtons[0]) as HTMLButtonElement).disabled).toBe(false);
    expect((must(voidButtons[1]) as HTMLButtonElement).disabled).toBe(true);

    fireEvent.click(must(voidButtons[0]));
    expect(onVoid).toHaveBeenCalledTimes(1);
    expect(onVoid).toHaveBeenCalledWith('edge-doc-live');
    fireEvent.click(must(screen.getAllByRole('button', { name: chartText('en', 'rotate') })[0]));
    expect(onRotate).toHaveBeenCalledTimes(1);
    expect(onRotate).toHaveBeenCalledWith('edge-doc-live');
  });

  it('renders Arabic locale RTL labels and local mixed-script title', () => {
    installMatchMedia('expanded');
    const documents = edgeDocuments();
    wrap(<DocumentList documents={documents} locale="ar" onVoid={vi.fn()} onRotate={vi.fn()} />, 'ar');

    expect(document.documentElement.dir).toBe('rtl');
    expect(screen.getByRole('table', { name: chartText('ar', 'documentList') })).toBeTruthy();
    // Arabic locale selects the local title when present.
    expect(screen.getAllByText(longMixedLocal).length).toBeGreaterThan(0);
    // Voided status uses Arabic label and preserves the long mixed reason.
    expect(
      screen.getByText(`${chartText('ar', 'documentVoided')}: Synthetic void reason ${longMixed}`),
    ).toBeTruthy();
    // Action labels render in Arabic.
    expect(screen.getAllByRole('button', { name: chartText('ar', 'rotate') }).length).toBe(2);
  });
});

describe('DocumentList edge cases (compact layout)', () => {
  it('shows the empty state without a table', () => {
    installMatchMedia('compact');
    wrap(<DocumentList documents={[]} locale="en" onVoid={vi.fn()} onRotate={vi.fn()} />);

    expect(screen.getByRole('list', { name: chartText('en', 'documentList') })).toBeTruthy();
    expect(screen.queryByRole('table', { name: chartText('en', 'documentList') })).toBeNull();
    expect(screen.getByText(chartText('en', 'noEntries'))).toBeTruthy();
  });

  it('renders long Arabic/mixed-script text in every displayed field', () => {
    installMatchMedia('compact');
    const documents = edgeDocuments();
    const onVoid = vi.fn();
    const onRotate = vi.fn();
    wrap(<DocumentList documents={documents} locale="en" onVoid={onVoid} onRotate={onRotate} />);

    expect(screen.queryByRole('table', { name: chartText('en', 'documentList') })).toBeNull();
    expect(screen.getByRole('list', { name: chartText('en', 'documentList') })).toBeTruthy();

    // Same long mixed-script values render in the compact card layout.
    const live = must(documents[0]);
    const voided = must(documents[1]);
    expect(screen.getByText(live.title)).toBeTruthy();
    expect(screen.getByText(voided.title)).toBeTruthy();
    expect(screen.getByText(live.checksum)).toBeTruthy();
    expect(screen.getByText(voided.checksum)).toBeTruthy();
    expect(screen.getByText(live.linkedTo)).toBeTruthy();
    expect(screen.getByText(voided.linkedTo)).toBeTruthy();
    expect(screen.getByText(String(live.version))).toBeTruthy();
    expect(screen.getByText(String(voided.version))).toBeTruthy();
    expect(screen.getByText('PDF')).toBeTruthy();
    expect(screen.getByText('PNG')).toBeTruthy();
    expect(screen.getByText(chartText('en', 'languageAr'))).toBeTruthy();
    expect(screen.getByText(chartText('en', 'languageEn'))).toBeTruthy();
    expect(screen.getByText('90°')).toBeTruthy();
    expect(screen.getByText('270°')).toBeTruthy();
    expect(screen.getByText(chartText('en', 'documentLive'))).toBeTruthy();
    expect(
      screen.getByText(`${chartText('en', 'documentVoided')}: Synthetic void reason ${longMixed}`),
    ).toBeTruthy();

    // Button order follows document order: [0]=live, [1]=voided.
    const voidButtons = screen.getAllByRole('button', { name: chartText('en', 'void') });
    expect((must(voidButtons[0]) as HTMLButtonElement).disabled).toBe(false);
    expect((must(voidButtons[1]) as HTMLButtonElement).disabled).toBe(true);

    fireEvent.click(must(voidButtons[0]));
    expect(onVoid).toHaveBeenCalledTimes(1);
    expect(onVoid).toHaveBeenCalledWith('edge-doc-live');
    fireEvent.click(must(screen.getAllByRole('button', { name: chartText('en', 'rotate') })[0]));
    expect(onRotate).toHaveBeenCalledTimes(1);
    expect(onRotate).toHaveBeenCalledWith('edge-doc-live');
  });

  it('renders Arabic locale RTL labels and local mixed-script title', () => {
    installMatchMedia('compact');
    const documents = edgeDocuments();
    wrap(<DocumentList documents={documents} locale="ar" onVoid={vi.fn()} onRotate={vi.fn()} />, 'ar');

    expect(document.documentElement.dir).toBe('rtl');
    expect(screen.getByRole('list', { name: chartText('ar', 'documentList') })).toBeTruthy();
    expect(screen.queryByRole('table', { name: chartText('ar', 'documentList') })).toBeNull();
    expect(screen.getAllByText(longMixedLocal).length).toBeGreaterThan(0);
    expect(
      screen.getByText(`${chartText('ar', 'documentVoided')}: Synthetic void reason ${longMixed}`),
    ).toBeTruthy();
    expect(screen.getAllByRole('button', { name: chartText('ar', 'void') }).length).toBe(2);
  });
});
