/**
 * Physical-therapy episode workflow domain.
 *
 * <p>This package owns referral acceptance, evaluation, outcome readings,
 * interventions, clinical notes, summaries and return acknowledgments for a
 * therapy episode. It must not depend on finance or staff-invitation internals
 * and must not bypass tenant scoping, version preconditions or clinical-note
 * immutability rules enforced by the service and persistence boundary.</p>
 */
package com.aurevia.therapy;
