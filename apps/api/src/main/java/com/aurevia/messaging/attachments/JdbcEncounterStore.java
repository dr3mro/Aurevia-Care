package com.aurevia.messaging.attachments;

import java.util.Optional;

import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.stereotype.Repository;
import org.springframework.transaction.support.TransactionTemplate;

/**
 * PostgreSQL-backed encounter-to-patient ownership verifier.
 *
 * <p>V107 owns the tenant-owned encounter table and its forced row-level
 * security. Every read runs in the tenant-guarded transaction, which binds
 * {@code app.current_org()} after the transaction opens, so a foreign encounter
 * is concealed rather than returned.</p>
 */
@Repository
public class JdbcEncounterStore implements EncounterStore {

    private final NamedParameterJdbcTemplate jdbc;
    private final TransactionTemplate transactions;

    /**
     * Create the PostgreSQL encounter store.
     *
     * @param jdbc         shared named-parameter JDBC template
     * @param transactions tenant-guarded transaction template
     */
    public JdbcEncounterStore(NamedParameterJdbcTemplate jdbc, TransactionTemplate transactions) {
        this.jdbc = jdbc;
        this.transactions = transactions;
    }

    /** {@inheritDoc} */
    @Override
    public Optional<String> patientId(String organizationId, String encounterId) {
        return transactions.execute(status -> jdbc.query("""
                SELECT patient_id::text
                  FROM public.encounter
                 WHERE organization_id = CAST(:organizationId AS uuid)
                   AND id = CAST(:encounterId AS uuid)
                """, new MapSqlParameterSource()
                        .addValue("organizationId", organizationId)
                        .addValue("encounterId", encounterId),
                (resultSet, rowNumber) -> resultSet.getString("patient_id"))
                .stream().findFirst());
    }

}
