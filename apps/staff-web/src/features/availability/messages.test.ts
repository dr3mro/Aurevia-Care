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

  it('drops unused keys and documents BookingRules keys and ranges', () => {
    const keys: readonly string[] = availabilityKeys;
    expect(keys).not.toContain('noResources');
    expect(keys).not.toContain('visitTypeCreated');
    expect(keys).not.toContain('resourceKindLabel');
    expect(availabilityMessages.en.invalidWindow).toContain('later than');
    expect(availabilityMessages.en.displayNameTooLong).toContain('200');
    expect(availabilityMessages.en.requestFailedKept).not.toContain('Check the fields');
    expect(availabilityMessages.en.ruleMinNotice).toContain('booking.min_notice_minutes');
    expect(availabilityMessages.en.ruleMaxAdvance).toContain('booking.max_advance_days');
    expect(availabilityMessages.en.ruleHoldMinutes).toContain('booking.hold_minutes');
    expect(availabilityMessages.ar.ruleMinNotice).toContain('booking.min_notice_minutes');
    expect(availabilityMessages.ar.ruleMaxAdvance).toContain('booking.max_advance_days');
    expect(availabilityMessages.ar.ruleHoldMinutes).toContain('booking.hold_minutes');
  });
});
