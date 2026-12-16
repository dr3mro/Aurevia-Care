package com.aurevia.audit;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyInt;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.ArgumentMatchers.isNull;
import static org.mockito.Mockito.doAnswer;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import java.util.List;

import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.transaction.TransactionStatus;
import org.springframework.transaction.support.TransactionCallback;
import org.springframework.transaction.support.TransactionTemplate;

import com.aurevia.api.ApiException;
import com.aurevia.authz.ActionPolicy;
import com.aurevia.tenant.TenantContext;

/**
 * Edge-case coverage for {@link AuditService#query} (OPS-02, ARC-02).
 *
 * <p>These tests pin input boundaries and denial shapes the existing audit tests do not
 * exercise. They assert only behavior the current code has today. Cases with no matching
 * service input (version precondition, idempotency key, tenant-id lookup argument,
 * facility time-zone field) are recorded as not applicable in the task notes rather than
 * fabricated here.</p>
 */
class AuditServiceEdgeCasesTest {

    private static final String ORG = "11111111-1111-1111-1111-111111111111";
    private static final String ACTOR = "admin-a";

    private AuditRepository repository;
    private TransactionTemplate transactions;
    private AuditService service;

    /** Wires a service with mocked repository/transaction and a bound tenant context. */
    @BeforeEach
    void setUp() {
        repository = mock(AuditRepository.class);
        transactions = mock(TransactionTemplate.class);
        service = new AuditService(repository, new ActionPolicy(), transactions);
        doAnswer(invocation -> {
            TransactionCallback<?> callback = invocation.getArgument(0);
            return callback.doInTransaction(mock(TransactionStatus.class));
        }).when(transactions).execute(any());
        TenantContext.set(new TenantContext(ORG, ACTOR, AuditRepository.PURPOSE, "corr-edge"));
    }

    /** Clears thread-bound tenant context to avoid leaking state between tests. */
    @AfterEach
    void tearDown() {
        TenantContext.clear();
    }

    private void authorized() {
        when(repository.hasActiveMembership(ACTOR)).thenReturn(true);
        when(repository.activeRoles(ACTOR)).thenReturn(List.of("tenant_admin"));
    }

    @Test
    void emptyStringInputsUseDefaults() {
        authorized();
        when(repository.query(isNull(), eq(51), isNull(), isNull(), isNull(), isNull(), isNull()))
                .thenReturn(List.of());

        AuditPage page = service.query("", "", "", "", "", "", "");

        assertEquals(List.of(), page.events());
        assertNull(page.nextCursor());
        verify(repository).query(isNull(), eq(51), isNull(), isNull(), isNull(), isNull(), isNull());
    }

    @Test
    void maxLengthFiltersAndBoundaryLimitsAreAccepted() {
        authorized();
        String maxFilter = "A".repeat(64);
        when(repository.query(eq(1L), eq(2), eq(maxFilter), eq(maxFilter), eq(maxFilter), isNull(), isNull()))
                .thenReturn(List.of());

        // limit=1 (minimum) with cursor=1 (minimum positive) and 64-char filters.
        AuditPage minPage = service.query("1", "1", maxFilter, maxFilter, maxFilter, null, null);
        assertEquals(List.of(), minPage.events());
        verify(repository).query(eq(1L), eq(2), eq(maxFilter), eq(maxFilter), eq(maxFilter), isNull(), isNull());

        when(repository.query(isNull(), eq(201), isNull(), isNull(), isNull(), isNull(), isNull()))
                .thenReturn(List.of());
        // limit=200 (maximum) is accepted.
        AuditPage maxPage = service.query(null, "200", null, null, null, null, null);
        assertEquals(List.of(), maxPage.events());
        verify(repository).query(isNull(), eq(201), isNull(), isNull(), isNull(), isNull(), isNull());
    }

    @Test
    void arabicRightToLeftMarkAndEmojiFiltersAreRejected() {
        ApiException arabic = assertThrows(ApiException.class,
                () -> service.query(null, null, "مرحبا", null, null, null, null));
        assertEquals(422, arabic.status());
        assertEquals("INVALID_ACTION", arabic.code());

        ApiException rtl = assertThrows(ApiException.class,
                () -> service.query(null, null, null, "OK\u200F", null, null, null));
        assertEquals(422, rtl.status());
        assertEquals("INVALID_OUTCOME", rtl.code());

        ApiException emoji = assertThrows(ApiException.class,
                () -> service.query(null, null, null, null, "TYPE😀", null, null));
        assertEquals(422, emoji.status());
        assertEquals("INVALID_RESOURCETYPE", emoji.code());
    }

    @Test
    void unknownRoleIsDeniedAndAudited() {
        when(repository.hasActiveMembership(ACTOR)).thenReturn(true);
        when(repository.activeRoles(ACTOR)).thenReturn(List.of("nurse"));

        ApiException denial = assertThrows(ApiException.class,
                () -> service.query(null, null, null, null, null, null, null));

        assertEquals(403, denial.status());
        assertEquals("FORBIDDEN", denial.code());
        verify(repository).appendAudit(TenantContext.current(), "AUDIT_READ", "ALL", "DENIED");
        verify(repository, never()).query(any(), anyInt(), any(), any(), any(), any(), any());
    }

    @Test
    void midnightDstMomentAndOffsetInstantsAreNormalized() {
        authorized();
        when(repository.query(isNull(), eq(51), isNull(), isNull(), isNull(),
                eq("2026-03-29T00:00:00Z"), eq("2026-03-29T01:00:00Z"))).thenReturn(List.of());

        // Midnight UTC and a UTC instant on the EU DST spring-forward day are accepted.
        service.query(null, null, null, null, null, "2026-03-29T00:00:00Z", "2026-03-29T01:00:00Z");

        // A +02:00 facility-local offset normalizes to the same UTC instant.
        service.query(null, null, null, null, null, "2026-03-29T02:00:00+02:00", "2026-03-29T03:00:00+02:00");
        verify(repository, times(2)).query(isNull(), eq(51), isNull(), isNull(), isNull(),
                eq("2026-03-29T00:00:00Z"), eq("2026-03-29T01:00:00Z"));
    }
}
