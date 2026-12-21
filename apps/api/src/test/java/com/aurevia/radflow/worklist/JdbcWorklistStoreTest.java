package com.aurevia.radflow.worklist;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import java.sql.ResultSet;
import java.sql.Timestamp;
import java.time.Instant;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.util.List;

import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.springframework.jdbc.core.RowMapper;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;

import com.aurevia.radiology.RadTypes.Modality;
import com.aurevia.radiology.RadTypes.Urgency;
import com.aurevia.radflow.worklist.WorklistTypes.WorklistEventType;
import com.aurevia.radflow.worklist.WorklistTypes.WorklistStatus;

/** Covers JDBC mapping and conflict/empty-result branches for the durable worklist store. */
class JdbcWorklistStoreTest {

    private static final String ORG = "11111111-1111-1111-1111-111111111111";
    private static final Instant AT = Instant.parse("2026-11-21T10:00:00Z");

    @Test
    void findCurrent_returns_null_when_empty_and_maps_row_when_present() throws Exception {
        NamedParameterJdbcTemplate jdbc = mock(NamedParameterJdbcTemplate.class);
        JdbcWorklistStore store = new JdbcWorklistStore(jdbc);

        when(jdbc.query(anyString(), any(MapSqlParameterSource.class), any(RowMapper.class)))
                .thenReturn(List.of());
        assertNull(store.findCurrent(ORG, "order-1"));

        WorklistOrder mapped = new WorklistOrder(ORG, "order-1", "site-a", "patient-1", "CT",
                Urgency.ROUTINE, "q", "ref", WorklistStatus.RECEIVED, 1,
                null, null, null, null, null, null, null, null, null, null);
        when(jdbc.query(anyString(), any(MapSqlParameterSource.class), any(RowMapper.class)))
                .thenAnswer(invocation -> {
                    RowMapper<WorklistOrder> mapper = invocation.getArgument(2);
                    ResultSet rs = orderResultSet(false);
                    return List.of(mapper.mapRow(rs, 0));
                });
        WorklistOrder found = store.findCurrent(ORG, "order-1");
        assertEquals(mapped.orderId(), found.orderId());
        assertEquals(WorklistStatus.RECEIVED, found.status());
        assertNull(found.scheduledAt());
        assertNull(found.modality());
    }

    @Test
    void listHistory_and_site_queries_return_mapped_rows() throws Exception {
        NamedParameterJdbcTemplate jdbc = mock(NamedParameterJdbcTemplate.class);
        JdbcWorklistStore store = new JdbcWorklistStore(jdbc);
        when(jdbc.query(anyString(), any(MapSqlParameterSource.class), any(RowMapper.class)))
                .thenAnswer(invocation -> {
                    RowMapper<WorklistOrder> mapper = invocation.getArgument(2);
                    return List.of(mapper.mapRow(orderResultSet(true), 0));
                });

        WorklistOrder history = store.listHistory(ORG, "order-1").get(0);
        assertEquals(WorklistStatus.SCHEDULED, history.status());
        assertEquals(Modality.CT, history.modality());
        assertEquals(AT, history.scheduledAt());
        assertEquals(AT, history.performedAt());
        assertEquals(AT, history.reportedAt());

        WorklistOrder current = store.listCurrentBySite(ORG, "site-a").get(0);
        assertEquals("ACC-1", current.accession());
        assertEquals("ISSUER", current.accessionIssuer());
        assertEquals("study-1", current.studyInstanceUid());
        assertEquals("ws-1", current.workstationRef());
        assertEquals("patient-1", current.verifiedPatientId());
        assertEquals("ACC-1", current.verifiedAccession());
    }

    @Test
    void insertRevision_returns_null_on_conflict_and_row_on_success() throws Exception {
        NamedParameterJdbcTemplate jdbc = mock(NamedParameterJdbcTemplate.class);
        JdbcWorklistStore store = new JdbcWorklistStore(jdbc);
        WorklistOrder revision = new WorklistOrder(ORG, "order-1", "site-a", "patient-1", "CT",
                Urgency.ROUTINE, "q", "ref", WorklistStatus.RECEIVED, 1,
                null, null, null, null, null, null, null, null, null, null);

        when(jdbc.query(anyString(), any(MapSqlParameterSource.class), any(RowMapper.class)))
                .thenReturn(List.of());
        assertNull(store.insertRevision(revision));

        when(jdbc.query(anyString(), any(MapSqlParameterSource.class), any(RowMapper.class)))
                .thenAnswer(invocation -> {
                    RowMapper<WorklistOrder> mapper = invocation.getArgument(2);
                    return List.of(mapper.mapRow(orderResultSet(false), 0));
                });
        assertEquals("order-1", store.insertRevision(revision).orderId());
    }

    @Test
    void appendEvent_and_event_queries_map_rows() throws Exception {
        NamedParameterJdbcTemplate jdbc = mock(NamedParameterJdbcTemplate.class);
        JdbcWorklistStore store = new JdbcWorklistStore(jdbc);
        WorklistEvent event = new WorklistEvent(ORG, WorklistEventType.ORDER_RECEIVED, "order-1", 1,
                "patient-1", "site-a", null, "actor-1", null, AT);

        store.appendEvent(event);
        ArgumentCaptor<MapSqlParameterSource> params = ArgumentCaptor.forClass(MapSqlParameterSource.class);
        verify(jdbc).update(anyString(), params.capture());
        assertEquals("ORDER_RECEIVED", params.getValue().getValue("eventType"));
        assertEquals(AT, ((Timestamp) params.getValue().getValue("occurredAt")).toInstant());

        when(jdbc.query(anyString(), any(MapSqlParameterSource.class), any(RowMapper.class)))
                .thenAnswer(invocation -> {
                    RowMapper<WorklistEvent> mapper = invocation.getArgument(2);
                    ResultSet rs = mock(ResultSet.class);
                    when(rs.getString("organization_id")).thenReturn(ORG);
                    when(rs.getString("event_type")).thenReturn("ORDER_RECEIVED");
                    when(rs.getString("order_id")).thenReturn("order-1");
                    when(rs.getInt("order_version")).thenReturn(1);
                    when(rs.getString("patient_id")).thenReturn("patient-1");
                    when(rs.getString("performing_site_id")).thenReturn("site-a");
                    when(rs.getString("accession")).thenReturn(null);
                    when(rs.getString("actor")).thenReturn("actor-1");
                    when(rs.getString("destination")).thenReturn(null);
                    when(rs.getObject("occurred_at", Timestamp.class)).thenReturn(Timestamp.from(AT));
                    return List.of(mapper.mapRow(rs, 0));
                });

        WorklistEvent listed = store.listEvents(ORG).get(0);
        assertEquals(WorklistEventType.ORDER_RECEIVED, listed.type());
        assertNull(listed.accession());
        assertNull(listed.destination());

        WorklistEvent siteListed = store.listEventsForSite(ORG, "site-a").get(0);
        assertEquals("actor-1", siteListed.actor());
        assertEquals(AT, siteListed.occurredAt());
    }

    @Test
    void event_mapping_rejects_missing_occurrence_time() throws Exception {
        NamedParameterJdbcTemplate jdbc = mock(NamedParameterJdbcTemplate.class);
        JdbcWorklistStore store = new JdbcWorklistStore(jdbc);
        when(jdbc.query(anyString(), any(MapSqlParameterSource.class), any(RowMapper.class)))
                .thenAnswer(invocation -> {
                    RowMapper<WorklistEvent> mapper = invocation.getArgument(2);
                    ResultSet rs = mock(ResultSet.class);
                    when(rs.getString("organization_id")).thenReturn(ORG);
                    when(rs.getString("event_type")).thenReturn("ORDER_RECEIVED");
                    when(rs.getString("order_id")).thenReturn("order-1");
                    when(rs.getInt("order_version")).thenReturn(1);
                    when(rs.getString("patient_id")).thenReturn("patient-1");
                    when(rs.getString("performing_site_id")).thenReturn("site-a");
                    when(rs.getString("accession")).thenReturn("ACC-1");
                    when(rs.getString("actor")).thenReturn("actor-1");
                    when(rs.getString("destination")).thenReturn("dest");
                    when(rs.getObject("occurred_at", Timestamp.class)).thenReturn(null);
                    return List.of(mapper.mapRow(rs, 0));
                });

        assertThrows(NullPointerException.class, () -> store.listEvents(ORG));
    }

    @Test
    void insert_and_append_bind_non_null_optional_fields() {
        NamedParameterJdbcTemplate jdbc = mock(NamedParameterJdbcTemplate.class);
        JdbcWorklistStore store = new JdbcWorklistStore(jdbc);
        WorklistOrder revision = new WorklistOrder(ORG, "order-1", "site-a", "patient-1", "CT",
                Urgency.ROUTINE, "q", "ref", WorklistStatus.PERFORMED, 3,
                AT, Modality.CT, "ACC-1", "ISSUER", "study-1", "ws-1", "patient-1", "ACC-1", AT, AT);
        when(jdbc.query(anyString(), any(MapSqlParameterSource.class), any(RowMapper.class)))
                .thenReturn(List.of(revision));
        assertEquals(Modality.CT, store.insertRevision(revision).modality());

        ArgumentCaptor<MapSqlParameterSource> insertParams = ArgumentCaptor.forClass(MapSqlParameterSource.class);
        verify(jdbc).query(anyString(), insertParams.capture(), any(RowMapper.class));
        MapSqlParameterSource inserted = insertParams.getValue();
        OffsetDateTime expected = OffsetDateTime.ofInstant(AT, ZoneOffset.UTC);
        assertEquals(expected, inserted.getValue("scheduledAt"));
        assertEquals(expected, inserted.getValue("performedAt"));
        assertEquals(expected, inserted.getValue("reportedAt"));
        assertEquals(java.sql.Types.TIMESTAMP_WITH_TIMEZONE, inserted.getSqlType("scheduledAt"));
        assertEquals(java.sql.Types.TIMESTAMP_WITH_TIMEZONE, inserted.getSqlType("performedAt"));
        assertEquals(java.sql.Types.TIMESTAMP_WITH_TIMEZONE, inserted.getSqlType("reportedAt"));

        WorklistEvent event = new WorklistEvent(ORG, WorklistEventType.HANDOFF_RECORDED, "order-1", 3,
                "patient-1", "site-a", "ACC-1", "actor-1", "ref", AT);
        store.appendEvent(event);
        ArgumentCaptor<MapSqlParameterSource> params = ArgumentCaptor.forClass(MapSqlParameterSource.class);
        verify(jdbc).update(anyString(), params.capture());
        assertEquals("ACC-1", params.getValue().getValue("accession"));
        assertEquals("ref", params.getValue().getValue("destination"));
    }

    private static ResultSet orderResultSet(boolean full) throws Exception {
        ResultSet rs = mock(ResultSet.class);
        when(rs.getString("organization_id")).thenReturn(ORG);
        when(rs.getString("order_id")).thenReturn("order-1");
        when(rs.getString("performing_site_id")).thenReturn("site-a");
        when(rs.getString("patient_id")).thenReturn("patient-1");
        when(rs.getString("order_code")).thenReturn("CT");
        when(rs.getString("urgency")).thenReturn("ROUTINE");
        when(rs.getString("clinical_question")).thenReturn("q");
        when(rs.getString("referrer")).thenReturn("ref");
        when(rs.getString("status")).thenReturn(full ? "SCHEDULED" : "RECEIVED");
        when(rs.getInt("version")).thenReturn(full ? 2 : 1);
        when(rs.getObject("scheduled_at", Timestamp.class)).thenReturn(full ? Timestamp.from(AT) : null);
        when(rs.getString("modality")).thenReturn(full ? "CT" : null);
        when(rs.getString("accession")).thenReturn(full ? "ACC-1" : null);
        when(rs.getString("accession_issuer")).thenReturn(full ? "ISSUER" : null);
        when(rs.getString("study_instance_uid")).thenReturn(full ? "study-1" : null);
        when(rs.getString("workstation_ref")).thenReturn(full ? "ws-1" : null);
        when(rs.getString("verified_patient_id")).thenReturn(full ? "patient-1" : null);
        when(rs.getString("verified_accession")).thenReturn(full ? "ACC-1" : null);
        when(rs.getObject("performed_at", Timestamp.class)).thenReturn(full ? Timestamp.from(AT) : null);
        when(rs.getObject("reported_at", Timestamp.class)).thenReturn(full ? Timestamp.from(AT) : null);
        return rs;
    }
}
