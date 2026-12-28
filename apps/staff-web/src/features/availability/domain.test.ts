import { describe, expect, it } from 'vitest';
import {
  SUPPORTED_BOOKING_RULES,
  WEEKDAY_OPTIONS,
  isEndAfterStart,
  isValidLocalTime,
  normalizeCode,
  parseDurationMinutes,
  parseWeekday,
  validateAvailabilityDraft,
  validateResourceDraft,
  validateVisitTypeDraft,
} from './domain';

describe('scheduling admin domain', () => {
  it('normalizes codes by trimming', () => {
    expect(normalizeCode('  MAIN  ')).toBe('MAIN');
  });

  it('validates a resource draft', () => {
    expect(
      validateResourceDraft({
        facilityCode: 'MAIN',
        kind: 'clinician',
        code: 'DR-1',
        displayName: 'Dr. One',
      }),
    ).toEqual({});
  });

  it('rejects invalid resource fields', () => {
    expect(
      validateResourceDraft({
        facilityCode: '',
        kind: 'clinician',
        code: 'bad code',
        displayName: '',
      }),
    ).toEqual({
      facilityCode: 'errorFacilityCode',
      code: 'errorResourceCode',
      displayName: 'errorDisplayName',
    });
  });

  it('rejects long display name', () => {
    expect(
      validateResourceDraft({
        facilityCode: 'MAIN',
        kind: 'room',
        code: 'R1',
        displayName: 'x'.repeat(201),
      }),
    ).toEqual({ displayName: 'errorDisplayName' });
  });

  it('parses valid durations and rejects invalid ones', () => {
    expect(parseDurationMinutes('15')).toBe(15);
    expect(parseDurationMinutes('5')).toBe(5);
    expect(parseDurationMinutes('480')).toBe(480);
    expect(parseDurationMinutes(' 30 ')).toBe(30);
    expect(parseDurationMinutes('')).toBeUndefined();
    expect(parseDurationMinutes('0')).toBeUndefined();
    expect(parseDurationMinutes('4')).toBeUndefined();
    expect(parseDurationMinutes('481')).toBeUndefined();
    expect(parseDurationMinutes('1.5')).toBeUndefined();
    expect(parseDurationMinutes('abc')).toBeUndefined();
    // An oversized digit string parses to Infinity in JS; it must be rejected by the range guard.
    expect(parseDurationMinutes('9'.repeat(400))).toBeUndefined();
  });

  it('validates visit type draft', () => {
    expect(validateVisitTypeDraft({ code: 'follow-up', durationMinutes: '20' })).toEqual({});
    expect(validateVisitTypeDraft({ code: '', durationMinutes: '999' })).toEqual({
      code: 'errorVisitTypeCode',
      durationMinutes: 'errorDurationMinutes',
    });
  });

  it('parses weekdays', () => {
    expect(parseWeekday('1')).toBe(1);
    expect(parseWeekday('7')).toBe(7);
    expect(parseWeekday('0')).toBeUndefined();
    expect(parseWeekday('8')).toBeUndefined();
    expect(parseWeekday('x')).toBeUndefined();
  });

  it('validates local time format', () => {
    expect(isValidLocalTime('09:00')).toBe(true);
    expect(isValidLocalTime('23:59')).toBe(true);
    expect(isValidLocalTime('00:00')).toBe(true);
    expect(isValidLocalTime('24:00')).toBe(false);
    expect(isValidLocalTime('9:00')).toBe(false);
    expect(isValidLocalTime('09:60')).toBe(false);
    expect(isValidLocalTime('bad')).toBe(false);
  });

  it('compares end after start', () => {
    expect(isEndAfterStart('09:00', '17:00')).toBe(true);
    expect(isEndAfterStart('09:00', '09:00')).toBe(false);
    expect(isEndAfterStart('17:00', '09:00')).toBe(false);
  });

  it('validates availability draft and catches order', () => {
    expect(
      validateAvailabilityDraft({ weekday: '1', startLocal: '09:00', endLocal: '17:00' }),
    ).toEqual({});
    expect(
      validateAvailabilityDraft({ weekday: '0', startLocal: 'bad', endLocal: 'nope' }),
    ).toEqual({
      weekday: 'errorWeekday',
      startLocal: 'errorStartLocal',
      endLocal: 'errorEndLocal',
    });
    expect(
      validateAvailabilityDraft({ weekday: '2', startLocal: '17:00', endLocal: '09:00' }),
    ).toEqual({ endLocal: 'errorWindowOrder' });
    // start is valid but end is invalid: report end format error only, never window-order.
    expect(
      validateAvailabilityDraft({ weekday: '2', startLocal: '09:00', endLocal: 'bad' }),
    ).toEqual({ endLocal: 'errorEndLocal' });
  });

  it('exposes weekday options and booking rules for the UI', () => {
    expect(WEEKDAY_OPTIONS).toHaveLength(7);
    expect(WEEKDAY_OPTIONS[0]).toEqual({ value: 1, key: 'weekdayMonday' });
    expect(WEEKDAY_OPTIONS[6]).toEqual({ value: 7, key: 'weekdaySunday' });
    expect(SUPPORTED_BOOKING_RULES).toContain('ruleFacilityLocalTime');
  });
});
