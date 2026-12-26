import { describe, expect, it } from 'vitest';
import { availabilityKeys, availabilityMessages, availabilityText } from './messages';

describe('availability message bundles', () => {
  it('carries every declared key in both languages', () => {
    expect(Object.keys(availabilityMessages.en).sort()).toEqual([...availabilityKeys].sort());
    expect(Object.keys(availabilityMessages.ar).sort()).toEqual([...availabilityKeys].sort());
  });

  it('keeps every label non-empty in both languages', () => {
    for (const key of availabilityKeys) {
      expect(availabilityMessages.en[key].length).toBeGreaterThan(0);
      expect(availabilityMessages.ar[key].length).toBeGreaterThan(0);
    }
  });

  it('looks up a label for the active locale', () => {
    expect(availabilityText('en', 'pageTitle')).toBe('Scheduling administration');
    expect(availabilityText('ar', 'pageTitle')).toBe('إدارة الجدولة');
  });
});
