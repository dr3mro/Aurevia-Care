import { describe, expect, it } from 'vitest';
import {
  assertParity,
  bookingRuleText,
  schedulingAdminMessage,
  schedulingAdminText,
  validationText,
  weekdayText,
} from './messages';

describe('scheduling admin messages', () => {
  it('has parity between locales', () => {
    expect(() => {
      assertParity();
    }).not.toThrow();
  });

  it('resolves plain and interpolated messages', () => {
    expect(schedulingAdminText('en', 'pageTitle')).toBe('Scheduling administration');
    expect(schedulingAdminText('ar', 'pageTitle')).toBe('إدارة الجدولة');
    expect(
      schedulingAdminMessage('en', 'resourceCreated', { code: 'DR-1' }),
    ).toBe('Resource DR-1 created.');
    expect(
      schedulingAdminMessage('en', 'visitTypeCreated', { code: 'FOLLOW_UP', minutes: 20 }),
    ).toBe('Visit type FOLLOW_UP created (20 minutes).');
    expect(
      schedulingAdminMessage('en', 'availabilityAdded', {
        code: 'DR-1',
        weekday: 'Monday',
        start: '09:00',
        end: '17:00',
      }),
    ).toBe('Availability window added for DR-1 (Monday 09:00-17:00).');
  });

  it('resolves weekday, rule and validation labels', () => {
    expect(weekdayText('en', 'weekdayMonday')).toBe('Monday');
    expect(weekdayText('ar', 'weekdayMonday')).toBe('الاثنين');
    expect(bookingRuleText('en', 'ruleWindowOrder')).toContain('end time');
    expect(validationText('en', 'errorDurationMinutes')).toContain('5 to 480');
  });

  it('reports locale bundle drift', () => {
    expect(() =>
      assertParity({
        en: { pageTitle: 'only-one' } as never,
        ar: { pageTitle: 'only-one' } as never,
      }),
    ).toThrow(/scheduling admin .* bundle drift/);
  });
});
