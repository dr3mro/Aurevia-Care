/**
 * Care-unit service profiles, availability, and supervisor counters.
 *
 * <p>This package owns the service-profile domain contract, validation, action
 * matrix, service, HTTP adapter, availability calculator, supervisor snapshot
 * calculator, and persistence boundary. Profiles are tenant-owned, versioned,
 * and named-approved; only an effective approved profile with required staffing
 * and approved channels is served. Time calculations use the unit time zone and
 * produce deterministic availability projections.</p>
 *
 * <p>This package must not expose SQL or HTTP concerns from domain/value types,
 * and it must not bypass tenant scoping, membership or assignment checks,
 * approval rules, or channel-approval fail-closed checks.</p>
 */
package com.aurevia.messaging.service;
