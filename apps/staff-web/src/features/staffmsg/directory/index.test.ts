import { describe, expect, expectTypeOf, it } from 'vitest';
import * as directory from './index';
import { DirectoryPage } from './DirectoryPage';
import { RecipientPicker } from './RecipientPicker';
import type * as RecipientPickerTypes from './RecipientPicker';

describe('staff messaging directory public surface', () => {
  it('exports only the public components', () => {
    expect(Object.keys(directory).sort()).toEqual(['DirectoryPage', 'RecipientPicker'].sort());
  });

  it('re-exports each runtime value from its owning module', () => {
    expect(directory.DirectoryPage).toBe(DirectoryPage);
    expect(directory.RecipientPicker).toBe(RecipientPicker);
  });

  it('preserves the public prop type', () => {
    expectTypeOf<directory.RecipientPickerProps>().toEqualTypeOf<RecipientPickerTypes.RecipientPickerProps>();
  });
});
