import { describe, expect, it } from 'vitest';
import {
  formatInstructionLines,
  initialPublishDraft,
  isUnitAdminEmpty,
  parseInstructionLines,
  parseProfileHistory,
  parseServiceAvailability,
  parseServiceProfile,
  parseSupervisorSnapshot,
  splitCommaList,
  splitWindowLines,
  validateApprovalNote,
  validatePublishDraft,
} from './domain';
import type { PublishProfileDraft, ServiceProfile, UnitAdminData } from './domain';

function makeProfile(overrides: Partial<ServiceProfile> = {}): ServiceProfile {
  return {
    id: 'profile-1',
    organizationId: 'org-1',
    unitId: 'unit-1',
    version: 2,
    status: 'draft',
    hours: { zone: 'Africa/Cairo', windows: [{ day: 'MONDAY', start: '09:00', end: '17:00' }] },
    responseTargetMinutes: 30,
    topics: ['appointments'],
    urgentInstructions: [{ language: 'en', value: 'Call urgent line' }],
    queueOwner: 'Nurse A',
    backupCoverage: ['Nurse B'],
    escalationChannel: 'phone',
    urgentChannel: 'phone',
    downtimeChannel: 'sms',
    createdBy: 'admin-1',
    approvedBy: null,
    approvedAt: null,
    approvalNote: null,
    effectiveFrom: '2026-01-01T00:00:00Z',
    createdAt: '2026-01-01T00:00:00Z',
    ...overrides,
  };
}

function makeDraft(overrides: Partial<PublishProfileDraft> = {}): PublishProfileDraft {
  return {
    timeZone: 'Africa/Cairo',
    windowsText: 'MONDAY|09:00|17:00',
    responseTargetMinutes: '30',
    queueOwner: 'Nurse A',
    backupCoverageText: 'Nurse B',
    escalationChannel: 'phone',
    urgentChannel: 'phone',
    downtimeChannel: 'sms',
    topicsText: 'appointments',
    urgentInstructionsText: 'en|Call urgent line',
    effectiveFrom: '2026-01-01T00:00:00Z',
    expectedVersion: 1,
    ...overrides,
  };
}

describe('units domain parsers', () => {
  it('parses a service profile', () => {
    expect(parseServiceProfile(makeProfile())).toEqual(makeProfile());
  });

  it('rejects malformed service profile', () => {
    expect(parseServiceProfile(null)).toBeNull();
    expect(parseServiceProfile({})).toBeNull();
    expect(parseServiceProfile({ ...makeProfile(), status: 'bad' })).toBeNull();
    expect(parseServiceProfile({ ...makeProfile(), hours: null })).toBeNull();
    expect(parseServiceProfile({ ...makeProfile(), hours: { zone: 'UTC', windows: [null] } })).toBeNull();
    expect(parseServiceProfile({ ...makeProfile(), hours: { zone: 'UTC', windows: [{ day: 'MONDAY', start: '09:00' }] } })).toBeNull();
    expect(parseServiceProfile({ ...makeProfile(), hours: { zone: 1, windows: [] } })).toBeNull();
    expect(parseServiceProfile({ ...makeProfile(), hours: { zone: 'UTC', windows: {} } })).toBeNull();
    expect(parseServiceProfile({ ...makeProfile(), topics: [1] })).toBeNull();
    expect(parseServiceProfile({ ...makeProfile(), urgentInstructions: [{ language: 'en' }] })).toBeNull();
    expect(parseServiceProfile({ ...makeProfile(), urgentInstructions: [null] })).toBeNull();
    expect(parseServiceProfile({ ...makeProfile(), version: '2' })).toBeNull();
    expect(parseServiceProfile({ ...makeProfile(), backupCoverage: 'x' })).toBeNull();
    expect(parseServiceProfile({ ...makeProfile(), approvedBy: 1 })).toBeNull();
    expect(parseServiceProfile({ ...makeProfile(), approvedAt: 1 })).toBeNull();
    expect(parseServiceProfile({ ...makeProfile(), approvalNote: 1 })).toBeNull();
    expect(parseServiceProfile({ ...makeProfile(), responseTargetMinutes: '30' })).toBeNull();
  });

  it('rejects service profile with each required string field missing/bad', () => {
    for (const field of ['id', 'organizationId', 'unitId', 'queueOwner', 'escalationChannel', 'urgentChannel', 'downtimeChannel', 'createdBy', 'effectiveFrom', 'createdAt'] as const) {
      expect(parseServiceProfile({ ...makeProfile(), [field]: undefined })).toBeNull();
    }
  });

  it('parses profile history', () => {
    expect(parseProfileHistory({ versions: [makeProfile()] })).toEqual({ versions: [makeProfile()] });
    expect(parseProfileHistory({})).toBeNull();
    expect(parseProfileHistory({ versions: [{}] })).toBeNull();
  });

  it('parses availability', () => {
    expect(parseServiceAvailability({ open: true, nextHandlingAt: null, timeZone: 'UTC' })).toEqual({
      open: true,
      nextHandlingAt: null,
      timeZone: 'UTC',
    });
    expect(parseServiceAvailability({ open: false, nextHandlingAt: '2026-01-02T00:00:00Z', timeZone: 'UTC' })).toEqual({
      open: false,
      nextHandlingAt: '2026-01-02T00:00:00Z',
      timeZone: 'UTC',
    });
    expect(parseServiceAvailability(null)).toBeNull();
    expect(parseServiceAvailability({ open: 'yes', nextHandlingAt: null, timeZone: 'UTC' })).toBeNull();
    expect(parseServiceAvailability({ open: true, nextHandlingAt: 1, timeZone: 'UTC' })).toBeNull();
    expect(parseServiceAvailability({ open: true, nextHandlingAt: null })).toBeNull();
  });

  it('parses supervisor snapshot', () => {
    const snapshot = {
      organizationId: 'org-1',
      unitId: 'unit-1',
      backlog: 2,
      unassigned: 1,
      failedNotifications: 0,
      overdueResponses: 3,
      generatedAt: '2026-01-01T00:00:00Z',
    };
    expect(parseSupervisorSnapshot(snapshot)).toEqual(snapshot);
    expect(parseSupervisorSnapshot(null)).toBeNull();
    expect(parseSupervisorSnapshot({ ...snapshot, backlog: '2' })).toBeNull();
  });

  it('rejects supervisor snapshot with each required field bad/missing', () => {
    const snapshot = {
      organizationId: 'org-1',
      unitId: 'unit-1',
      backlog: 2,
      unassigned: 1,
      failedNotifications: 0,
      overdueResponses: 3,
      generatedAt: '2026-01-01T00:00:00Z',
    };
    for (const field of ['organizationId', 'unitId', 'generatedAt'] as const) {
      expect(parseSupervisorSnapshot({ ...snapshot, [field]: 1 })).toBeNull();
    }
    for (const field of ['backlog', 'unassigned', 'failedNotifications', 'overdueResponses'] as const) {
      expect(parseSupervisorSnapshot({ ...snapshot, [field]: 'x' })).toBeNull();
    }
  });
});

describe('units domain helpers', () => {
  it('splits comma and window lines', () => {
    expect(splitCommaList('a, b,, c ')).toEqual(['a', 'b', 'c']);
    expect(splitWindowLines('MONDAY|09:00|17:00\n\nTUESDAY|09:00|17:00')).toEqual([
      'MONDAY|09:00|17:00',
      'TUESDAY|09:00|17:00',
    ]);
  });

  it('parses and formats instruction lines', () => {
    expect(parseInstructionLines('en|Call\n\nar|اتصل\nbad\n|x\nen|')).toEqual([
      { language: 'en', value: 'Call' },
      { language: 'ar', value: 'اتصل' },
    ]);
    expect(formatInstructionLines([{ language: 'en', value: 'Call' }])).toBe('en|Call');
  });

  it('validates publish draft', () => {
    expect(validatePublishDraft(makeDraft())).toEqual({ ok: true });
    expect(validatePublishDraft(makeDraft({ timeZone: ' ' }))).toEqual({ ok: false, reason: 'missing-time-zone' });
    expect(validatePublishDraft(makeDraft({ windowsText: ' \n ' }))).toEqual({ ok: false, reason: 'missing-windows' });
    expect(validatePublishDraft(makeDraft({ responseTargetMinutes: '0' }))).toEqual({ ok: false, reason: 'invalid-response-target' });
    expect(validatePublishDraft(makeDraft({ responseTargetMinutes: 'x' }))).toEqual({ ok: false, reason: 'invalid-response-target' });
    expect(validatePublishDraft(makeDraft({ queueOwner: '' }))).toEqual({ ok: false, reason: 'missing-queue-owner' });
    expect(validatePublishDraft(makeDraft({ escalationChannel: '' }))).toEqual({ ok: false, reason: 'missing-escalation' });
    expect(validatePublishDraft(makeDraft({ urgentChannel: '' }))).toEqual({ ok: false, reason: 'missing-urgent-channel' });
    expect(validatePublishDraft(makeDraft({ downtimeChannel: '' }))).toEqual({ ok: false, reason: 'missing-downtime-channel' });
    expect(validatePublishDraft(makeDraft({ effectiveFrom: '' }))).toEqual({ ok: false, reason: 'missing-effective-from' });
  });

  it('validates approval note', () => {
    expect(validateApprovalNote('ok')).toEqual({ ok: true });
    expect(validateApprovalNote('  ')).toEqual({ ok: false, reason: 'missing-note' });
  });

  it('detects empty admin data', () => {
    const empty: UnitAdminData = {
      history: { versions: [] },
      availability: null,
      supervisor: { organizationId: 'o', unitId: 'u', backlog: 0, unassigned: 0, failedNotifications: 0, overdueResponses: 0, generatedAt: '2026-01-01T00:00:00Z' },
    };
    expect(isUnitAdminEmpty(empty)).toBe(true);
    expect(isUnitAdminEmpty({ ...empty, availability: { open: true, nextHandlingAt: null, timeZone: 'UTC' } })).toBe(false);
    expect(isUnitAdminEmpty({ ...empty, history: { versions: [makeProfile()] } })).toBe(false);
  });

  it('builds initial publish draft', () => {
    expect(initialPublishDraft(undefined, null)).toMatchObject({ timeZone: '', expectedVersion: null });
    const draft = initialPublishDraft(makeProfile(), 2);
    expect(draft.timeZone).toBe('Africa/Cairo');
    expect(draft.windowsText).toContain('MONDAY|09:00|17:00');
    expect(draft.expectedVersion).toBe(2);
    expect(draft.urgentInstructionsText).toContain('en|Call urgent line');
  });
});
