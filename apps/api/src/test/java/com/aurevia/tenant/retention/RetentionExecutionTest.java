package com.aurevia.tenant.retention;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;
import java.time.temporal.ChronoUnit;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;

import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;

import com.aurevia.messaging.governance.MessagingAuditContract.DeletionEvidence;
import com.aurevia.messaging.governance.MessagingAuditContract.LegalHold;
import com.aurevia.messaging.governance.MessagingAuditContract.MessagingResource;
import com.aurevia.messaging.governance.MessagingAuditContract.RetentionDecision;
import com.aurevia.messaging.governance.MessagingAuditContract.RetentionPolicy;
import com.aurevia.messaging.governance.MessagingDeletionStore;
import com.aurevia.messaging.governance.MessagingGovernanceStore;
import com.aurevia.tenant.ActiveTenantSource;
import com.aurevia.tenant.TenantContext;
import com.aurevia.tenant.retention.RetentionContract.RetentionRun;
import com.aurevia.tenant.retention.RetentionContract.RetentionSnapshot;

/**
 * Acceptance and branch tests for scheduled retention execution.
 *
 * <p>The domain kernel already owns the hold, policy and backup decisions; this
 * suite proves the wiring refuses a held or foreign resource without a DELETE,
 * applies an eligible deletion with tenant-attributed evidence, records a
 * replay as a no-op and restores the scheduler thread's tenant context. Every
 * identifier is synthetic and no clinical payload is present.</p>
 */
class RetentionExecutionTest {

    private static final String ORG = "11111111-1111-1111-1111-111111111111";
    private static final String FOREIGN_ORG = "22222222-2222-2222-2222-222222222222";
    private static final String ELIGIBLE = "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa";
    private static final String HELD = "bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb";
    private static final String FOREIGN = "cccccccc-cccc-cccc-cccc-cccccccccccc";
    private static final String APPROVER = "retention-policy";
    private static final String REASON = "approved retention window";
    private static final String RESOURCE_TYPE = "conversation";
    private static final Instant NOW = Instant.parse("2026-11-30T00:00:00Z");
    private static final Clock CLOCK = Clock.fixed(NOW, ZoneOffset.UTC);

    private ActiveTenantSource tenants;
    private MessagingGovernanceStore governance;
    private MessagingDeletionStore deletions;
    private RetentionExecutionService job;

    /** Build the job over mocked boundaries with a deterministic clock. */
    @BeforeEach
    void setUp() {
        TenantContext.clear();
        tenants = mock(ActiveTenantSource.class);
        governance = mock(MessagingGovernanceStore.class);
        deletions = mock(MessagingDeletionStore.class);
        when(tenants.activeOrganizationIds()).thenReturn(List.of(UUID.fromString(ORG)));
        job = new RetentionExecutionService(tenants, governance, deletions,
                new RetentionJob(CLOCK), APPROVER, REASON);
    }

    /** A pooled scheduler thread must not leak the synthetic context. */
    @AfterEach
    void clearContext() {
        TenantContext.clear();
    }

    private static MessagingResource resource(String id, String organizationId) {
        return new MessagingResource(id, organizationId, RESOURCE_TYPE, NOW.minus(40, ChronoUnit.DAYS));
    }

    private static RetentionPolicy policy(String organizationId) {
        return new RetentionPolicy(organizationId, RESOURCE_TYPE, 30);
    }

    private static LegalHold hold(String resourceId) {
        return new LegalHold("hold-1", ORG, resourceId, "dispute", "privacy-owner",
                NOW.minus(10, ChronoUnit.DAYS), null, null, null);
    }

    private void seedResources(MessagingResource... resources) {
        when(governance.resources(ORG)).thenReturn(List.of(resources));
    }

    private void seedPolicy(RetentionPolicy policy) {
        when(governance.retentionPolicy(ORG, RESOURCE_TYPE)).thenReturn(Optional.of(policy));
    }

    @Test
    void heldEligibleResourceSurvivesWithLegalHoldDecision() {
        seedResources(resource(HELD, ORG));
        seedPolicy(policy(ORG));
        when(governance.legalHolds(ORG)).thenReturn(List.of(hold(HELD)));

        List<RetentionRun> runs = job.executeActiveOrganizations();

        assertEquals(1, runs.size());
        assertTrue(runs.get(0).deletions().isEmpty());
        assertEquals(List.of(new RetentionDecision(HELD, false, "LEGAL_HOLD")), runs.get(0).skipped());
        verify(deletions, never()).deleteResourceWithEvidence(any());
        assertNull(TenantContext.current());
    }

    @Test
    void eligibleResourceIsRemovedWithTenantScopedEvidence() {
        seedResources(resource(ELIGIBLE, ORG));
        seedPolicy(policy(ORG));
        when(governance.legalHolds(ORG)).thenReturn(List.of());
        when(deletions.deleteResourceWithEvidence(any())).thenReturn(true);

        List<RetentionRun> runs = job.executeActiveOrganizations();

        assertEquals(1, runs.get(0).deletions().size());
        ArgumentCaptor<DeletionEvidence> captured = ArgumentCaptor.forClass(DeletionEvidence.class);
        verify(deletions, times(1)).deleteResourceWithEvidence(captured.capture());
        DeletionEvidence evidence = captured.getValue();
        assertEquals(ORG, evidence.organizationId());
        assertEquals(ELIGIBLE, evidence.resourceId());
        assertEquals(REASON, evidence.reason());
        assertEquals(APPROVER, evidence.approvedBy());
        assertEquals(NOW, evidence.deletedAt());
        assertNull(TenantContext.current());
    }

    @Test
    void foreignPolicyIsRefusedWithoutDeletion() {
        seedResources(resource(ELIGIBLE, ORG));
        seedPolicy(policy(FOREIGN_ORG));
        when(governance.legalHolds(ORG)).thenReturn(List.of());

        List<RetentionRun> runs = job.executeActiveOrganizations();

        assertTrue(runs.get(0).deletions().isEmpty());
        assertEquals(List.of(new RetentionDecision(ELIGIBLE, false, "NO_POLICY")), runs.get(0).skipped());
        verify(deletions, never()).deleteResourceWithEvidence(any());
    }

    @Test
    void missingPolicyIsRefusedWithoutDeletion() {
        seedResources(resource(ELIGIBLE, ORG));
        when(governance.retentionPolicy(ORG, RESOURCE_TYPE)).thenReturn(Optional.empty());
        when(governance.legalHolds(ORG)).thenReturn(List.of());

        List<RetentionRun> runs = job.executeActiveOrganizations();

        assertTrue(runs.get(0).deletions().isEmpty());
        assertEquals(List.of(new RetentionDecision(ELIGIBLE, false, "NO_POLICY")), runs.get(0).skipped());
        verify(deletions, never()).deleteResourceWithEvidence(any());
    }

    @Test
    void resourceOutsideTheScheduledTenantIsRefusedAndRecorded() {
        seedResources(resource(FOREIGN, FOREIGN_ORG));
        seedPolicy(policy(ORG));
        when(governance.legalHolds(ORG)).thenReturn(List.of());

        List<RetentionRun> runs = job.executeActiveOrganizations();

        assertTrue(runs.get(0).deletions().isEmpty());
        assertEquals(List.of(new RetentionDecision(FOREIGN, false, "WRONG_TENANT")), runs.get(0).skipped());
        verify(deletions, never()).deleteResourceWithEvidence(any());
    }

    @Test
    void foreignBackupIsRefusedByTheReusedKernel() {
        RetentionSnapshot foreign = new RetentionSnapshot(ORG, List.of(), Map.of(), List.of(),
                List.of(new RetentionContract.BackupExpiration(FOREIGN_ORG, "backup-1", RESOURCE_TYPE,
                        APPROVER, true, NOW.minus(1, ChronoUnit.DAYS))),
                APPROVER, REASON);

        RetentionRun result = new RetentionJob(CLOCK).run(foreign);

        assertTrue(result.deletions().isEmpty());
        assertTrue(result.expirations().isEmpty());
        assertEquals(List.of(new RetentionDecision("backup-1", false, "WRONG_TENANT")), result.skipped());
        verify(deletions, never()).deleteResourceWithEvidence(any());
    }

    @Test
    void replayDoesNotDeleteOrAppendEvidenceAgain() {
        seedResources(resource(ELIGIBLE, ORG));
        seedPolicy(policy(ORG));
        when(governance.legalHolds(ORG)).thenReturn(List.of());
        when(governance.resources(ORG)).thenReturn(List.of(resource(ELIGIBLE, ORG)), List.of());

        List<RetentionRun> first = job.executeActiveOrganizations();
        List<RetentionRun> second = job.executeActiveOrganizations();

        assertEquals(1, first.get(0).deletions().size());
        assertTrue(second.get(0).deletions().isEmpty());
        verify(deletions, times(1)).deleteResourceWithEvidence(any());
    }

    @Test
    void noActiveOrganizationsProducesNoRuns() {
        when(tenants.activeOrganizationIds()).thenReturn(List.of());

        assertTrue(job.executeActiveOrganizations().isEmpty());
        verify(deletions, never()).deleteResourceWithEvidence(any());
        assertNull(TenantContext.current());
    }

    @Test
    void previousTenantContextIsRestoredAfterExecution() {
        TenantContext prior = new TenantContext(FOREIGN_ORG, "prior-subject", "PRIOR", "prior-correlation");
        TenantContext.set(prior);
        seedResources(resource(ELIGIBLE, ORG));
        seedPolicy(policy(ORG));
        when(governance.legalHolds(ORG)).thenReturn(List.of());

        job.executeActiveOrganizations();

        assertEquals(prior, TenantContext.current());
    }

    @Test
    void scheduledEntryPointExecutesTheSameRetentionPass() {
        seedResources(resource(ELIGIBLE, ORG));
        seedPolicy(policy(ORG));
        when(governance.legalHolds(ORG)).thenReturn(List.of());

        job.executeScheduled();

        verify(tenants, times(1)).activeOrganizationIds();
        verify(deletions, times(1)).deleteResourceWithEvidence(any());
        assertNull(TenantContext.current());
    }
}
