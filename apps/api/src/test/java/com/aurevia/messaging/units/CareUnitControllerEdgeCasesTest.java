package com.aurevia.messaging.units;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import java.time.Instant;
import java.util.List;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;

import com.aurevia.messaging.units.MessagingContract.ConnectRequest;
import com.aurevia.messaging.units.MessagingContract.ConnectionContext;
import com.aurevia.messaging.units.MessagingContract.ConnectionList;
import com.aurevia.messaging.units.MessagingContract.ConnectionState;
import com.aurevia.messaging.units.MessagingContract.PatientUnitConnection;

/**
 * Edge-case delegation tests for the thin MSG-01 / ARC-02 HTTP adapter.
 *
 * <p>The controller has no validation, authorization, tenant, version, idempotency
 * or time logic; those decisions live in
 * {@link com.aurevia.messaging.units.CareUnitDirectoryService}. These tests assert only current
 * pass-through behavior for boundary and Unicode inputs that the adapter can receive,
 * so a future accidental guard in the controller becomes visible. They do not assert
 * service-owned rejection semantics.</p>
 */
class CareUnitControllerEdgeCasesTest {

    private static final String ORG = "11111111-1111-1111-1111-111111111111";
    private static final String PATIENT = "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa";
    private static final String UNIT = "cccccccc-cccc-cccc-cccc-cccccccccccc";

    private CareUnitDirectoryService service;
    private CareUnitController controller;

    @BeforeEach
    void setUp() {
        service = mock(CareUnitDirectoryService.class);
        controller = new CareUnitController(service);
    }

    @Test
    void connectDelegatesNullAndEmptyRequestFieldsUnchanged() {
        ConnectRequest nullFields = new ConnectRequest(null, null, null, null);
        PatientUnitConnection connection = connection("dddddddd-dddd-dddd-dddd-dddddddddddd", PATIENT, UNIT,
                "ref-1");
        when(service.connect(nullFields)).thenReturn(connection);

        ResponseEntity<PatientUnitConnection> nullResponse = controller.connect(nullFields);

        assertEquals(HttpStatus.CREATED, nullResponse.getStatusCode());
        assertEquals(connection, nullResponse.getBody());
        assertEquals("/api/v1/patient-unit-connections/" + connection.id(),
                nullResponse.getHeaders().getLocation().toString());
        verify(service).connect(nullFields);

        ConnectRequest emptyFields = new ConnectRequest("", "", "", "");
        PatientUnitConnection emptyConnection = connection("eeeeeeee-eeee-eeee-eeee-eeeeeeeeeeee", "", "",
                "");
        when(service.connect(emptyFields)).thenReturn(emptyConnection);

        ResponseEntity<PatientUnitConnection> emptyResponse = controller.connect(emptyFields);

        assertEquals(HttpStatus.CREATED, emptyResponse.getStatusCode());
        assertEquals(emptyConnection, emptyResponse.getBody());
        verify(service).connect(emptyFields);
    }

    @Test
    void connectDelegatesMaxLengthAndUnicodeFieldsUnchanged() {
        String arabicRtlEmoji = "مرجع-\u200F🏥-١";
        String maxLengthReference = maxLengthUnicodeReference();
        assertEquals(128, maxLengthReference.length());

        ConnectRequest maxLength = new ConnectRequest(
                "مريض-\u200F🏥-١",
                "وحدة-\u200F🏥-٢",
                "طلب-\u200F🏥",
                maxLengthReference);
        PatientUnitConnection maxConnection = connection("ffffffff-ffff-ffff-ffff-ffffffffffff",
                maxLength.patientId(), maxLength.unitId(), maxLength.contextReference());
        when(service.connect(maxLength)).thenReturn(maxConnection);

        ResponseEntity<PatientUnitConnection> response = controller.connect(maxLength);

        assertEquals(HttpStatus.CREATED, response.getStatusCode());
        assertEquals(maxConnection, response.getBody());
        assertEquals("/api/v1/patient-unit-connections/" + maxConnection.id(),
                response.getHeaders().getLocation().toString());
        verify(service).connect(maxLength);

        ConnectRequest unicode = new ConnectRequest(
                "مريض-\u200F🏥-١",
                "وحدة-\u200F🏥-٢",
                "طلب-\u200F🏥",
                arabicRtlEmoji);
        PatientUnitConnection unicodeConnection = connection("11111111-2222-3333-4444-555555555555",
                unicode.patientId(), unicode.unitId(), unicode.contextReference());
        when(service.connect(unicode)).thenReturn(unicodeConnection);

        ResponseEntity<PatientUnitConnection> unicodeResponse = controller.connect(unicode);

        assertEquals(HttpStatus.CREATED, unicodeResponse.getStatusCode());
        assertEquals(unicodeConnection, unicodeResponse.getBody());
        verify(service).connect(unicode);
    }

    @Test
    void connectDelegatesOverlongUnicodeReferenceUnchanged() {
        String overlongReference = maxLengthUnicodeReference() + "ز";
        assertEquals(129, overlongReference.length());

        ConnectRequest overlong = new ConnectRequest(
                "مريض-\u200F🏥-١",
                "وحدة-\u200F🏥-٢",
                "طلب-\u200F🏥",
                overlongReference);
        PatientUnitConnection connection = connection("99999999-9999-9999-9999-999999999999",
                overlong.patientId(), overlong.unitId(), overlong.contextReference());
        when(service.connect(overlong)).thenReturn(connection);

        ResponseEntity<PatientUnitConnection> response = controller.connect(overlong);

        assertEquals(HttpStatus.CREATED, response.getStatusCode());
        assertEquals(connection, response.getBody());
        assertEquals("/api/v1/patient-unit-connections/" + connection.id(),
                response.getHeaders().getLocation().toString());
        verify(service).connect(overlong);
    }

    @Test
    void connectionsDelegatesNullEmptyAndUnicodePatientIdUnchanged() {
        ConnectionList emptyList = new ConnectionList(List.of());
        when(service.listConnections(null)).thenReturn(emptyList);
        assertEquals(emptyList, controller.connections(null));
        verify(service).listConnections(null);

        ConnectionList list = new ConnectionList(List.of(connection("dddddddd-dddd-dddd-dddd-dddddddddddd",
                PATIENT, UNIT, "ref-1")));
        when(service.listConnections("")).thenReturn(list);
        assertEquals(list, controller.connections(""));
        verify(service).listConnections("");

        String unicodePatientId = "مريض-\u200F🏥-١";
        ConnectionList unicodeList = new ConnectionList(List.of());
        when(service.listConnections(unicodePatientId)).thenReturn(unicodeList);
        assertEquals(unicodeList, controller.connections(unicodePatientId));
        verify(service).listConnections(unicodePatientId);
    }

    @Test
    void revokeDelegatesNullEmptyAndUnicodeIdentifierUnchanged() {
        PatientUnitConnection connection = connection("dddddddd-dddd-dddd-dddd-dddddddddddd",
                PATIENT, UNIT, "ref-1");
        when(service.revoke(null)).thenReturn(connection);
        assertEquals(connection, controller.revoke(null));
        verify(service).revoke(null);

        when(service.revoke("")).thenReturn(connection);
        assertEquals(connection, controller.revoke(""));
        verify(service).revoke("");

        String unicodeId = "معرف-\u200F🏥-١";
        when(service.revoke(unicodeId)).thenReturn(connection);
        assertEquals(connection, controller.revoke(unicodeId));
        verify(service).revoke(unicodeId);
    }

    private static String maxLengthUnicodeReference() {
        String prefix = "مرجع-\u200F🏥-";
        String padding = "س".repeat(128 - prefix.length());
        return prefix + padding;
    }

    private static PatientUnitConnection connection(String id, String patientId, String unitId,
            String contextReference) {
        Instant now = Instant.parse("2026-11-19T12:00:00Z");
        return new PatientUnitConnection(id, ORG, patientId, unitId,
                ConnectionContext.ORDER, contextReference, "rel-1", ConnectionState.ACTIVE,
                "patient-user", now, now, null);
    }
}
