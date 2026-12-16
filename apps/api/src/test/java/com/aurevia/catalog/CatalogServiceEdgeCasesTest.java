package com.aurevia.catalog;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.doAnswer;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.transaction.TransactionStatus;
import org.springframework.transaction.support.TransactionCallback;
import org.springframework.transaction.support.TransactionTemplate;

import com.aurevia.api.ApiException;
import com.aurevia.authz.ActionPolicy;
import com.aurevia.configuration.ConfigEntry;
import com.aurevia.configuration.ConfigurationService;
import com.aurevia.tenant.TenantContext;

/**
 * ADM-01 / ARC-02 edge cases for {@link com.aurevia.catalog.CatalogService} that are not covered by
 * {@link com.aurevia.catalog.CatalogServiceTest}.
 *
 * <p>These tests assert current service behavior only. Templated cases that do
 * not map to a real {@code CatalogService} input (idempotency key, date/timezone
 * parsing, stale-version state beyond {@code version < 1}, and wrong-role on
 * delegated define/approve) are documented as not applicable in the task notes
 * rather than fabricated here. Authorization branches are already covered by
 * {@link com.aurevia.catalog.CatalogServiceTest}; this class adds only missing validation/pass-through
 * edges.</p>
 */
class CatalogServiceEdgeCasesTest {

    private static final String ORG_A = "11111111-1111-1111-1111-111111111111";
    private static final String ACTOR = "admin-a";

    private CatalogRepository repository;
    private ConfigurationService configurations;
    private TransactionTemplate transactions;
    private CatalogService service;

    /** Wire a mocked catalog service with a synchronous transaction callback and a synthetic tenant. */
    @BeforeEach
    void setUp() {
        repository = mock(CatalogRepository.class);
        configurations = mock(ConfigurationService.class);
        transactions = mock(TransactionTemplate.class);
        service = new CatalogService(repository, configurations, new ActionPolicy(), transactions);
        doAnswer(invocation -> {
            TransactionCallback<?> callback = invocation.getArgument(0);
            return callback.doInTransaction(mock(TransactionStatus.class));
        }).when(transactions).execute(any());
        TenantContext.set(new TenantContext(ORG_A, ACTOR, CatalogRepository.PURPOSE, "corr-edge-1"));
    }

    /** Clear the thread-bound tenant context so no synthetic identity leaks between tests. */
    @AfterEach
    void tearDown() {
        TenantContext.clear();
    }

    private ConfigEntry draft(String key, String value) {
        return new ConfigEntry(key, 1, value, "pending",
                "2026-11-19T00:00:00Z", null, null, null, null);
    }

    /**
     * Maximum-length value (4000 chars) is accepted and delegated unchanged.
     *
     * <p>This covers the upper boundary missing from {@link com.aurevia.catalog.CatalogServiceTest}, which
     * only asserts the 4001-char rejection.</p>
     */
    @Test
    void defineAcceptsMaximumLengthValue() {
        String maxValue = "x".repeat(4000);
        when(configurations.create("catalog.diagnosis.R51", maxValue, null))
                .thenReturn(draft("catalog.diagnosis.R51", maxValue));

        ConfigEntry created = service.define("diagnosis", "R51", maxValue, null);

        assertEquals(1, created.version());
        verify(configurations).create("catalog.diagnosis.R51", maxValue, null);
    }

    /**
     * Unicode text (Arabic, right-to-left mark, emoji) is accepted in the value field.
     *
     * <p>{@link com.aurevia.catalog.CatalogService} validates value only for null/blank/length; it does not
     * restrict script. Code and family remain valid ASCII because their rules intentionally
     * reject non-ASCII. This asserts current pass-through behavior for a text field.</p>
     */
    @Test
    void defineAcceptsUnicodeValueWithArabicRtlMarkAndEmoji() {
        String unicodeValue = "صداع \u200F🤕 headache";
        when(configurations.create("catalog.diagnosis.R51", unicodeValue, null))
                .thenReturn(draft("catalog.diagnosis.R51", unicodeValue));

        ConfigEntry created = service.define("diagnosis", "R51", unicodeValue, null);

        assertEquals("صداع \u200F🤕 headache", created.value());
        verify(configurations).create("catalog.diagnosis.R51", unicodeValue, null);
    }

    /**
     * Effective-from is passed through unchanged; the service performs no timezone parsing.
     *
     * <p>This maps the templated midnight/DST/facility-time-zone case to the real API:
     * {@code effectiveFrom} is an opaque string delegated to {@link com.aurevia.configuration.ConfigurationService}.
     * A DST-offset instant is preserved verbatim, proving no local-timezone manipulation.</p>
     */
    @Test
    void definePassesEffectiveFromThroughWithoutTimezoneManipulation() {
        String dstOffsetInstant = "2026-03-29T00:30:00+02:00";
        when(configurations.create("catalog.diagnosis.R51", "Headache", dstOffsetInstant))
                .thenReturn(draft("catalog.diagnosis.R51", "Headache"));

        service.define("diagnosis", "R51", "Headache", dstOffsetInstant);

        verify(configurations).create("catalog.diagnosis.R51", "Headache", dstOffsetInstant);
    }

    /**
     * Null family on define is rejected with the same validation error as other bad families.
     *
     * <p>Covers the null-family side of the family validation branch in
     * {@link com.aurevia.catalog.CatalogService}'s name validation that was not exercised by existing tests.</p>
     */
    @Test
    void defineRejectsNullFamily() {
        ApiException error = assertThrows(ApiException.class,
                () -> service.define(null, "R51", "Headache", null));

        assertEquals(422, error.status());
        assertEquals("INVALID_FAMILY", error.code());
    }

    /**
     * Null code on define is rejected through the shared catalog-code rule.
     *
     * <p>Covers the null-code path in the code-validation branch not exercised by existing tests.</p>
     */
    @Test
    void defineRejectsNullCode() {
        ApiException error = assertThrows(ApiException.class,
                () -> service.define("diagnosis", null, "Headache", null));

        assertEquals(422, error.status());
        assertEquals("INVALID_CODE", error.code());
    }

    /**
     * Empty string value is rejected as invalid (same blank guard as null/whitespace).
     *
     * <p>The task lists "empty" explicitly; this pins the empty-string input on the real
     * {@code isBlank()} guard even though whitespace was already covered.</p>
     */
    @Test
    void defineRejectsEmptyValue() {
        ApiException error = assertThrows(ApiException.class,
                () -> service.define("diagnosis", "R51", "", null));

        assertEquals(422, error.status());
        assertEquals("INVALID_VALUE", error.code());
    }
}
