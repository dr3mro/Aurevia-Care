import { describe, expect, it } from 'vitest';
import {
  canAddAddendum,
  canPublish,
  checkStudyContext,
  currentRevision,
  currentStudyInstanceUid,
  draftFromRevision,
  emptyDraft,
  hasText,
  isOpenAddendum,
  isSigned,
  markOverdue,
  openAddenda,
  overdueVersionSet,
  revisionLabel,
  hasCriticalFinding,
} from './domain';
import type { AddendumReceiptView, ImagingReport, InterpretationRevision, ReportDraft } from './domain';

function revision(overrides: Partial<InterpretationRevision> = {}): InterpretationRevision {
  return {
    organizationId: 'org-1',
    orderId: 'ord-1',
    version: 1,
    supersedesVersion: null,
    kind: 'INITIAL',
    patientId: 'pat-1',
    studyInstanceUid: 'study-1',
    technique: 'CT',
    comparison: 'None',
    findings: 'Finding',
    impression: 'Impression',
    followUp: 'Follow up',
    signer: 'dr-1',
    attestation: 'I attest',
    signedAt: '2026-01-01T00:00:00Z',
    templateVersion: 'v1',
    reason: null,
    ...overrides,
  };
}

function report(overrides: Partial<ImagingReport> = {}): ImagingReport {
  return {
    organizationId: 'org-1',
    orderId: 'ord-1',
    patientId: 'pat-1',
    referrer: 'ref-1',
    version: 1,
    revisions: [revision()],
    addenda: [],
    ...overrides,
  };
}

function receipt(overrides: Partial<AddendumReceiptView> = {}): AddendumReceiptView {
  return {
    organizationId: 'org-1',
    orderId: 'ord-1',
    version: 2,
    referrer: 'ref-1',
    notifiedAt: '2026-01-01T00:00:00Z',
    state: 'OPEN',
    acknowledgedAt: null,
    acknowledgedBy: null,
    overdue: false,
    ...overrides,
  };
}

function draft(overrides: Partial<ReportDraft> = {}): ReportDraft {
  return {
    referrer: 'ref-1',
    patientId: 'pat-1',
    studyInstanceUid: 'study-1',
    technique: 'CT',
    comparison: 'None',
    findings: 'Finding',
    impression: 'Impression',
    followUp: 'Follow up',
    attestation: 'I attest',
    signedAt: '2026-01-01T00:00:00Z',
    templateVersion: 'v1',
    reason: '',
    ...overrides,
  };
}

describe('radreport domain', () => {
  it('builds an empty draft with optional context', () => {
    expect(emptyDraft()).toMatchObject({ referrer: '', patientId: '', templateVersion: 'v1' });
    expect(emptyDraft({ referrer: 'r', patientId: 'p', studyInstanceUid: 's' })).toMatchObject({
      referrer: 'r',
      patientId: 'p',
      studyInstanceUid: 's',
    });
  });

  it('detects text presence', () => {
    expect(hasText('x')).toBe(true);
    expect(hasText('  ')).toBe(false);
    expect(hasText('')).toBe(false);
  });

  it('checks study context when no context is known', () => {
    expect(checkStudyContext({ patientId: 'p', studyInstanceUid: 's' }, undefined)).toEqual({
      ok: true,
      patientMatches: true,
      studyMatches: true,
    });
  });

  it('checks study context matches and mismatches', () => {
    const context = { patientId: 'pat-1', studyInstanceUid: 'study-1' };
    expect(checkStudyContext({ patientId: 'pat-1', studyInstanceUid: 'study-1' }, context)).toEqual({
      ok: true,
      patientMatches: true,
      studyMatches: true,
    });
    expect(checkStudyContext({ patientId: 'wrong', studyInstanceUid: 'study-1' }, context)).toEqual({
      ok: false,
      patientMatches: false,
      studyMatches: true,
    });
    expect(checkStudyContext({ patientId: 'pat-1', studyInstanceUid: 'wrong' }, context)).toEqual({
      ok: false,
      patientMatches: true,
      studyMatches: false,
    });
    expect(checkStudyContext({ patientId: 'wrong', studyInstanceUid: 'wrong' }, context)).toEqual({
      ok: false,
      patientMatches: false,
      studyMatches: false,
    });
  });

  it('allows null context fields as unknown', () => {
    expect(
      checkStudyContext({ patientId: 'p', studyInstanceUid: 's' }, { patientId: null, studyInstanceUid: null }),
    ).toEqual({ ok: true, patientMatches: true, studyMatches: true });
  });
});

describe('radreport domain guards and projections', () => {
  it('allows publish only for a complete signed draft with no existing report', () => {
    expect(canPublish(undefined, draft())).toBe(true);
    expect(canPublish(report(), draft())).toBe(false);
  });

  it('rejects publish when required fields are missing', () => {
    expect(canPublish(undefined, draft({ referrer: '' }))).toBe(false);
    expect(canPublish(undefined, draft({ patientId: '' }))).toBe(false);
    expect(canPublish(undefined, draft({ studyInstanceUid: '' }))).toBe(false);
    expect(canPublish(undefined, draft({ technique: '' }))).toBe(false);
    expect(canPublish(undefined, draft({ comparison: '' }))).toBe(false);
    expect(canPublish(undefined, draft({ findings: '' }))).toBe(false);
    expect(canPublish(undefined, draft({ impression: '' }))).toBe(false);
    expect(canPublish(undefined, draft({ followUp: '' }))).toBe(false);
    expect(canPublish(undefined, draft({ attestation: '' }))).toBe(false);
    expect(canPublish(undefined, draft({ signedAt: '' }))).toBe(false);
    expect(canPublish(undefined, draft({ templateVersion: '' }))).toBe(false);
  });

  it('rejects publish when context mismatches', () => {
    expect(canPublish(undefined, draft({ patientId: 'wrong' }), { patientId: 'pat-1', studyInstanceUid: 'study-1' })).toBe(false);
  });

  it('allows addendum only when report exists, reason present, and context matches', () => {
    expect(canAddAddendum(report(), draft({ reason: 'Clarify' }))).toBe(true);
    expect(canAddAddendum(undefined, draft({ reason: 'Clarify' }))).toBe(false);
    expect(canAddAddendum(report(), draft({ reason: '' }))).toBe(false);
    expect(canAddAddendum(report(), draft({ reason: 'Clarify', patientId: 'wrong' }))).toBe(false);
    expect(canAddAddendum(report(), draft({ reason: 'Clarify', studyInstanceUid: 'wrong' }))).toBe(false);
  });

  it('rejects addendum when required signed fields are missing', () => {
    expect(canAddAddendum(report(), draft({ reason: 'r', attestation: '' }))).toBe(false);
    expect(canAddAddendum(report(), draft({ reason: 'r', signedAt: '' }))).toBe(false);
    expect(canAddAddendum(report(), draft({ reason: 'r', technique: '' }))).toBe(false);
    expect(canAddAddendum(report(), draft({ reason: 'r', comparison: '' }))).toBe(false);
    expect(canAddAddendum(report(), draft({ reason: 'r', findings: '' }))).toBe(false);
    expect(canAddAddendum(report(), draft({ reason: 'r', impression: '' }))).toBe(false);
    expect(canAddAddendum(report(), draft({ reason: 'r', followUp: '' }))).toBe(false);
    expect(canAddAddendum(report(), draft({ reason: 'r', templateVersion: '' }))).toBe(false);
    expect(canAddAddendum(report(), draft({ reason: 'r', patientId: '' }))).toBe(false);
    expect(canAddAddendum(report(), draft({ reason: 'r', studyInstanceUid: '' }))).toBe(false);
  });

  it('returns current revision and study uid', () => {
    const r = report({ revisions: [revision(), revision({ version: 2, kind: 'ADDENDUM', studyInstanceUid: 'study-2' })] });
    expect(currentRevision(r)?.version).toBe(2);
    expect(currentStudyInstanceUid(r)).toBe('study-2');
    expect(currentRevision(report({ revisions: [] }))).toBeUndefined();
    expect(currentStudyInstanceUid(report({ revisions: [] }))).toBeNull();
  });

  it('treats report as signed when current revision has signedAt', () => {
    expect(isSigned(report())).toBe(true);
    expect(isSigned(undefined)).toBe(false);
    expect(isSigned(report({ revisions: [revision({ signedAt: null })] }))).toBe(false);
    expect(isSigned(report({ revisions: [revision({ signedAt: '' })] }))).toBe(false);
    expect(isSigned(report({ revisions: [] }))).toBe(false);
  });

  it('identifies open addenda and filters them', () => {
    const open = receipt({ state: 'OPEN' });
    const ack = receipt({ state: 'ACKNOWLEDGED', version: 3 });
    expect(isOpenAddendum(open)).toBe(true);
    expect(isOpenAddendum(ack)).toBe(false);
    expect(openAddenda([open, ack])).toEqual([open]);
  });

  it('marks overdue by version set for an order', () => {
    const receipts = [receipt({ version: 2 }), receipt({ version: 3 })];
    const overdue = overdueVersionSet([receipt({ version: 3 }), receipt({ orderId: 'other', version: 9 })], 'ord-1');
    expect([...overdue]).toEqual([3]);
    expect(markOverdue(receipts, overdue)).toEqual([
      { ...receipts[0], overdue: false },
      { ...receipts[1], overdue: true },
    ]);
  });

  it('projects a draft from a revision and clears stale addendum reason', () => {
    expect(draftFromRevision(revision({ reason: 'r' }), 'ref-1')).toEqual({
      referrer: 'ref-1',
      patientId: 'pat-1',
      studyInstanceUid: 'study-1',
      technique: 'CT',
      comparison: 'None',
      findings: 'Finding',
      impression: 'Impression',
      followUp: 'Follow up',
      attestation: 'I attest',
      signedAt: '2026-01-01T00:00:00Z',
      templateVersion: 'v1',
      reason: '',
    });
    expect(
      draftFromRevision(
        revision({
          patientId: null,
          studyInstanceUid: null,
          technique: null,
          comparison: null,
          findings: null,
          impression: null,
          followUp: null,
          attestation: null,
          signedAt: null,
          templateVersion: null,
          reason: null,
        }),
        'ref-1',
      ),
    ).toEqual({
      referrer: 'ref-1',
      patientId: '',
      studyInstanceUid: '',
      technique: '',
      comparison: '',
      findings: '',
      impression: '',
      followUp: '',
      attestation: '',
      signedAt: '',
      templateVersion: 'v1',
      reason: '',
    });
  });

  it('formats revision labels', () => {
    expect(revisionLabel({ version: 2, kind: 'ADDENDUM' })).toBe('v2 ADDENDUM');
  });

  it('detects critical findings from draft text', () => {
    expect(hasCriticalFinding({ findings: 'Critical pneumothorax', impression: '' })).toBe(true);
    expect(hasCriticalFinding({ findings: '', impression: 'CRITICAL value' })).toBe(true);
    expect(hasCriticalFinding({ findings: 'Normal', impression: 'No acute disease' })).toBe(false);
  });
});
