package com.aurevia.radflow.worklist;

import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Timestamp;
import java.sql.Types;
import java.time.Instant;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.util.List;
import java.util.Locale;
import java.util.Objects;

import org.springframework.jdbc.core.RowMapper;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.stereotype.Component;

import com.aurevia.radiology.RadTypes.Modality;
import com.aurevia.radiology.RadTypes.Urgency;
import com.aurevia.radflow.worklist.WorklistTypes.WorklistEventType;
import com.aurevia.radflow.worklist.WorklistTypes.WorklistStatus;

/**
 * Tenant-guarded JDBC implementation of the durable radiology worklist port.
 *
 * <p>Every statement binds the active organization explicitly and forced row-level security confines it
 * further. Revision inserts are idempotent under concurrency: the tenant-scoped primary key lets exactly
 * one worker append a given version, and an empty {@code RETURNING} result tells the caller the version
 * already exists (a duplicate receive or a stale command).</p>
 */
@Component
public final class JdbcWorklistStore implements WorklistStore {

    private static final String REVISION_COLUMNS = """
            organization_id::text AS organization_id, order_id, performing_site_id, patient_id, order_code,
            urgency, clinical_question, referrer, status, version, scheduled_at, modality, accession,
            accession_issuer, study_instance_uid, workstation_ref, verified_patient_id, verified_accession,
            performed_at, reported_at
            """;
    private static final String EVENT_COLUMNS = """
            organization_id::text AS organization_id, event_type, order_id, order_version, patient_id,
            performing_site_id, accession, actor, destination, occurred_at
            """;
    private static final RowMapper<WorklistOrder> ORDER_MAPPER = JdbcWorklistStore::mapOrder;
    private static final RowMapper<WorklistEvent> EVENT_MAPPER = JdbcWorklistStore::mapEvent;

    private final NamedParameterJdbcTemplate jdbc;

    /**
     * Create the store over the shared JDBC boundary.
     *
     * @param jdbc shared named-parameter JDBC template
     */
    public JdbcWorklistStore(NamedParameterJdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    /**
     * {@inheritDoc}
     */
    @Override
    public WorklistOrder findCurrent(String organizationId, String orderId) {
        List<WorklistOrder> rows = jdbc.query("SELECT " + REVISION_COLUMNS
                + " FROM public.radflow_worklist_order_revision"
                + " WHERE organization_id = CAST(:organizationId AS uuid)"
                + " AND order_id = :orderId"
                + " ORDER BY version DESC LIMIT 1",
                new MapSqlParameterSource().addValue("organizationId", organizationId)
                        .addValue("orderId", orderId),
                ORDER_MAPPER);
        return rows.isEmpty() ? null : rows.get(0);
    }

    /**
     * {@inheritDoc}
     */
    @Override
    public List<WorklistOrder> listHistory(String organizationId, String orderId) {
        return List.copyOf(jdbc.query("SELECT " + REVISION_COLUMNS
                + " FROM public.radflow_worklist_order_revision"
                + " WHERE organization_id = CAST(:organizationId AS uuid)"
                + " AND order_id = :orderId"
                + " ORDER BY version ASC",
                new MapSqlParameterSource().addValue("organizationId", organizationId)
                        .addValue("orderId", orderId),
                ORDER_MAPPER));
    }

    /**
     * {@inheritDoc}
     */
    @Override
    public List<WorklistOrder> listCurrentBySite(String organizationId, String performingSiteId) {
        return List.copyOf(jdbc.query("SELECT " + REVISION_COLUMNS
                + " FROM (SELECT DISTINCT ON (order_id) " + REVISION_COLUMNS
                + " FROM public.radflow_worklist_order_revision"
                + " WHERE organization_id = CAST(:organizationId AS uuid)"
                + " AND performing_site_id = :performingSiteId"
                + " ORDER BY order_id, version DESC) current_orders",
                new MapSqlParameterSource().addValue("organizationId", organizationId)
                        .addValue("performingSiteId", performingSiteId),
                ORDER_MAPPER));
    }

    /**
     * {@inheritDoc}
     */
    @Override
    public WorklistOrder insertRevision(WorklistOrder revision) {
        List<WorklistOrder> inserted = jdbc.query("""
                INSERT INTO public.radflow_worklist_order_revision
                    (organization_id, order_id, version, performing_site_id, patient_id, order_code, urgency,
                     clinical_question, referrer, status, scheduled_at, modality, accession, accession_issuer,
                     study_instance_uid, workstation_ref, verified_patient_id, verified_accession, performed_at,
                     reported_at)
                VALUES (CAST(:organizationId AS uuid), :orderId, :version, :performingSiteId, :patientId,
                        :orderCode, :urgency, :clinicalQuestion, :referrer, :status, :scheduledAt, :modality,
                        :accession, :accessionIssuer, :studyInstanceUid, :workstationRef, :verifiedPatientId,
                        :verifiedAccession, :performedAt, :reportedAt)
                ON CONFLICT (organization_id, order_id, version) DO NOTHING
                RETURNING organization_id::text AS organization_id, order_id, performing_site_id, patient_id,
                        order_code, urgency, clinical_question, referrer, status, version, scheduled_at, modality,
                        accession, accession_issuer, study_instance_uid, workstation_ref, verified_patient_id,
                        verified_accession, performed_at, reported_at
                """, revisionParams(revision), ORDER_MAPPER);
        return inserted.isEmpty() ? null : inserted.get(0);
    }

    /**
     * {@inheritDoc}
     */
    @Override
    public void appendEvent(WorklistEvent event) {
        jdbc.update("""
                INSERT INTO public.radflow_worklist_event
                    (organization_id, event_type, order_id, order_version, patient_id, performing_site_id,
                     accession, actor, destination, occurred_at)
                VALUES (CAST(:organizationId AS uuid), :eventType, :orderId, :orderVersion, :patientId,
                        :performingSiteId, :accession, :actor, :destination, :occurredAt)
                """, new MapSqlParameterSource()
                .addValue("organizationId", event.organizationId())
                .addValue("eventType", event.type().name())
                .addValue("orderId", event.orderId())
                .addValue("orderVersion", event.orderVersion())
                .addValue("patientId", event.patientId())
                .addValue("performingSiteId", event.performingSiteId())
                .addValue("accession", event.accession(), Types.VARCHAR)
                .addValue("actor", event.actor())
                .addValue("destination", event.destination(), Types.VARCHAR)
                .addValue("occurredAt", Timestamp.from(event.occurredAt())));
    }

    /**
     * {@inheritDoc}
     */
    @Override
    public List<WorklistEvent> listEvents(String organizationId) {
        return List.copyOf(jdbc.query("SELECT " + EVENT_COLUMNS
                + " FROM public.radflow_worklist_event"
                + " WHERE organization_id = CAST(:organizationId AS uuid)"
                + " ORDER BY occurred_at ASC, event_id ASC",
                new MapSqlParameterSource().addValue("organizationId", organizationId),
                EVENT_MAPPER));
    }

    /**
     * {@inheritDoc}
     */
    @Override
    public List<WorklistEvent> listEventsForSite(String organizationId, String performingSiteId) {
        return List.copyOf(jdbc.query("SELECT " + EVENT_COLUMNS
                + " FROM public.radflow_worklist_event"
                + " WHERE organization_id = CAST(:organizationId AS uuid)"
                + " AND performing_site_id = :performingSiteId"
                + " ORDER BY occurred_at ASC, event_id ASC",
                new MapSqlParameterSource().addValue("organizationId", organizationId)
                        .addValue("performingSiteId", performingSiteId),
                EVENT_MAPPER));
    }

    private static MapSqlParameterSource revisionParams(WorklistOrder revision) {
        return new MapSqlParameterSource()
                .addValue("organizationId", revision.organizationId())
                .addValue("orderId", revision.orderId())
                .addValue("version", revision.version())
                .addValue("performingSiteId", revision.performingSiteId())
                .addValue("patientId", revision.patientId())
                .addValue("orderCode", revision.orderCode())
                .addValue("urgency", revision.urgency().name())
                .addValue("clinicalQuestion", revision.clinicalQuestion())
                .addValue("referrer", revision.referrer())
                .addValue("status", revision.status().name())
                .addValue("scheduledAt", timestamp(revision.scheduledAt()), Types.TIMESTAMP_WITH_TIMEZONE)
                .addValue("modality", revision.modality() == null ? null : revision.modality().name(), Types.VARCHAR)
                .addValue("accession", revision.accession(), Types.VARCHAR)
                .addValue("accessionIssuer", revision.accessionIssuer(), Types.VARCHAR)
                .addValue("studyInstanceUid", revision.studyInstanceUid(), Types.VARCHAR)
                .addValue("workstationRef", revision.workstationRef(), Types.VARCHAR)
                .addValue("verifiedPatientId", revision.verifiedPatientId(), Types.VARCHAR)
                .addValue("verifiedAccession", revision.verifiedAccession(), Types.VARCHAR)
                .addValue("performedAt", timestamp(revision.performedAt()), Types.TIMESTAMP_WITH_TIMEZONE)
                .addValue("reportedAt", timestamp(revision.reportedAt()), Types.TIMESTAMP_WITH_TIMEZONE);
    }

    private static OffsetDateTime timestamp(Instant value) {
        return value == null ? null : OffsetDateTime.ofInstant(value, ZoneOffset.UTC);
    }

    private static WorklistOrder mapOrder(ResultSet resultSet, int rowNumber) throws SQLException {
        return new WorklistOrder(
                resultSet.getString("organization_id"),
                resultSet.getString("order_id"),
                resultSet.getString("performing_site_id"),
                resultSet.getString("patient_id"),
                resultSet.getString("order_code"),
                Urgency.valueOf(resultSet.getString("urgency").toUpperCase(Locale.ROOT)),
                resultSet.getString("clinical_question"),
                resultSet.getString("referrer"),
                WorklistStatus.valueOf(resultSet.getString("status").toUpperCase(Locale.ROOT)),
                resultSet.getInt("version"),
                instant(resultSet, "scheduled_at"),
                modality(resultSet),
                resultSet.getString("accession"),
                resultSet.getString("accession_issuer"),
                resultSet.getString("study_instance_uid"),
                resultSet.getString("workstation_ref"),
                resultSet.getString("verified_patient_id"),
                resultSet.getString("verified_accession"),
                instant(resultSet, "performed_at"),
                instant(resultSet, "reported_at"));
    }

    private static WorklistEvent mapEvent(ResultSet resultSet, int rowNumber) throws SQLException {
        return new WorklistEvent(
                resultSet.getString("organization_id"),
                WorklistEventType.valueOf(resultSet.getString("event_type").toUpperCase(Locale.ROOT)),
                resultSet.getString("order_id"),
                resultSet.getInt("order_version"),
                resultSet.getString("patient_id"),
                resultSet.getString("performing_site_id"),
                resultSet.getString("accession"),
                resultSet.getString("actor"),
                resultSet.getString("destination"),
                Objects.requireNonNull(instant(resultSet, "occurred_at"),
                        "a stored worklist event must carry its occurrence time"));
    }

    private static Modality modality(ResultSet resultSet) throws SQLException {
        String value = resultSet.getString("modality");
        return value == null ? null : Modality.valueOf(value.toUpperCase(Locale.ROOT));
    }

    private static Instant instant(ResultSet resultSet, String column) throws SQLException {
        Timestamp value = resultSet.getObject(column, Timestamp.class);
        return value == null ? null : value.toInstant();
    }
}
