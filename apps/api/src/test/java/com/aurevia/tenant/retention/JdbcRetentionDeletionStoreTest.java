package com.aurevia.tenant.retention;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import java.time.Instant;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.springframework.jdbc.BadSqlGrammarException;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.jdbc.core.namedparam.SqlParameterSource;
import org.springframework.transaction.support.TransactionCallback;
import org.springframework.transaction.support.TransactionTemplate;

import com.aurevia.messaging.governance.JdbcMessagingGovernanceStore;
import com.aurevia.messaging.governance.MessagingAuditContract.DeletionEvidence;

/**
 * Deterministic boundary coverage for the atomic retention deletion command.
 *
 * <p>The affected-row sides and a failed evidence append cannot be forced
 * reliably through a real database race, so they are mocked here; the real
 * transaction, FORCE RLS and append-only trigger are proven by
 * {@code RetentionEvidenceIntegrationTest}. All values are synthetic.</p>
 */
class JdbcRetentionDeletionStoreTest {

    private static final String ORG = "11111111-1111-1111-1111-111111111111";
    private static final String RESOURCE = "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa";
    private static final String REASON = "approved retention window";
    private static final String APPROVER = "retention-policy";
    private static final Instant DELETED_AT = Instant.parse("2026-11-30T00:00:00Z");

    private NamedParameterJdbcTemplate jdbc;
    private TransactionTemplate transactions;
    private JdbcMessagingGovernanceStore store;

    /** Mock the JDBC boundary but run the real tenant transaction callback. */
    @BeforeEach
    void setUp() {
        jdbc = mock(NamedParameterJdbcTemplate.class);
        transactions = mock(TransactionTemplate.class);
        when(transactions.execute(any())).thenAnswer(invocation -> {
            TransactionCallback<?> callback = invocation.getArgument(0);
            return callback.doInTransaction(null);
        });
        store = new JdbcMessagingGovernanceStore(jdbc, transactions);
    }

    private static DeletionEvidence evidence() {
        return new DeletionEvidence(ORG, RESOURCE, REASON, APPROVER, DELETED_AT);
    }

    @Test
    void deletionAndEvidenceShareOneTenantTransactionAndNameTheOrganization() {
        when(jdbc.update(anyString(), any(SqlParameterSource.class))).thenReturn(1, 1);

        assertTrue(store.deleteResourceWithEvidence(evidence()));

        ArgumentCaptor<String> sql = ArgumentCaptor.forClass(String.class);
        ArgumentCaptor<SqlParameterSource> parameters = ArgumentCaptor.forClass(SqlParameterSource.class);
        verify(jdbc, times(2)).update(sql.capture(), parameters.capture());
        String delete = sql.getAllValues().get(0);
        String insert = sql.getAllValues().get(1);
        assertTrue(delete.contains("DELETE FROM public.messaging_resource"));
        assertTrue(delete.contains("organization_id"));
        assertEquals(ORG, parameters.getAllValues().get(0).getValue("organizationId"));
        assertEquals(RESOURCE, parameters.getAllValues().get(0).getValue("resourceId"));
        assertTrue(insert.contains("INSERT INTO public.messaging_deletion_evidence"));
        assertTrue(insert.contains("ON CONFLICT (organization_id, resource_id) DO NOTHING"));
        assertEquals(ORG, parameters.getAllValues().get(1).getValue("organizationId"));
        assertEquals(RESOURCE, parameters.getAllValues().get(1).getValue("resourceId"));
        assertEquals(REASON, parameters.getAllValues().get(1).getValue("reason"));
        assertEquals(APPROVER, parameters.getAllValues().get(1).getValue("approvedBy"));
        verify(transactions, times(1)).execute(any());
    }

    @Test
    void noDeletedRowAppendsNoEvidence() {
        when(jdbc.update(anyString(), any(SqlParameterSource.class))).thenReturn(0);

        assertFalse(store.deleteResourceWithEvidence(evidence()));

        ArgumentCaptor<String> sql = ArgumentCaptor.forClass(String.class);
        verify(jdbc, times(1)).update(sql.capture(), any(SqlParameterSource.class));
        assertTrue(sql.getValue().contains("DELETE FROM public.messaging_resource"));
    }

    @Test
    void failedEvidenceAppendEscapesTheTransactionAndAllowsRollback() {
        when(jdbc.update(anyString(), any(SqlParameterSource.class)))
                .thenReturn(1)
                .thenThrow(new BadSqlGrammarException("append", "insert", new java.sql.SQLException("reject")));

        assertThrows(BadSqlGrammarException.class, () -> store.deleteResourceWithEvidence(evidence()));
        verify(transactions, times(1)).execute(any());
    }
}
