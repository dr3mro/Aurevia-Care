package com.aurevia.tenant.retention;

import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.scheduling.TaskScheduler;
import org.springframework.scheduling.annotation.EnableScheduling;
import org.springframework.scheduling.concurrent.ThreadPoolTaskScheduler;

import com.aurevia.messaging.governance.MessagingDeletionStore;
import com.aurevia.messaging.governance.MessagingGovernanceStore;
import com.aurevia.tenant.ActiveTenantSource;

/**
 * Explicit Spring wiring for scheduled tenant retention.
 *
 * <p>Scheduling is off unless an operator sets
 * {@code aurevia.retention.scheduling.enabled=true}. A plain test or preview
 * context must never start a job that removes tenant data. The single-threaded
 * scheduler is injected rather than created by the job, so there is one
 * execution at a time and no hidden executor on a request thread. The
 * approver and reason are server-owned retention-policy facts, not a
 * fabricated human signature; a follow-up contract task will expose operator
 * verification and configurable policy attribution.</p>
 */
@Configuration
@EnableScheduling
@ConditionalOnProperty(name = "aurevia.retention.scheduling.enabled", havingValue = "true", matchIfMissing = false)
public class RetentionSchedulingConfiguration {

    /** Server authority recorded as the approver of an eligible retention window. */
    static final String SYSTEM_APPROVER = "retention-policy";
    /** Server-owned reason recorded with every scheduled retention deletion. */
    static final String SYSTEM_REASON = "approved retention window";

    /**
     * Create the one scheduler used by the retention job.
     *
     * @return a single-threaded scheduler; Spring initializes it as an
     *         {@code InitializingBean}, so this bean must not call
     *         {@code initialize()} itself
     */
    @Bean
    TaskScheduler retentionTaskScheduler() {
        ThreadPoolTaskScheduler scheduler = new ThreadPoolTaskScheduler();
        scheduler.setPoolSize(1);
        scheduler.setThreadNamePrefix("retention-");
        return scheduler;
    }

    /**
     * Create the retention executor behind its injected boundaries.
     *
     * @param activeTenantSource authoritative active-organization enumerator
     * @param governanceStore    tenant-scoped governance reads
     * @param deletionStore      atomic delete-and-evidence command
     * @param retentionJob       pure kernel with the shared application clock
     * @return the gated scheduled executor bean
     */
    @Bean
    RetentionExecutionService retentionExecutionJob(ActiveTenantSource activeTenantSource,
                                                MessagingGovernanceStore governanceStore,
                                                MessagingDeletionStore deletionStore,
                                                RetentionJob retentionJob) {
        return new RetentionExecutionService(activeTenantSource, governanceStore, deletionStore, retentionJob,
                SYSTEM_APPROVER, SYSTEM_REASON);
    }
}
