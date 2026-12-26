/**
 * Patient release decision feature (XCH-06, PAT-02, WEB-09).
 *
 * Exports the release panel for mounting in the chart Results tab and the
 * supporting domain/API/types for tests and composition.
 */
export { PatientReleasePanel } from './PatientReleasePanel';
export type { PatientReleaseApi, PatientReleasePanelProps } from './PatientReleasePanel';
export {
  authorizeRelease,
  correctRelease,
  getRelease,
  getReleaseHistory,
  liftReleaseHold,
  withdrawRelease,
} from './api';
export type { AuthorizeReleaseBody, CorrectBody, LiftHoldBody, WithdrawBody } from './api';
export {
  canCorrect,
  canLiftHold,
  canWithdraw,
  hasReason,
  isTerminal,
  parsePatientRelease,
  parseReleaseEvent,
  parseReleaseHistory,
  parseReleaseKind,
  parseReleaseState,
  validateAuthorizeDraft,
  validateCorrectDraft,
  visibleNow,
} from './domain';
export type {
  AuthorizeDraft,
  AuthorizeValidation,
  CorrectValidation,
  PatientRelease,
  ReleaseEvent,
  ReleaseKind,
  ReleaseState,
} from './domain';
