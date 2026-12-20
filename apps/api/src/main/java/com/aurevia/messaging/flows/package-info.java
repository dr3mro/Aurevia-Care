/**
 * Patient-flow presentation policy projection for mobile clients.
 *
 * <p>This package owns server-authored locale, direction, platform wording,
 * approved generic notice selection, and access-audit facts for patient-flow
 * presentation. The client renders these values but does not decide
 * authorization or clinical content.
 *
 * <p>It must not depend on enrollment, governance, or clinical record mutation
 * packages; it reads approved policy/membership inputs through its own store
 * boundary and exposes presentation values only.
 */
package com.aurevia.messaging.flows;
