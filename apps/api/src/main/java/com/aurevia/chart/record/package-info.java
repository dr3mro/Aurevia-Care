/**
 * Patient chart record aggregation and tenant-scoped chart entry workflows.
 *
 * <p>This package owns chart entry value types, action policy, repository/service
 * contracts, and the HTTP adapter for recording and viewing chart facts. It must not
 * depend on clinical note template authoring internals, document object storage
 * adapters, or user-interface components.</p>
 */
package com.aurevia.chart.record;
