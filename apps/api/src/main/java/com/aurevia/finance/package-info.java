/**
 * Self-pay finance domain for invoices, ledger entries and reconciliation.
 *
 * <p>This package owns itemized invoices, append-only payment/credit/refund
 * ledger facts, void decisions and finance-only reconciliation totals. It must
 * not depend on clinical note or therapy internals, must not expose clinical
 * narratives in finance responses, and must not perform money arithmetic with
 * floating-point types; all amounts are integer minor units.</p>
 */
package com.aurevia.finance;
