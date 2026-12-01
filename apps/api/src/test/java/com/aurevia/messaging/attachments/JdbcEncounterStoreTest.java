package com.aurevia.messaging.attachments;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.sql.ResultSet;
import java.sql.SQLException;
import java.util.List;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentMatchers;
import org.springframework.jdbc.core.RowMapper;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.jdbc.core.namedparam.SqlParameterSource;
import org.springframework.transaction.support.TransactionCallback;
import org.springframework.transaction.support.TransactionTemplate;

class JdbcEncounterStoreTest {

    private static final String ORG = "11111111-1111-1111-1111-111111111111";
    private static final String ENCOUNTER = "cccccccc-cccc-cccc-cccc-cccccccccccc";
    private static final String PATIENT = "pat-1";

    private NamedParameterJdbcTemplate jdbc;
    private JdbcEncounterStore store;
    private boolean present;

    @BeforeEach
    void setUp() {
        jdbc = org.mockito.Mockito.mock(NamedParameterJdbcTemplate.class);
        TransactionTemplate transactions = org.mockito.Mockito.mock(TransactionTemplate.class);
        org.mockito.Mockito.when(transactions.execute(org.mockito.Mockito.any())).thenAnswer(invocation -> {
            TransactionCallback<?> callback = invocation.getArgument(0);
            return callback.doInTransaction(null);
        });
        store = new JdbcEncounterStore(jdbc, transactions);
        present = true;
        org.mockito.Mockito.when(jdbc.query(org.mockito.Mockito.anyString(),
                org.mockito.Mockito.any(SqlParameterSource.class),
                org.mockito.ArgumentMatchers.<RowMapper<Object>>any())).thenAnswer(invocation -> {
            if (!present) {
                return List.of();
            }
            ResultSet row = org.mockito.Mockito.mock(ResultSet.class);
            org.mockito.Mockito.when(row.getString("patient_id")).thenReturn(PATIENT);
            RowMapper<Object> mapper = invocation.getArgument(2);
            return List.of(mapper.mapRow(row, 1));
        });
    }

    @Test
    void patientIdIsPresentWhenRowExists() {
        assertEquals(java.util.Optional.of(PATIENT), store.patientId(ORG, ENCOUNTER));
    }

    @Test
    void patientIdIsEmptyWhenNoRowExists() {
        present = false;
        assertTrue(store.patientId(ORG, ENCOUNTER).isEmpty());
    }
}
