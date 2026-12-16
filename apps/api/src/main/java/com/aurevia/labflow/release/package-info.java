/**
 * Release, correction and withdrawal of verified laboratory report revisions.
 *
 * <p>This package owns the HTTP controller, service, command and projection types
 * for releasing a report to clinicians and patients, correcting a released
 * revision, withdrawing an entered-in-error report and reading release history.
 * Durable release state is delegated to the exchange release service while this
 * package records lab-specific viewer notification facts and audit entries.</p>
 *
 * <p>It must not mutate clinical report content, expose patient data in
 * notifications or logs, or bypass the tenant-guarded release service.</p>
 */
package com.aurevia.labflow.release;
