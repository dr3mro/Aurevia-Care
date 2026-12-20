/**
 * Presentation helpers for released report projections.
 *
 * These functions format/derive display-only values and never fetch data, store
 * credentials, or change release state.
 */
import type { ReleasedReport } from './types';

/**
 * Build the correction context shown beside a released revision (PAT-02, XCH-06).
 *
 * Both parts must be present: a reason without the replaced revision, or a revision without a
 * reason, would be ambiguous for a patient reading their chart.
 *
 * @param report released report projection to describe
 * @returns correction label, or null when not a complete correction pair
 */
export function correctionLabel(report: ReleasedReport): string | null {
  if (report.correctionReason === null || report.supersedesRevision === null) {
    return null;
  }
  return `Corrected revision ${report.supersedesRevision} — ${report.correctionReason}`;
}

/**
 * Whether the report must be laid out right-to-left (UX-01).
 *
 * @param report released report projection whose language controls direction
 * @returns true for Arabic reports
 */
export function isRtl(report: ReleasedReport): boolean {
  return report.language === 'ar';
}
