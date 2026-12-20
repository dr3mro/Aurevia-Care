/**
 * Patient-visible prescription projection (RX-02, PAT-02).
 *
 * Only the plain status projection and the events needed to derive it are held
 * here. No rendered clinical bytes, credential or durable record is part of this
 * model, so the app never keeps a persistent clinical cache.
 */

/** Display locale for the prescription screen (UX-01). */
export type PrescriptionLocale = 'en' | 'ar';

/**
 * Transmission and pharmacy events tracked separately for a prescription (RX-02).
 *
 * Pharmacy acceptance and dispensing evidence are deliberately distinct kinds:
 * acceptance is not evidence that medicine was handed over.
 */
export type PrescriptionEventKind =
  | 'submitted'
  | 'deliveryConfirmed'
  | 'accepted'
  | 'clarificationRequested'
  | 'rejected'
  | 'renewal'
  | 'cancelled'
  | 'dispensingEvidence';

/**
 * One append-only event with its actor and UTC instant (synthetic in fixtures).
 *
 * Events are the source of truth for deriving the plain patient status; the
 * screen never infers status from free text.
 */
export interface PrescriptionEvent {
  /** Event kind used by status derivation. */
  readonly kind: PrescriptionEventKind;
  /** UTC instant when the event occurred (ISO-8601 string). */
  readonly at: string;
  /** Actor label recorded with the event (synthetic in fixtures). */
  readonly actor: string;
}

/**
 * One released prescription shown to the patient.
 *
 * This projection contains only what the patient screen needs: a stable id,
 * a human reference, a plain medication label, language, and the event history.
 * Rendered clinical bytes/credentials are intentionally absent.
 */
export interface ReleasedPrescription {
  /** Stable prescription identifier within the patient projection. */
  readonly prescriptionId: string;
  /** Stable submission identifier shown so the patient can match it to their prescription. */
  readonly reference: string;
  /** Plain medication label; never a rendered clinical document. */
  readonly medicationLabel: string;
  /** Language of this projection, used for RTL/LTR layout decisions. */
  readonly language: PrescriptionLocale;
  /** Append-only events used to derive the plain status word. */
  readonly events: readonly PrescriptionEvent[];
}

/** The four plain status words a patient may see (RX-02). */
export type PrescriptionStatus = 'sent' | 'accepted' | 'needsCheck' | 'handedOver';
