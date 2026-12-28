import { describe, expect, it } from 'vitest';
import { unitsKeys, unitsMessages, unitsText } from './messages';

describe('units messages', () => {
  it('has parity between en and ar', () => {
    expect(Object.keys(unitsMessages.en).sort()).toEqual([...unitsKeys].sort());
    expect(Object.keys(unitsMessages.ar).sort()).toEqual([...unitsKeys].sort());
  });

  it('returns a label', () => {
    expect(unitsText('en', 'unitsAdmin')).toContain('Care unit');
    expect(unitsText('ar', 'unitsAdmin')).toContain('وحدة');
  });
});
