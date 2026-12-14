package com.aurevia.tenant.retention;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.sql.Connection;
import java.sql.DriverManager;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Statement;
import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.List;

import org.flywaydb.core.Flyway;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.MethodOrderer;
import org.junit.jupiter.api.Order;
import org.junit.jupiter.api.Tag;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.TestMethodOrder;
import org.junit.jupiter.api.Timeout;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.transaction.support.TransactionTemplate;

import com.aurevia.messaging.governance.JdbcMessagingGovernanceStore;
import com.aurevia.messaging.governance.MessagingAuditContract.DeletionEvidence;
import com.aurevia.tenant.JdbcActiveTenantSource;
import com.aurevia.tenant.TenantContext;
import com.aurevia.tenant.TenantGuardTransactionManager;
import com.aurevia.tenant.retention.RetentionContract.RetentionRun;
import com.zaxxer.hikari.HikariConfig;
import com.zaxxer.hikari.HikariDataSource;

/**
 * Real-PostgreSQL acceptance for scheduled retention execution and evidence.
 *
 * <p>Two synthetic tenants share one local resource id. The executor runs over
 * the real active-tenant enumerator, tenant-guarded transaction manager,
 * forced-RLS JDBC store and domain kernel. Mutations are probed as an owner
 * with {@code app.current_org} set in the same session and a matching row
 * seeded, so the append-only assertions cannot pass vacuously. No PHI or real
 * identifier is present.</p>
 */
@Tag("integration")
@Timeout(300)
@TestMethodOrder(MethodOrderer.OrderAnnotation.class)
class RetentionEvidenceIntegrationTest {

    private static final String URL = "jdbc:postgresql://127.0.0.1:5432/aurevia_retention_evidence_it";
    private static final String ADMIN = System.getenv().getOrDefault(
            "AUREVIA_PG_ADMIN", System.getProperty("user.name"));
    private static final String ORG_A = "11111111-1111-1111-1111-111111111111";
    private static final String ORG_B = "22222222-2222-2222-2222-222222222222";
    private static final String SHARED_RESOURCE = "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa";
    private static final String HELD_RESOURCE = "bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb";
    private static final String FAILURE_RESOURCE = "cccccccc-cccc-cccc-cccc-cccccccccccc";
    private static final String BLANK_APPROVER_RESOURCE = "dddddddd-0000-0000-0000-000000000000";
    private static final String APPROVER = "retention-policy";
    private static final String REASON = "approved retention window";
    private static final Instant NOW = Instant.parse("2026-11-30T00:00:00Z");
    private static final String OLD = "2026-10-01T00:00:00Z";

    private static HikariDataSource applicationDataSource;

    /** Recreate a fresh synthetic database, apply every migration and seed two tenants. */
    @BeforeAll
    static void prepare() throws Exception {
        try (Connection root = DriverManager.getConnection("jdbc:postgresql://127.0.0.1:5432/postgres", ADMIN, "");
             Statement statement = root.createStatement()) {
            statement.execute("DO $$ BEGIN "
                    + "IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='aurevia_migrate') THEN "
                    + "CREATE ROLE aurevia_migrate LOGIN NOBYPASSRLS NOCREATEDB NOCREATEROLE; END IF; "
                    + "IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='aurevia_app') THEN "
                    + "CREATE ROLE aurevia_app LOGIN NOBYPASSRLS NOCREATEDB NOCREATEROLE; END IF; END $$;");
            statement.execute("DROP DATABASE IF EXISTS aurevia_retention_evidence_it WITH (FORCE)");
            statement.execute("CREATE DATABASE aurevia_retention_evidence_it OWNER aurevia_migrate");
        }
        Flyway.configure()
                .dataSource(URL, "aurevia_migrate", "")
                .locations("filesystem:../../db/migrations")
                .load().migrate();
        try (Connection owner = DriverManager.getConnection(URL, "aurevia_migrate", "");
             Statement statement = owner.createStatement()) {
            seed(statement, ORG_A);
            seed(statement, ORG_B);
            statement.execute("SET app.current_org = '" + ORG_A + "'");
            statement.execute("INSERT INTO public.messaging_resource "
                    + "(organization_id, id, resource_type, created_at) VALUES ('"
                    + ORG_A + "', '" + SHARED_RESOURCE + "', 'conversation', '" + OLD + "')");
            statement.execute("INSERT INTO public.messaging_resource "
                    + "(organization_id, id, resource_type, created_at) VALUES ('"
                    + ORG_A + "', '" + HELD_RESOURCE + "', 'conversation', '" + OLD + "')");
            statement.execute("INSERT INTO public.messaging_legal_hold "
                    + "(organization_id, id, resource_id, reason, placed_by, placed_at) VALUES ('"
                    + ORG_A + "', 'dddddddd-dddd-dddd-dddd-dddddddddddd', '"
                    + HELD_RESOURCE + "', 'dispute', 'privacy-owner', '" + OLD + "')");
            statement.execute("SET app.current_org = '" + ORG_B + "'");
            statement.execute("INSERT INTO public.messaging_resource "
                    + "(organization_id, id, resource_type, created_at) VALUES ('"
                    + ORG_B + "', '" + SHARED_RESOURCE + "', 'conversation', '" + OLD + "')");
            statement.execute("INSERT INTO public.messaging_legal_hold "
                    + "(organization_id, id, resource_id, reason, placed_by, placed_at) VALUES ('"
                    + ORG_B + "', 'eeeeeeee-eeee-eeee-eeee-eeeeeeeeeeee', '"
                    + SHARED_RESOURCE + "', 'dispute', 'privacy-owner', '" + OLD + "')");
        }
        HikariConfig config = new HikariConfig();
        config.setJdbcUrl(URL);
        config.setUsername("aurevia_app");
        config.setPassword("");
        config.setMaximumPoolSize(4);
        applicationDataSource = new HikariDataSource(config);
    }

    /** Drop the synthetic database and close the application pool. */
    @AfterAll
    static void cleanUp() throws Exception {
        if (applicationDataSource != null) {
            applicationDataSource.close();
        }
        try (Connection root = DriverManager.getConnection("jdbc:postgresql://127.0.0.1:5432/postgres", ADMIN, "");
             Statement statement = root.createStatement()) {
            statement.execute("DROP DATABASE IF EXISTS aurevia_retention_evidence_it WITH (FORCE)");
        }
    }

    private static void seed(Statement statement, String organizationId) throws SQLException {
        statement.execute("SET app.current_org = '" + organizationId + "'");
        statement.execute("INSERT INTO public.organization (organization_id, display_name) VALUES ('"
                + organizationId + "', 'Synthetic " + organizationId + "')");
        statement.execute("INSERT INTO public.messaging_retention_policy "
                + "(organization_id, resource_type, retention_days) VALUES ('"
                + organizationId + "', 'conversation', 30)");
    }

    private static RetentionExecutionService job() {
        NamedParameterJdbcTemplate jdbc = new NamedParameterJdbcTemplate(applicationDataSource);
        TransactionTemplate transactions = new TransactionTemplate(
                new TenantGuardTransactionManager(applicationDataSource));
        JdbcMessagingGovernanceStore store = new JdbcMessagingGovernanceStore(jdbc, transactions);
        return new RetentionExecutionService(new JdbcActiveTenantSource(jdbc), store, store,
                new RetentionJob(Clock.fixed(NOW, ZoneOffset.UTC)), APPROVER, REASON);
    }

    private static int count(String organizationId, String table, String resourceId) throws SQLException {
        try (Connection connection = DriverManager.getConnection(URL, "aurevia_migrate", "");
             Statement statement = connection.createStatement()) {
            statement.execute("SET app.current_org = '" + organizationId + "'");
            try (ResultSet result = statement.executeQuery("SELECT count(*) FROM public." + table
                    + " WHERE organization_id = '" + organizationId + "' AND id = '" + resourceId + "'")) {
                result.next();
                return result.getInt(1);
            }
        }
    }

    private static int countEvidence(String organizationId, String resourceId) throws SQLException {
        try (Connection connection = DriverManager.getConnection(URL, "aurevia_migrate", "");
             Statement statement = connection.createStatement()) {
            statement.execute("SET app.current_org = '" + organizationId + "'");
            try (ResultSet result = statement.executeQuery("SELECT count(*) FROM public.messaging_deletion_evidence"
                    + " WHERE organization_id = '" + organizationId + "' AND resource_id = '" + resourceId + "'")) {
                result.next();
                return result.getInt(1);
            }
        }
    }

    /** Read a privilege as a boolean so a wider grant fails the assertion. */
    private static boolean privilege(Statement statement, String table, String action) throws SQLException {
        try (ResultSet result = statement.executeQuery("SELECT has_table_privilege('aurevia_app', 'public."
                + table + "', '" + action + "')")) {
            result.next();
            return result.getBoolean(1);
        }
    }

    @Test
    @Order(1)
    void executionRemovesOnlyEligibleResourcesAndAppendsAppendOnlyEvidence() throws Exception {
        RetentionExecutionService executor = job();

        List<RetentionRun> first = executor.executeActiveOrganizations();

        assertEquals(2, first.size());
        assertTrue(first.stream().anyMatch(run -> run.deletions().size() == 1));
        assertEquals(0, count(ORG_A, "messaging_resource", SHARED_RESOURCE));
        assertEquals(1, count(ORG_A, "messaging_resource", HELD_RESOURCE));
        assertEquals(1, count(ORG_B, "messaging_resource", SHARED_RESOURCE));
        assertEquals(0, countEvidence(ORG_A, HELD_RESOURCE));
        assertEquals(1, countEvidence(ORG_A, SHARED_RESOURCE));
        assertEquals(0, countEvidence(ORG_B, SHARED_RESOURCE));

        try (Connection owner = DriverManager.getConnection(URL, "aurevia_migrate", "");
             Statement statement = owner.createStatement()) {
            statement.execute("SET app.current_org = '" + ORG_A + "'");
            try (ResultSet result = statement.executeQuery(
                    "SELECT reason, approved_by, deleted_at FROM public.messaging_deletion_evidence"
                            + " WHERE organization_id = '" + ORG_A + "'"
                            + " AND resource_id = '" + SHARED_RESOURCE + "'")) {
                assertTrue(result.next());
                assertEquals(REASON, result.getString("reason"));
                assertEquals(APPROVER, result.getString("approved_by"));
                assertEquals(NOW, result.getObject("deleted_at", java.time.OffsetDateTime.class).toInstant());

                SQLException update = assertThrows(SQLException.class, () -> statement.executeUpdate(
                        "UPDATE public.messaging_deletion_evidence SET reason = 'tampered'"
                                + " WHERE organization_id = '" + ORG_A + "'"
                                + " AND resource_id = '" + SHARED_RESOURCE + "'"));
                assertEquals("44000", update.getSQLState());
                SQLException delete = assertThrows(SQLException.class, () -> statement.executeUpdate(
                        "DELETE FROM public.messaging_deletion_evidence"
                                + " WHERE organization_id = '" + ORG_A + "'"
                                + " AND resource_id = '" + SHARED_RESOURCE + "'"));
                assertEquals("44000", delete.getSQLState());
                SQLException truncate = assertThrows(SQLException.class,
                        () -> statement.execute("TRUNCATE TABLE public.messaging_deletion_evidence"));
                assertEquals("44000", truncate.getSQLState());
            }
            try (ResultSet result = statement.executeQuery(
                    "SELECT reason FROM public.messaging_deletion_evidence"
                            + " WHERE organization_id = '" + ORG_A + "'"
                            + " AND resource_id = '" + SHARED_RESOURCE + "'")) {
                assertTrue(result.next());
                assertEquals(REASON, result.getString("reason"));
            }
        }

        // Grants are narrow independently of the owner-role trigger probe: the
        // runtime role can only read and append evidence and delete one resource.
        try (Connection application = DriverManager.getConnection(URL, "aurevia_app", "");
             Statement statement = application.createStatement()) {
            assertEquals(true, privilege(statement, "messaging_deletion_evidence", "SELECT"));
            assertEquals(true, privilege(statement, "messaging_deletion_evidence", "INSERT"));
            assertFalse(privilege(statement, "messaging_deletion_evidence", "UPDATE"));
            assertFalse(privilege(statement, "messaging_deletion_evidence", "DELETE"));
            assertFalse(privilege(statement, "messaging_deletion_evidence", "TRUNCATE"));
            assertEquals(true, privilege(statement, "messaging_resource", "SELECT"));
            assertEquals(true, privilege(statement, "messaging_resource", "DELETE"));
            assertFalse(privilege(statement, "messaging_resource", "INSERT"));
            assertFalse(privilege(statement, "messaging_resource", "UPDATE"));
            assertFalse(privilege(statement, "messaging_resource", "TRUNCATE"));
        }

        List<RetentionRun> replay = executor.executeActiveOrganizations();

        assertTrue(replay.stream().noneMatch(run -> !run.deletions().isEmpty()));
        assertEquals(1, countEvidence(ORG_A, SHARED_RESOURCE));
    }

    @Test
    @Order(2)
    void failedEvidenceAppendRollsBackTheResourceDeletion() throws Exception {
        try (Connection owner = DriverManager.getConnection(URL, "aurevia_migrate", "");
             Statement statement = owner.createStatement()) {
            statement.execute("SET app.current_org = '" + ORG_A + "'");
            statement.execute("INSERT INTO public.messaging_resource "
                    + "(organization_id, id, resource_type, created_at) VALUES ('"
                    + ORG_A + "', '" + FAILURE_RESOURCE + "', 'conversation', '" + OLD + "')");
        }
        DeletionEvidence unattributed = new DeletionEvidence(ORG_A, FAILURE_RESOURCE, "", APPROVER, NOW);
        NamedParameterJdbcTemplate jdbc = new NamedParameterJdbcTemplate(applicationDataSource);
        TransactionTemplate transactions = new TransactionTemplate(
                new TenantGuardTransactionManager(applicationDataSource));
        JdbcMessagingGovernanceStore store = new JdbcMessagingGovernanceStore(jdbc, transactions);
        TenantContext.set(new TenantContext(ORG_A, "retention-scheduler", "RETENTION_EXECUTION", "integration"));
        try {
            assertThrows(DataIntegrityViolationException.class,
                    () -> store.deleteResourceWithEvidence(unattributed));
        } finally {
            TenantContext.clear();
        }
        assertEquals(1, count(ORG_A, "messaging_resource", FAILURE_RESOURCE));
        assertEquals(0, countEvidence(ORG_A, FAILURE_RESOURCE));
    }

    @Test
    @Order(3)
    void blankApproverRollsBackTheResourceDeletion() throws Exception {
        try (Connection owner = DriverManager.getConnection(URL, "aurevia_migrate", "");
             Statement statement = owner.createStatement()) {
            statement.execute("SET app.current_org = '" + ORG_A + "'");
            statement.execute("INSERT INTO public.messaging_resource "
                    + "(organization_id, id, resource_type, created_at) VALUES ('"
                    + ORG_A + "', '" + BLANK_APPROVER_RESOURCE + "', 'conversation', '" + OLD + "')");
        }
        DeletionEvidence unattributed = new DeletionEvidence(ORG_A, BLANK_APPROVER_RESOURCE, REASON, "", NOW);
        NamedParameterJdbcTemplate jdbc = new NamedParameterJdbcTemplate(applicationDataSource);
        TransactionTemplate transactions = new TransactionTemplate(
                new TenantGuardTransactionManager(applicationDataSource));
        JdbcMessagingGovernanceStore store = new JdbcMessagingGovernanceStore(jdbc, transactions);
        TenantContext.set(new TenantContext(ORG_A, "retention-scheduler", "RETENTION_EXECUTION", "integration"));
        try {
            assertThrows(DataIntegrityViolationException.class,
                    () -> store.deleteResourceWithEvidence(unattributed));
        } finally {
            TenantContext.clear();
        }
        assertEquals(1, count(ORG_A, "messaging_resource", BLANK_APPROVER_RESOURCE));
        assertEquals(0, countEvidence(ORG_A, BLANK_APPROVER_RESOURCE));
    }
}
