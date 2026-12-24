/**
 * Authenticated loader for the patient's released prescriptions (RX-02, PAT-02).
 *
 * The loader is the single production caller of the transient prescription
 * store: successful loads replace the held projection, and a failed load leaves
 * no partial clinical data behind. No clinical content is persisted to disk.
 */
import { PRESCRIPTION_COPY } from './messages';
import { isCancelled } from './status';
import { rememberPrescriptions } from './store';
import type { PrescriptionLocale, ReleasedPrescription } from './types';

/**
 * Minimal typed client supplied by the authenticated app shell.
 *
 * The loader depends only on this narrow read capability so it can be tested
 * with a fake client and cannot accidentally perform writes.
 */
export interface ReleasedPrescriptionClient {
  /**
   * Fetch the released prescriptions for the signed-in patient.
   *
   * @returns released prescription projections for the current session
   */
  listReleasedPrescriptions(): Promise<readonly ReleasedPrescription[]>;
}

/**
 * Result of loading prescriptions for display.
 *
 * On failure the prescription list is empty and `error` is a generic message so
 * no partial clinical data is shown.
 */
export interface PrescriptionLoadResult {
  /** Prescriptions safe to render, or empty on failure. */
  readonly prescriptions: readonly ReleasedPrescription[];
  /** Generic user-facing error message, or null on success. */
  readonly error: string | null;
}

/**
 * Load prescriptions for the screen, replacing any failure with a generic
 * message and an empty projection.
 *
 * Cancelled prescriptions are terminal and are excluded before display, so a
 * cancelled item can never be shown with an in-progress or handed-over status.
 *
 * @param client authenticated prescription client
 * @param locale active display locale for the generic error message
 * @returns the prescriptions to show and any generic load error
 */
export async function loadReleasedPrescriptions(
  client: ReleasedPrescriptionClient,
  locale: PrescriptionLocale = 'en',
): Promise<PrescriptionLoadResult> {
  try {
    const released = (await client.listReleasedPrescriptions()).filter(
      (prescription) => !isCancelled(prescription),
    );
    rememberPrescriptions(released);
    return { prescriptions: released, error: null };
  } catch {
    rememberPrescriptions([]);
    return { prescriptions: [], error: PRESCRIPTION_COPY[locale].error };
  }
}
