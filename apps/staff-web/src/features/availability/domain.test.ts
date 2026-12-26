import { describe, expect, it } from 'vitest';
import {
  WEEKDAYS,
  hasErrors,
  isValidCode,
  isValidLocalTime,
  normalizeCode,
  parseDurationMinutes,
  parseWeekday,
  validateAvailabilityDraft,
  validateResourceDraft,
  validateVisitTypeDraft,
  weekdayLabelKey,
} from './domain';

describe('availability domain', () => {
  it('normalizes codes by trimming', () => {
    expect(normalizeCode('  MAIN  ')).toBe('MAIN');
  });

  it('validates facility/resource/visit codes by backend format', () => {
    expect(isValidCode('MAIN')).toBe(true);
    expect(isValidCode('ROOM_1-A')).toBe(true);
    expect(isValidCode('AB')).toBe(true);
    expect(isValidCode('A2345678901234567890123456789012')).toBe(true); // 32
    expect(isValidCode('')).toBe(false);
    expect(isValidCode('A')).toBe(false);
    expect(isValidCode('A23456789012345678901234567890123')).toBe(false); // 33
    expect(isValidCode('main')).toBe(false);
    expect(isValidCode('BAD CODE')).toBe(false);
    expect(isValidCode('BAD.CODE')).toBe(false);
  });

  it('validates local wall-clock times without Date parsing', () => {
    expect(isValidLocalTime('09:00')).toBe(true);
    expect(isValidLocalTime('23:59')).toBe(true);
    expect(isValidLocalTime('00:00')).toBe(true);
    expect(isValidLocalTime('02:30')).toBe(true);
    expect(isValidLocalTime('02:30:00')).toBe(true);
    expect(isValidLocalTime(' 09:15 ')).toBe(true);
    expect(isValidLocalTime('24:00')).toBe(false);
    expect(isValidLocalTime('09:60')).toBe(false);
    expect(isValidLocalTime('9:00')).toBe(false);
    expect(isValidLocalTime('nope')).toBe(false);
    expect(isValidLocalTime('')).toBe(false);
  });

  it('parses duration minutes within backend bounds 5-480', () => {
    expect(parseDurationMinutes('5')).toBe(5);
    expect(parseDurationMinutes('480')).toBe(480);
    expect(parseDurationMinutes('30')).toBe(30);
    expect(parseDurationMinutes(' 15 ')).toBe(15);
    expect(parseDurationMinutes('4')).toBeUndefined();
    expect(parseDurationMinutes('481')).toBeUndefined();
    expect(parseDurationMinutes('0')).toBeUndefined();
    expect(parseDurationMinutes('-1')).toBeUndefined();
    expect(parseDurationMinutes('1.5')).toBeUndefined();
    expect(parseDurationMinutes('abc')).toBeUndefined();
    expect(parseDurationMinutes('')).toBeUndefined();
  });

  it('parses ISO weekdays 1-7', () => {
    expect(parseWeekday('1')).toBe(1);
    expect(parseWeekday('7')).toBe(7);
    expect(parseWeekday('0')).toBeUndefined();
    expect(parseWeekday('8')).toBeUndefined();
    expect(parseWeekday('1.0')).toBeUndefined();
    expect(parseWeekday('')).toBeUndefined();
    expect(parseWeekday('x')).toBeUndefined();
  });

  it('exposes weekday constants and message keys', () => {
    expect(WEEKDAYS).toEqual([1, 2, 3, 4, 5, 6, 7]);
    expect(weekdayLabelKey(1)).toBe('monday');
    expect(weekdayLabelKey(2)).toBe('tuesday');
    expect(weekdayLabelKey(3)).toBe('wednesday');
    expect(weekdayLabelKey(4)).toBe('thursday');
    expect(weekdayLabelKey(5)).toBe('friday');
    expect(weekdayLabelKey(6)).toBe('saturday');
    expect(weekdayLabelKey(7)).toBe('sunday');
    expect(weekdayLabelKey(0)).toBe('monday');
  });

  it('validates resource drafts and reports field errors', () => {
    expect(validateResourceDraft({ facilityCode: 'MAIN', kind: 'clinician', code: 'DR_1', displayName: 'Dr One' })).toEqual({});
    expect(
      validateResourceDraft({ facilityCode: 'MAIN', kind: 'clinician', code: 'DR_1', displayName: ` ${'A'.repeat(200)} ` }),
    ).toEqual({});
    expect(
      validateResourceDraft({ facilityCode: 'MAIN', kind: 'clinician', code: 'DR_1', displayName: 'A'.repeat(201) }),
    ).toEqual({
      displayName: 'displayNameTooLong',
    });
    expect(validateResourceDraft({ facilityCode: '', kind: 'room', code: '', displayName: '' })).toEqual({
      facilityCode: 'fieldRequired',
      code: 'fieldRequired',
      displayName: 'fieldRequired',
    });
    expect(validateResourceDraft({ facilityCode: 'main', kind: 'clinician', code: 'bad code', displayName: 'Name' })).toEqual({
      facilityCode: 'invalidCode',
      code: 'invalidCode',
    });
  });

  it('validates availability drafts including time format and ordering', () => {
    expect(validateAvailabilityDraft({ resourceCode: 'DR_1', weekday: '1', startLocal: '09:00', endLocal: '17:00' })).toEqual({});
    expect(validateAvailabilityDraft({ resourceCode: 'DR_1', weekday: '7', startLocal: '02:30', endLocal: '03:30' })).toEqual({});
    expect(validateAvailabilityDraft({ resourceCode: 'DR_1', weekday: '1', startLocal: '09:00', endLocal: '09:00:01' })).toEqual({});
    expect(validateAvailabilityDraft({ resourceCode: 'DR_1', weekday: '1', startLocal: '17:00', endLocal: '09:00' })).toEqual({
      endLocal: 'invalidWindow',
    });
    expect(validateAvailabilityDraft({ resourceCode: 'DR_1', weekday: '1', startLocal: '09:00', endLocal: '09:00' })).toEqual({
      endLocal: 'invalidWindow',
    });
    expect(validateAvailabilityDraft({ resourceCode: 'DR_1', weekday: '1', startLocal: '09:00:30', endLocal: '09:00' })).toEqual({
      endLocal: 'invalidWindow',
    });
    expect(validateAvailabilityDraft({ resourceCode: 'DR_1', weekday: '1', startLocal: ' 09:00 ', endLocal: '09:00' })).toEqual({
      endLocal: 'invalidWindow',
    });
    expect(validateAvailabilityDraft({ resourceCode: '', weekday: '0', startLocal: '', endLocal: '' })).toEqual({
      resourceCode: 'fieldRequired',
      weekday: 'invalidWeekday',
      startLocal: 'fieldRequired',
      endLocal: 'fieldRequired',
    });
    expect(validateAvailabilityDraft({ resourceCode: 'DR_1', weekday: '2', startLocal: '9:00', endLocal: '25:00' })).toEqual({
      startLocal: 'invalidLocalTime',
      endLocal: 'invalidLocalTime',
    });
    expect(validateAvailabilityDraft({ resourceCode: 'DR_1', weekday: '2', startLocal: '9:00', endLocal: '17:00' })).toEqual({
      startLocal: 'invalidLocalTime',
    });
    expect(validateAvailabilityDraft({ resourceCode: 'DR_1', weekday: '2', startLocal: '09:00', endLocal: '25:00' })).toEqual({
      endLocal: 'invalidLocalTime',
    });
  });

  it('validates visit type drafts with duration bounds', () => {
    expect(validateVisitTypeDraft({ code: 'FOLLOW_UP', durationMinutes: '30' })).toEqual({});
    expect(validateVisitTypeDraft({ code: '', durationMinutes: '' })).toEqual({
      code: 'fieldRequired',
      durationMinutes: 'invalidDuration',
    });
    expect(validateVisitTypeDraft({ code: 'bad', durationMinutes: '4' })).toEqual({
      code: 'invalidCode',
      durationMinutes: 'invalidDuration',
    });
    expect(validateVisitTypeDraft({ code: 'OK', durationMinutes: '481' })).toEqual({
      durationMinutes: 'invalidDuration',
    });
  });

  it('detects presence of errors', () => {
    expect(hasErrors({})).toBe(false);
    expect(hasErrors({ code: 'fieldRequired' })).toBe(true);
  });
});
