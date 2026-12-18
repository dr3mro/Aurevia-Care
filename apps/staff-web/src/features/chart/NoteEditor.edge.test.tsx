import type { ReactElement } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { stateViewText } from '../../components/stateViewMessages';
import { I18nProvider } from '../../i18n/I18nProvider';
import { ThemeProvider } from '../../theme/ThemeProvider';
import type { Locale } from '../../i18n/messages';
import { currentRevision } from './domain';
import type { NoteRevision } from './domain';
import { syntheticAlphaChart, syntheticBetaChart } from './fixtures';
import { chartText } from './messages';
import { NoteEditor } from './NoteEditor';

/** Wraps a chart component with the theme and i18n providers used by the app. */
function wrap(ui: ReactElement, locale: Locale = 'en') {
  return render(
    <ThemeProvider>
      <I18nProvider initialLocale={locale}>{ui}</I18nProvider>
    </ThemeProvider>,
  );
}

/** Returns the signed alpha revision fixture. */
const signed = (): NoteRevision => {
  const revision = syntheticAlphaChart.revisions[1];
  if (!revision) {
    throw new Error('missing signed fixture');
  }
  return revision;
};

/** Returns the editable beta draft fixture. */
const draft = (): NoteRevision => {
  const revision = currentRevision(syntheticBetaChart.revisions);
  if (!revision) {
    throw new Error('missing draft fixture');
  }
  return revision;
};

const noop = vi.fn();

/** Builds the minimal NoteEditor props for a given revision. */
function editorProps(revision: NoteRevision, locale: Locale = 'en') {
  return {
    revision,
    history: syntheticAlphaChart.revisions.filter((item) => item.id !== revision.id),
    locale,
    onContentChange: noop,
    onSign: noop,
    onAmend: noop,
    onMarkEnteredInError: noop,
  };
}

/** Synthetic long mixed Arabic/Latin clinical text (no real PHI). */
const longMixed =
  'Synthetic mixed-script note ملاحظة سريرية طويلة ' +
  'patient observation تقييم '.repeat(40) +
  'نهاية end';

/** Returns a revision whose every SOAP field contains the same long mixed value. */
function withLongMixedContent(revision: NoteRevision): NoteRevision {
  return {
    ...revision,
    content: {
      subjective: `SUBJ ${longMixed}`,
      objective: `OBJ ${longMixed}`,
      assessment: `ASSESS ${longMixed}`,
      plan: `PLAN ${longMixed}`,
    },
  };
}

describe('NoteEditor edge cases', () => {
  it('renders very long mixed Arabic/Latin text in every SOAP field for an editable draft', () => {
    const revision = withLongMixedContent(draft());
    wrap(<NoteEditor {...editorProps(revision)} />);

    for (const field of ['subjective', 'objective', 'assessment', 'plan'] as const) {
      const control = screen.getByRole<HTMLTextAreaElement>('textbox', {
        name: chartText('en', field),
      });
      expect(control.readOnly).toBe(false);
      expect(control.value).toBe(revision.content[field]);
      expect(control.value).toContain('ملاحظة سريرية طويلة');
      expect(control.value).toContain('patient observation');
    }
  });

  it('renders very long mixed Arabic/Latin text in every SOAP field for a signed revision', () => {
    const revision = withLongMixedContent(signed());
    wrap(<NoteEditor {...editorProps(revision)} />);

    for (const field of ['subjective', 'objective', 'assessment', 'plan'] as const) {
      const control = screen.getByRole<HTMLTextAreaElement>('textbox', {
        name: chartText('en', field),
      });
      expect(control.readOnly).toBe(true);
      expect(control.value).toBe(revision.content[field]);
      expect(control.value).toContain('ملاحظة سريرية طويلة');
      expect(control.value).toContain('patient observation');
    }
  });

  it('renders RTL Arabic layout with Arabic labels and preserves mixed-script field values', () => {
    const revision = withLongMixedContent(signed());
    wrap(<NoteEditor {...editorProps(revision, 'ar')} />, 'ar');

    expect(document.documentElement.dir).toBe('rtl');
    expect(screen.getByRole('region', { name: chartText('ar', 'clinicalNote') })).toBeTruthy();

    for (const field of ['subjective', 'objective', 'assessment', 'plan'] as const) {
      const control = screen.getByRole<HTMLTextAreaElement>('textbox', {
        name: chartText('ar', field),
      });
      expect(control.value).toBe(revision.content[field]);
      expect(control.value).toContain('نهاية end');
    }
  });

  it('shows conflict recovery actions as words while keeping typed SOAP content visible', () => {
    const onCompare = vi.fn();
    const onReload = vi.fn();
    const onCopy = vi.fn();
    const revision = withLongMixedContent(draft());
    wrap(
      <NoteEditor
        {...editorProps(revision)}
        conflict
        onCompare={onCompare}
        onReload={onReload}
        onCopy={onCopy}
      />,
    );

    const banner = screen.getByRole('alert');
    expect(banner.textContent).toContain(stateViewText('en', 'conflict'));
    expect(banner.textContent).toContain(stateViewText('en', 'conflictDetail'));

    // Recovery actions are worded controls (not color-only indicators).
    fireEvent.click(within(banner).getByRole('button', { name: stateViewText('en', 'compare') }));
    fireEvent.click(within(banner).getByRole('button', { name: stateViewText('en', 'reload') }));
    fireEvent.click(
      within(banner).getByRole('button', { name: stateViewText('en', 'copyMyChanges') }),
    );
    expect(onCompare).toHaveBeenCalledTimes(1);
    expect(onReload).toHaveBeenCalledTimes(1);
    expect(onCopy).toHaveBeenCalledTimes(1);

    // Typed/entered content remains visible in the form fields during conflict.
    for (const field of ['subjective', 'objective', 'assessment', 'plan'] as const) {
      const control = screen.getByRole<HTMLTextAreaElement>('textbox', {
        name: chartText('en', field),
      });
      expect(control.value).toBe(revision.content[field]);
    }
  });
});
