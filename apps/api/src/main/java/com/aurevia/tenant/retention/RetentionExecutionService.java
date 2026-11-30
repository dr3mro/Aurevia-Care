package com.aurevia.tenant.retention;

import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;

import org.springframework.scheduling.annotation.Scheduled;

import com.aurevia.messaging.governance.MessagingAuditContract.DeletionEvidence;
import com.aurevia.messaging.governance.MessagingAuditContract.LegalHold;
import com.aurevia.messaging.governance.MessagingAuditContract.MessagingResource;
import com.aurevia.messaging.governance.MessagingAuditContract.RetentionDecision;
import com.aurevia.messaging.governance.MessagingAuditContract.RetentionPolicy;
import com.aurevia.messaging.governance.MessagingDeletionStore;
import com.aurevia.messaging.governance.MessagingGovernanceStore;
import com.aurevia.tenant.ActiveTenantSource;
import com.aurevia.tenant.TenantContext;
import com.aurevia.tenant.retention.RetentionContract.ActiveRecord;
import com.aurevia.tenant.retention.RetentionContract.Deletion;
import com.aurevia.tenant.retention.RetentionContract.RetentionRun;
import com.aurevia.tenant.retention.RetentionContract.RetentionSnapshot;

/**
 * Scheduled execution of the tenant retention kernel over every active organization.
 *
 * <p>This is the wiring layer that the kernel deliberately does not own. A
 * scheduler has no request context, so organizations come from the authoritative
 * enumerator and a synthetic context is bound for each pass in a try/finally;
 * no request authorization is consulted on a system thread. A snapshot is built
 * only from tenant-scoped store reads, the kernel decides, and the approved
 * deletion ledger is applied through the atomic deletion store. Foreign
 * resources are refused and recorded rather than silently dropped, because the
 * kernel's active-record vocabulary has no organization field of its own.</p>
 */
public final class RetentionExecutionService {

    /** Synthetic subject: the actor is the scheduler, never an impersonated staff member. */
    private static final String SCHEDULER_SUBJECT = "retention-scheduler";
    /** Purpose recorded on the synthetic context passed to the guarded transaction. */
    private static final String PURPOSE = "RETENTION_EXECUTION";

    private final ActiveTenantSource activeTenantSource;
    private final MessagingGovernanceStore governanceStore;
    private final MessagingDeletionStore deletionStore;
    private final RetentionJob retentionJob;
    private final String approvedBy;
    private final String deletionReason;

    /**
     * Create the executor from injected collaborators and explicit policy attribution.
     *
     * <p>The approver and reason are supplied by the scheduling configuration
     * rather than invented inside this class, so a caller can see exactly what
     * authority a deletion records. They must be non-blank or the snapshot
     * constructor fails before any store read.</p>
     *
     * @param activeTenantSource authoritative active-organization enumerator
     * @param governanceStore    tenant-scoped governance reads
     * @param deletionStore      atomic delete-and-evidence command
     * @param retentionJob       pure decision kernel with the application clock
     * @param approvedBy         server-owned approver stamped on each deletion
     * @param deletionReason     server-owned reason stamped on each deletion
     */
    public RetentionExecutionService(ActiveTenantSource activeTenantSource,
                                 MessagingGovernanceStore governanceStore,
                                 MessagingDeletionStore deletionStore,
                                 RetentionJob retentionJob,
                                 String approvedBy, String deletionReason) {
        this.activeTenantSource = activeTenantSource;
        this.governanceStore = governanceStore;
        this.deletionStore = deletionStore;
        this.retentionJob = retentionJob;
        this.approvedBy = approvedBy;
        this.deletionReason = deletionReason;
    }

    /**
     * Run one retention pass when the scheduling bean is enabled.
     *
     * <p>An initial delay keeps the first fire out of application startup; a
     * single-threaded scheduler prevents two passes from overlapping.</p>
     */
    @Scheduled(initialDelay = 300_000L, fixedDelay = 3_600_000L)
    public void executeScheduled() {
        executeActiveOrganizations();
    }

    /**
     * Execute one pass for every active organization.
     *
     * <p>This is a system entry point only: the enumerator is not an
     * authorization source and a request path must never call this method to
     * delete tenant data. It is public only so the scheduler and the real
     * PostgreSQL acceptance test can exercise the same code path.</p>
     *
     * @return one immutable kernel run per organization, including its explicit
     *         refusals and the deletions applied by this pass
     */
    public List<RetentionRun> executeActiveOrganizations() {
        List<RetentionRun> runs = new ArrayList<>();
        for (UUID organizationId : activeTenantSource.activeOrganizationIds()) {
            runs.add(executeOrganization(organizationId.toString()));
        }
        return List.copyOf(runs);
    }

    /** Build one tenant snapshot, apply the approved ledger and restore the thread. */
    private RetentionRun executeOrganization(String organizationId) {
        TenantContext previous = TenantContext.current();
        TenantContext.set(new TenantContext(organizationId, SCHEDULER_SUBJECT, PURPOSE,
                UUID.randomUUID().toString()));
        try {
            List<MessagingResource> resources = governanceStore.resources(organizationId);
            List<ActiveRecord> records = new ArrayList<>();
            List<RetentionDecision> refusals = new ArrayList<>();
            for (MessagingResource resource : resources) {
                if (!organizationId.equals(resource.organizationId())) {
                    // A miswired store must not let a foreign resource inherit
                    // a policy from this tenant and authorize a deletion.
                    refusals.add(new RetentionDecision(resource.id(), false, "WRONG_TENANT"));
                    continue;
                }
                records.add(new ActiveRecord(resource.id(), resource.resourceType(), resource.createdAt()));
            }
            Map<String, RetentionPolicy> policies = new HashMap<>();
            resources.stream().map(MessagingResource::resourceType).distinct()
                    .forEach(type -> governanceStore.retentionPolicy(organizationId, type)
                            .ifPresent(policy -> policies.put(type, policy)));
            List<LegalHold> holds = governanceStore.legalHolds(organizationId);
            RetentionRun run = retentionJob.run(new RetentionSnapshot(organizationId, records, policies,
                    holds, List.of(), approvedBy, deletionReason));
            for (Deletion deletion : run.deletions()) {
                deletionStore.deleteResourceWithEvidence(new DeletionEvidence(
                        deletion.organizationId(), deletion.recordId(), deletion.reason(),
                        deletion.approvedBy(), deletion.deletedAt()));
            }
            // Refusals from the wiring layer are added to the kernel's ledger so
            // every skipped resource has a reason, not just the kernel's skips.
            return refusals.isEmpty() ? run : new RetentionRun(run.executedAt(), run.deletions(),
                    run.expirations(), withRefusals(refusals, run.skipped()));
        } finally {
            restore(previous);
        }
    }

    /** Return the kernel's refusals followed by the wiring refusals, frozen. */
    private static List<RetentionDecision> withRefusals(List<RetentionDecision> refusals,
                                                        List<RetentionDecision> skipped) {
        List<RetentionDecision> combined = new ArrayList<>(refusals);
        combined.addAll(skipped);
        return List.copyOf(combined);
    }

    /** Restore or clear the thread-local bound before this pass, as on async emitters. */
    private static void restore(TenantContext previous) {
        if (previous == null) {
            TenantContext.clear();
        } else {
            TenantContext.set(previous);
        }
    }
}
