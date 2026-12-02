package com.aurevia.messaging.governance;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

import java.sql.ResultSet;
import java.time.Instant;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.util.List;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.springframework.jdbc.core.RowMapper;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.jdbc.core.namedparam.SqlParameterSource;
import org.springframework.transaction.support.TransactionCallback;
import org.springframework.transaction.support.TransactionTemplate;

import com.aurevia.api.contract.Cursor;
import com.aurevia.messaging.governance.MessagingAuditContract.DeletionEvidence;

/**
 * Deterministic boundary coverage for the Jdbc deletion-evidence read.
 */
class JdbcMessagingGovernanceDeletionEvidenceTest {

    private static final String ORG = "11111111-1111-1111-1111-111111111111";
    private static final Instant DELETED_AT = Instant.parse("2026-11-30T00:00:00Z");

    private NamedParameterJdbcTemplate jdbc;
    private TransactionTemplate transactions;
    private JdbcMessagingGovernanceStore store;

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

    @Test
    void cursorAbsentQueriesAllRowsOrderedByDeletionTime() {
        when(jdbc.query(anyString(), any(SqlParameterSource.class), any(RowMapper.class)))
                .thenReturn(List.of());

        List<DeletionEvidence> result = store.deletionEvidence(ORG, null, 5);

        assertEquals(0, result.size());
        ArgumentCaptor<String> sql = ArgumentCaptor.forClass(String.class);
        org.mockito.Mockito.verify(jdbc).query(sql.capture(), any(SqlParameterSource.class), any(RowMapper.class));
        assertTrue(sql.getValue().contains("ORDER BY deleted_at, resource_id"));
        assertTrue(!sql.getValue().contains("deleted_at >"));
    }

    @Test
    void cursorPresentAddsTenantBoundPredicate() {
        Cursor cursor = new Cursor(ORG, DELETED_AT.toString(), "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa");
        when(jdbc.query(anyString(), any(SqlParameterSource.class), any(RowMapper.class)))
                .thenReturn(List.of());

        store.deletionEvidence(ORG, cursor, 5);

        ArgumentCaptor<String> sql = ArgumentCaptor.forClass(String.class);
        org.mockito.Mockito.verify(jdbc).query(sql.capture(), any(SqlParameterSource.class), any(RowMapper.class));
        assertTrue(sql.getValue().contains("deleted_at >"));
        assertTrue(sql.getValue().contains("resource_id >"));
    }


    @Test
    void rowMapperMapsDeletionEvidenceColumns() throws Exception {
        ResultSet resultSet = mock(ResultSet.class);
        when(resultSet.getString("organization_id")).thenReturn(ORG);
        when(resultSet.getString("resource_id")).thenReturn("aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa");
        when(resultSet.getString("reason")).thenReturn("retention");
        when(resultSet.getString("approved_by")).thenReturn("retention-policy");
        when(resultSet.getObject("deleted_at", OffsetDateTime.class))
                .thenReturn(OffsetDateTime.parse("2026-11-30T00:00:00Z"));

        when(jdbc.query(anyString(), any(SqlParameterSource.class), any(org.springframework.jdbc.core.RowMapper.class)))
                .thenAnswer(invocation -> {
                    org.springframework.jdbc.core.RowMapper<?> mapper = invocation.getArgument(2);
                    return List.of(mapper.mapRow(resultSet, 0));
                });

        List<DeletionEvidence> result = store.deletionEvidence(ORG, null, 5);

        assertEquals(1, result.size());
        assertEquals(ORG, result.get(0).organizationId());
        assertEquals("aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa", result.get(0).resourceId());
        assertEquals("retention", result.get(0).reason());
        assertEquals("retention-policy", result.get(0).approvedBy());
        assertEquals(DELETED_AT, result.get(0).deletedAt());
    }

}

