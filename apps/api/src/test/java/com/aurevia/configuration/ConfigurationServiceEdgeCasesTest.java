package com.aurevia.configuration;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.doAnswer;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

import java.util.List;
import java.util.Optional;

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
 * Edge-case coverage for {@link ConfigurationService} (ADM-01, ARC-02). Exercises
 * real input boundaries and text/instant normalization that the existing
 * configuration tests do not pin: empty key rejection, maximum-length accepted
 * key/value, Unicode text fields (Arabic, RTL mark, emoji), offset-to-UTC
 * effectiveFrom normalization, and midnight UTC acceptance. The same mock
 * repository, inline {@link TransactionTemplate} and {@link TenantContext}
 * fixtures as {@link ConfigurationServiceTest} are used. No production code is
 * changed; only behavior the service already provides is asserted.
 */
class ConfigurationServiceEdgeCasesTest {

    private static final String ORG = "11111111-1111-1111-1111-111111111111";
    private static final String ACTOR = "admin-a";
    private static final String KEY = "policy.key";

    private ConfigurationRepository repository;
    private TransactionTemplate transactions;
    private ConfigurationService service;

    /** Wires a real service over a mocked repository and inline transaction. */
    @BeforeEach
    void setUp() {
        repository = mock(ConfigurationRepository.class);
        transactions = mock(TransactionTemplate.class);
        service = new ConfigurationService(repository, new ActionPolicy(), transactions);
        doAnswer(invocation -> {
            TransactionCallback<?> callback = invocation.getArgument(0);
            return callback.doInTransaction(mock(TransactionStatus.class));
        }).when(transactions).execute(any());
        TenantContext.set(new TenantContext(ORG, ACTOR, ConfigurationRepository.PURPOSE, "corr-1"));
    }

    /** Clears the thread-bound tenant context after each case. */
    @AfterEach
    void tearDown() {
        TenantContext.clear();
    }

    /** Grants the active tenant-admin membership used by accepted-command cases. */
    private void authorized() {
        when(repository.hasActiveMembership(ACTOR)).thenReturn(true);
        when(repository.activeRoles(ACTOR)).thenReturn(List.of("tenant_admin"));
    }

    /**
     * Rejects an empty key as invalid input. The key pattern requires 3-64
     * characters, so an empty string is refused before any repository access
     * (empty-input case; null and malformed forms are covered elsewhere).
     */
    @Test
    void createRejectsEmptyKey() {
        ApiException error = assertThrows(ApiException.class,
                () -> service.create("", "value", null));
        assertEquals(422, error.status());
        assertEquals("INVALID_KEY", error.code());
        verifyNoInteractions(repository);
    }

    /**
     * Accepts a maximum-length value (4000 characters) and a maximum-length key
     * (64 characters, pattern boundary). The guards reject only values longer
     * than 4000 and keys outside the 3-64 character pattern, so these boundary
     * inputs are valid.
     */
    @Test
    void createAcceptsMaxLengthValueAndMaxLengthKey() {
        String maxKey = "a" + "b".repeat(63);
        String maxValue = "x".repeat(4000);
        authorized();
        when(repository.nextVersion(maxKey)).thenReturn(1);
        when(repository.insertEntry(eq(ORG), eq(maxKey), eq(1), eq(maxValue), anyString()))
                .thenReturn("entry-id");

        ConfigEntry entry = service.create(maxKey, maxValue, null);

        assertEquals(maxKey, entry.key());
        assertEquals(1, entry.version());
        assertEquals(maxValue, entry.value());
        assertEquals("pending", entry.status());
        verify(repository).appendAudit(TenantContext.current(), "CONFIG_CREATE", maxKey, "SUCCESS");
    }

    /**
     * Accepts Unicode text in the value field, including Arabic, a right-to-left
     * mark and an emoji. Value validation checks only for blank/length, so these
     * real text characters are preserved as-is.
     */
    @Test
    void createAcceptsUnicodeValueWithArabicRtlMarkAndEmoji() {
        String unicodeValue = "عيادة \u200F🙂";
        authorized();
        when(repository.nextVersion(KEY)).thenReturn(1);
        when(repository.insertEntry(eq(ORG), eq(KEY), eq(1), eq(unicodeValue), anyString()))
                .thenReturn("entry-id");

        ConfigEntry entry = service.create(KEY, unicodeValue, null);

        assertEquals(unicodeValue, entry.value());
        verify(repository).insertEntry(eq(ORG), eq(KEY), eq(1), eq(unicodeValue), anyString());
        verify(repository).appendAudit(TenantContext.current(), "CONFIG_CREATE", KEY, "SUCCESS");
    }

    /**
     * Accepts a Unicode approval note. The service passes the note through
     * unchanged, so Arabic/RTL/emoji text is stored and returned in the approved
     * projection.
     */
    @Test
    void approveAcceptsUnicodeNote() {
        String unicodeNote = "موافقة \u200F✅";
        ConfigEntry pending = new ConfigEntry(KEY, 1, "value", "pending",
                "2026-01-01T00:00:00Z", null, null, null, null);
        authorized();
        when(repository.findEntry(KEY, 1)).thenReturn(Optional.of(pending));
        when(repository.findEntryId(KEY, 1)).thenReturn(Optional.of("entry-id"));
        when(repository.findUserIdBySubject(ACTOR)).thenReturn(Optional.of("actor-id"));

        ConfigEntry entry = service.approve(KEY, 1, unicodeNote);

        assertEquals("approved", entry.status());
        assertEquals("actor-id", entry.approvedBy());
        assertEquals(unicodeNote, entry.note());
        verify(repository).insertApproval(ORG, "entry-id", unicodeNote);
        verify(repository).appendAudit(TenantContext.current(), "CONFIG_APPROVE", KEY, "SUCCESS");
    }

    /**
     * Normalizes an offset effectiveFrom to a UTC instant string. The service
     * parses the instant and stores {@code Instant.parse(...).toString()}, so an
     * offset input is accepted but normalized to UTC (facility timezone is not a
     * service input; only UTC instant normalization exists).
     */
    @Test
    void createNormalizesOffsetEffectiveFromToUtcInstant() {
        String offsetEffectiveFrom = "2026-03-01T02:30:00+02:00";
        String normalizedUtc = "2026-03-01T00:30:00Z";
        authorized();
        when(repository.nextVersion(KEY)).thenReturn(1);
        when(repository.insertEntry(eq(ORG), eq(KEY), eq(1), eq("value"), eq(normalizedUtc)))
                .thenReturn("entry-id");

        ConfigEntry entry = service.create(KEY, "value", offsetEffectiveFrom);

        assertEquals(normalizedUtc, entry.effectiveFrom());
        verify(repository).insertEntry(eq(ORG), eq(KEY), eq(1), eq("value"), eq(normalizedUtc));
        verify(repository).appendAudit(TenantContext.current(), "CONFIG_CREATE", KEY, "SUCCESS");
    }

    /**
     * Accepts a midnight UTC effectiveFrom. Midnight is a valid instant boundary
     * and is stored as the parsed UTC instant string.
     */
    @Test
    void createAcceptsMidnightUtcEffectiveFrom() {
        String midnightUtc = "2026-03-01T00:00:00Z";
        authorized();
        when(repository.nextVersion(KEY)).thenReturn(1);
        when(repository.insertEntry(eq(ORG), eq(KEY), eq(1), eq("value"), eq(midnightUtc)))
                .thenReturn("entry-id");

        ConfigEntry entry = service.create(KEY, "value", midnightUtc);

        assertEquals(midnightUtc, entry.effectiveFrom());
        verify(repository).insertEntry(eq(ORG), eq(KEY), eq(1), eq("value"), eq(midnightUtc));
        verify(repository).appendAudit(TenantContext.current(), "CONFIG_CREATE", KEY, "SUCCESS");
    }
}
