package com.aurevia.web;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotEquals;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import java.util.List;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;

import com.aurevia.patient.Patient;
import com.aurevia.patient.PatientService;
import com.aurevia.patient.PatientView;

/**
 * WEB-02 / ARC-06 HTTP adapter tests for the patient search command.
 *
 * <p>Standalone MockMvc binds the real {@link com.aurevia.web.PatientController} handler with a
 * mocked domain service, so the test proves where the entered name travels
 * without a database. Synthetic fixtures only; no patient data is logged.</p>
 */
class PatientControllerHttpTest {

    private PatientService service;
    private MockMvc mvc;

    /** Build the adapter around a mocked service for each test. */
    @BeforeEach
    void setUp() {
        service = mock(PatientService.class);
        mvc = MockMvcBuilders.standaloneSetup(new PatientController(service)).build();
    }

    /**
     * Prove that the search name arrives in the JSON body and reaches the service
     * untouched, while the request URI carries no query string at all.
     *
     * @throws Exception when MockMvc cannot perform the request
     */
    @Test
    void searchByCommandBindsTheBodyNameWithoutAQueryString() throws Exception {
        Patient found = syntheticPatient("patient-1", "Layla Haddad", "layla haddad");
        when(service.search("Layla Haddad")).thenReturn(List.of(found));

        MvcResult result = mvc.perform(post("/api/v1/patients/search")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"name\":\"Layla Haddad\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$[0].displayName").value("Layla Haddad"))
                .andReturn();

        assertEquals("/api/v1/patients/search", result.getRequest().getRequestURI());
        assertNull(result.getRequest().getQueryString(), "search must not send a query string");
        verify(service).search("Layla Haddad");
    }

    /**
     * Prove that an Arabic search term is not transliterated or escaped on its
     * way from the body to the domain service.
     *
     * @throws Exception when MockMvc cannot perform the request
     */
    @Test
    void searchByCommandPreservesAnArabicName() throws Exception {
        Patient found = syntheticPatient("patient-2", "ليلى حداد", "ليلى حداد");
        when(service.search("ليلى")).thenReturn(List.of(found));

        mvc.perform(post("/api/v1/patients/search")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"name\":\"ليلى\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$[0].displayName").value("ليلى حداد"));

        verify(service).search("ليلى");
    }

    /**
     * A missing body is a client error and must never reach the domain service.
     *
     * @throws Exception when MockMvc cannot perform the request
     */
    @Test
    void searchByCommandRejectsAMissingBody() throws Exception {
        mvc.perform(post("/api/v1/patients/search").contentType(MediaType.APPLICATION_JSON))
                .andExpect(status().isBadRequest());

        verifyNoInteractions(service);
    }

    /**
     * Keep the registration handler covered so the whole touched controller
     * class stays at 100% in the targeted JaCoCo run.
     *
     * @throws Exception when MockMvc cannot perform the request
     */
    @Test
    void registerDelegatesToTheDomainService() throws Exception {
        Patient created = syntheticPatient("patient-3", "Synthetic New Patient",
                "synthetic new patient");
        when(service.register("Synthetic New Patient", "MRN-2001", "SYNTHETIC", "1992-08-03", null,
                "en", "{}", "[]", "[]")).thenReturn(created);

        String body = """
                {"displayName":"Synthetic New Patient","mrn":"MRN-2001","issuer":"SYNTHETIC",
                 "dob":"1992-08-03","dobUnknownReason":null,"language":"en",
                 "contacts":"{}","identifiers":"[]","consents":"[]"}""";

        mvc.perform(post("/api/v1/patients").contentType(MediaType.APPLICATION_JSON).content(body))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.id").value("patient-3"));

        verify(service).register("Synthetic New Patient", "MRN-2001", "SYNTHETIC", "1992-08-03",
                null, "en", "{}", "[]", "[]");
    }

    /**
     * Keep the patient read handler covered in the targeted JaCoCo run.
     *
     * @throws Exception when MockMvc cannot perform the request
     */
    @Test
    void getReturnsTheEffectivePatientView() throws Exception {
        Patient patient = syntheticPatient("patient-4", "Synthetic View", "synthetic view");
        when(service.get("patient-4")).thenReturn(new PatientView(patient, List.of()));

        mvc.perform(get("/api/v1/patients/patient-4"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.patient.id").value("patient-4"));

        verify(service).get("patient-4");
    }

    /**
     * The legacy name-in-query route is removed: the name must travel in the
     * POST search body, never retained by proxies or browser history.
     *
     * @throws Exception when MockMvc cannot perform the request
     */
    @Test
    void nameInQueryStringIsRejectedAfterLegacyRemoval() throws Exception {
        mvc.perform(get("/api/v1/patients").param("name", "Layla"))
                .andExpect(status().isMethodNotAllowed());

        verifyNoInteractions(service);
    }

    /** Cover every generated method of the search command record. */
    @Test
    void searchRequestHasValueSemantics() {
        PatientController.PatientSearchRequest request =
                new PatientController.PatientSearchRequest("Layla Haddad");
        PatientController.PatientSearchRequest equal =
                new PatientController.PatientSearchRequest("Layla Haddad");

        assertEquals("Layla Haddad", request.name());
        assertEquals(request, request);
        assertEquals(request, equal);
        assertEquals(request.hashCode(), equal.hashCode());
        assertEquals(request.toString(), equal.toString());
        assertNotEquals(request, new PatientController.PatientSearchRequest("Other name"));
        assertNotEquals(request, "not a search request");
    }

    /** Create one synthetic patient with the projection fields a search returns. */
    private static Patient syntheticPatient(String id, String displayName, String normalizedName) {
        return new Patient(id, 1, "MRN-" + id, "SYNTHETIC", displayName, normalizedName,
                "1990-05-12", null, "en", "{}", "[]", "[]");
    }
}
