package com.aurevia.tenancy;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.doAnswer;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import java.util.List;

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
 * Edge-case unit tests for {@link FacilityService} that cover input and tenancy
 * boundaries not exercised by the neighbouring service tests.
 *
 * <p>Cases are limited to behavior the service implements today: name and time
 * zone validation on create. Cases with no service input (stale version,
 * idempotency key, date/time-of-day) are documented as not applicable in the
 * task notes rather than fabricated as passing tests.</p>
 */
class FacilityServiceEdgeCasesTest {

    private static final String ORG = "11111111-1111-1111-1111-111111111111";

    private FacilityRepository repository;
    private TransactionTemplate transactions;
    private FacilityService service;

    @BeforeEach
    void setUp() {
        repository = mock(FacilityRepository.class);
        transactions = mock(TransactionTemplate.class);
        service = new FacilityService(repository, new ActionPolicy(), transactions);
        doAnswer(invocation -> {
            TransactionCallback<?> callback = invocation.getArgument(0);
            return callback.doInTransaction(mock(TransactionStatus.class));
        }).when(transactions).execute(any());
        TenantContext.set(new TenantContext(ORG, "admin-a", TenantContext.PURPOSE, "corr-1"));
    }

    @AfterEach
    void tearDown() {
        TenantContext.clear();
    }

    private void authorize() {
        when(repository.hasActiveMembership("admin-a")).thenReturn(true);
        when(repository.activeRoles("admin-a")).thenReturn(List.of("tenant_admin"));
    }

    @Test
    void createAcceptsMaxLengthName() {
        authorize();
        when(repository.insert(any())).thenReturn(1);
        String maxName = "x".repeat(200);

        Facility created = service.create("WARD", maxName, "UTC");

        assertEquals("WARD", created.code());
        assertEquals(maxName, created.name());
        assertEquals("UTC", created.timeZone());
    }

    @Test
    void createAcceptsArabicRtlAndEmojiName() {
        authorize();
        when(repository.insert(any())).thenReturn(1);
        String name = "عيادة \u200F😊 clinic";

        Facility created = service.create("MAIN", name, "UTC");

        assertEquals(name, created.name());
    }

    @Test
    void createRejectsEmptyTimeZone() {
        ApiException failure = assertThrows(ApiException.class,
                () -> service.create("MAIN", "Name", ""));

        assertEquals(422, failure.status());
        assertEquals("INVALID_TIME_ZONE", failure.code());
        assertEquals("timeZone must be an IANA zone", failure.getMessage());
        verify(transactions, never()).execute(any());
        verify(repository, never()).hasActiveMembership(any());
    }

    @Test
    void createRejectsVeryLongInvalidTimeZone() {
        ApiException failure = assertThrows(ApiException.class,
                () -> service.create("MAIN", "Name", "A".repeat(300)));

        assertEquals(422, failure.status());
        assertEquals("INVALID_TIME_ZONE", failure.code());
        assertEquals("timeZone must be an IANA zone", failure.getMessage());
        verify(transactions, never()).execute(any());
        verify(repository, never()).hasActiveMembership(any());
    }

    @Test
    void createRejectsEmptyName() {
        ApiException failure = assertThrows(ApiException.class,
                () -> service.create("MAIN", ""));

        assertEquals(422, failure.status());
        assertEquals("INVALID_NAME", failure.code());
        assertEquals("name must be 1-200 characters", failure.getMessage());
        verify(transactions, never()).execute(any());
        verify(repository, never()).hasActiveMembership(any());
    }
}
