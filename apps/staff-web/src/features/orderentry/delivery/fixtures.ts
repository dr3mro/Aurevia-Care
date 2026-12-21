/**
 * Synthetic delivery fixtures for the order-delivery choice step.
 *
 * Values are deterministic and invented so tests can cover success, failure and
 * ambiguous outcomes without any real partner or patient data.
 */
import type { DeliveryMilestone, SendResult } from './domain';

/** Synthetic Latin-script partner name used by delivery-step rendering tests. */
export const syntheticPartnerName = 'Synthetic Lab Partner';
/** Synthetic Arabic-script partner name used to exercise mixed-script isolation. */
export const syntheticArabicPartnerName = 'شريك المختبر التجريبي';

/** Synthetic recorded timeline for an electronic send that reached the partner. */
export const syntheticTimeline: readonly DeliveryMilestone[] = [
  'placed',
  'transmitted',
  'delivered',
];
/** Synthetic recorded timeline for a print-only handout flow. */
export const syntheticPrintTimeline: readonly DeliveryMilestone[] = ['placed', 'printed'];

/** Synthetic failed send where a retry is explicitly marked safe by policy. */
export const failedSend: SendResult = {
  state: 'failed',
  retrySafe: true,
  correlationId: 'SYN-CORR-42',
};
/** Synthetic failed send where retry is unsafe, so only manual fallback is allowed. */
export const unsafeFailedSend: SendResult = {
  state: 'failed',
  retrySafe: false,
  correlationId: 'SYN-CORR-44',
};
/** Synthetic ambiguous send that requires reconciliation before any resend. */
export const ambiguousSend: SendResult = {
  state: 'ambiguous',
  correlationId: 'SYN-CORR-43',
};
