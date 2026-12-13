import { readFileSync, readdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, expectTypeOf, it } from 'vitest';
import * as layout from './index';
import { StaffMessageLayout } from './StaffMessageLayout';
import {
  layoutKeys,
  layoutMessages as sourceLayoutMessages,
  layoutText as sourceLayoutText,
} from './labels';
import type * as StaffMessageLayoutTypes from './StaffMessageLayout';
import type * as LayoutLabelsTypes from './labels';

describe('messaging layout public surface', () => {
  it('exports only the adopted wrapper and its label bundle', () => {
    expect(Object.keys(layout).sort()).toEqual(
      [
        'StaffMessageLayout',
        'layoutKeys',
        'layoutMessages',
        'layoutText',
        'staffMessageLayoutMessages',
        'staffMessageLayoutText',
      ].sort(),
    );
  });

  it('re-exports each runtime value from its owning module', () => {
    expect(layout.StaffMessageLayout).toBe(StaffMessageLayout);
    expect(layout.layoutKeys).toBe(layoutKeys);
    expect(layout.layoutMessages).toBe(sourceLayoutMessages);
    expect(layout.layoutText).toBe(sourceLayoutText);
    expect(layout.staffMessageLayoutMessages).toBe(sourceLayoutMessages);
    expect(layout.staffMessageLayoutText).toBe(sourceLayoutText);
  });

  it('preserves every public type from its owning module', () => {
    expectTypeOf<layout.StaffMessageLayoutProps>().toEqualTypeOf<StaffMessageLayoutTypes.StaffMessageLayoutProps>();
    expectTypeOf<layout.LayoutMessageKey>().toEqualTypeOf<LayoutLabelsTypes.LayoutMessageKey>();
    expectTypeOf<layout.StaffMessageLayoutMessageKey>().toEqualTypeOf<
      'back' | 'listPane' | 'detailPane' | 'composerPane'
    >();
    expectTypeOf<layout.StaffMessageLayoutMessageKey>().toEqualTypeOf<LayoutLabelsTypes.LayoutMessageKey>();
  });

  it('preserves the controlled staff-message wrapper and its label bundle', () => {
    expect(typeof layout.StaffMessageLayout).toBe('function');
    expect(layout.layoutKeys).toContain('composerPane');
    expect(layout.staffMessageLayoutMessages.en.listPane).toBe('Conversations and folders');
    expect(layout.staffMessageLayoutText('en', 'composerPane')).toBe('Message composer');
    expect(layout.layoutText('en', 'back')).toBe('Back to list');
  });
});

describe('RTL-safe layout source', () => {
  it('uses logical styling properties in every feature source file', () => {
    const featureDir = resolve(dirname(fileURLToPath(import.meta.url)));
    const sourceFiles = readdirSync(featureDir).filter(
      (name) =>
        (name.endsWith('.tsx') || name.endsWith('.ts')) &&
        !name.includes('.test.') &&
        name !== 'fixtures.ts',
    );
    expect(sourceFiles.length).toBeGreaterThan(0);
    const physical =
      /margin(Left|Right)|padding(Left|Right)|border(Left|Right)|textAlign:\s*['"](?:left|right)['"]|\b(min|max)?Width\s*:|\bbottom\s*:|overflowX\s*:/;
    for (const name of sourceFiles) {
      const source = readFileSync(`${featureDir}/${name}`, 'utf8');
      expect(source).not.toMatch(physical);
    }
  });
});
