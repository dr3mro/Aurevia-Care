/**
 * Shared application wiring for the Aurevia API process.
 *
 * <p>This package owns Spring configuration that selects infrastructure beans
 * such as the application clock, authorization decision sink and production
 * startup safety checks. It does not own domain rules, persistence, HTTP
 * contracts or tenant data; those belong to the owning domain packages.</p>
 */
package com.aurevia.config;
