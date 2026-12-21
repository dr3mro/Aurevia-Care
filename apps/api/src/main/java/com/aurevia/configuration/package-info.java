/**
 * Tenant configuration drafts, approvals and effective-version reads.
 *
 * <p>This package owns configuration entry values, append-only history
 * projection, and the service/repository boundary that enforces key validation,
 * authorization, approval separation, effective-date selection and audit
 * recording. It does not own HTTP controllers, database schema, or unrelated
 * domain workflows.</p>
 */
package com.aurevia.configuration;
