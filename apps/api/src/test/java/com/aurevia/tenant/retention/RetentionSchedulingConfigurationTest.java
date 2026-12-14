package com.aurevia.tenant.retention;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.mock;

import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;

import org.junit.jupiter.api.Test;
import org.springframework.boot.test.context.runner.ApplicationContextRunner;
import org.springframework.scheduling.concurrent.ThreadPoolTaskScheduler;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.scheduling.TaskScheduler;

import com.aurevia.messaging.governance.MessagingDeletionStore;
import com.aurevia.messaging.governance.MessagingGovernanceStore;
import com.aurevia.tenant.ActiveTenantSource;

/**
 * Bean-presence proof that scheduling is explicit, not implicit startup work.
 *
 * <p>A plain Spring test context must never start a job that deletes tenant
 * data. The configuration is off unless an operator enables it by property;
 * when enabled, both the single-threaded scheduler and the executor exist.</p>
 */
class RetentionSchedulingConfigurationTest {

    private final ApplicationContextRunner runner = new ApplicationContextRunner()
            .withUserConfiguration(RetentionSchedulingConfiguration.class)
            .withBean(ActiveTenantSource.class, () -> mock(ActiveTenantSource.class))
            .withBean(MessagingGovernanceStore.class, () -> mock(MessagingGovernanceStore.class))
            .withBean(MessagingDeletionStore.class, () -> mock(MessagingDeletionStore.class))
            .withBean(RetentionJob.class,
                    () -> new RetentionJob(Clock.fixed(Instant.parse("2026-11-30T00:00:00Z"), ZoneOffset.UTC)));

    @Test
    void schedulingIsAbsentUnlessExplicitlyEnabled() {
        runner.run(context -> {
            assertThat(context).hasNotFailed();
            assertThat(context).doesNotHaveBean(TaskScheduler.class);
            assertThat(context).doesNotHaveBean(RetentionExecutionService.class);
        });
    }

    @Test
    void enablingThePropertyCreatesOneSchedulerAndOneExecutor() {
        runner.withPropertyValues("aurevia.retention.scheduling.enabled=true").run(context -> {
            assertThat(context).hasNotFailed();
            assertThat(context).hasSingleBean(TaskScheduler.class);
            assertThat(context).hasSingleBean(RetentionExecutionService.class);
            assertThat(context.getBean(TaskScheduler.class)).isInstanceOf(ThreadPoolTaskScheduler.class);
            ThreadPoolTaskScheduler scheduler = (ThreadPoolTaskScheduler) context.getBean(TaskScheduler.class);
            assertThat(scheduler.getPoolSize()).isEqualTo(1);
            assertThat(scheduler.getThreadNamePrefix()).isEqualTo("retention-");
        });
    }

    @Test
    void scheduledEntryPointCarriesAnInitialAndRecurringDelay() throws Exception {
        Scheduled scheduled = RetentionExecutionService.class.getMethod("executeScheduled").getAnnotation(Scheduled.class);
        assertThat(scheduled).isNotNull();
        assertThat(scheduled.initialDelay()).isPositive();
        assertThat(scheduled.fixedDelay()).isPositive();
    }
}
