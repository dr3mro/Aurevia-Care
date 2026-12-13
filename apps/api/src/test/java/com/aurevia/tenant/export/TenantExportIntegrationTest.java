package com.aurevia.tenant.export;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

import java.sql.Connection;
import java.sql.DriverManager;
import java.sql.ResultSet;
import java.sql.Statement;
import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.List;

import org.flywaydb.core.Flyway;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.Tag;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.SingleConnectionDataSource;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.transaction.support.TransactionTemplate;

import com.aurevia.api.ApiException;
import com.aurevia.audit.AuditAppender;
import com.aurevia.documents.storage.ObjectStorePort;
import com.aurevia.tenant.TenantContext;
import com.aurevia.tenant.TenantGuardTransactionManager;
import com.zaxxer.hikari.HikariConfig;
import com.zaxxer.hikari.HikariDataSource;
import com.aurevia.tenant.export.ExportModel.AuditEntry;
import com.aurevia.tenant.export.ExportModel.ExportJob;
import com.aurevia.tenant.export.ExportModel.ExportSource;

/** OPS-07 database gate: forced RLS keeps another tenant's export rows invisible. */
@Tag("integration")
class TenantExportIntegrationTest {

    private static final String ORG_A = "61111111-1111-1111-1111-111111111111";
    private static final String ORG_B = "62222222-2222-2222-2222-222222222222";
    private static final String DB = "aurevia_export_it";
    private static final String URL = "jdbc:postgresql://127.0.0.1:5432/" + DB;
    private static final String ADMIN = System.getenv().getOrDefault(
            "AUREVIA_PG_ADMIN", "postgres");

    private static Connection connection;
    private static SingleConnectionDataSource datasource;
    private static JdbcTemplate jdbc;
    private static JdbcExportStore store;

    @BeforeAll
    static void prepare() throws Exception {
        try (Connection root = DriverManager.getConnection(
                "jdbc:postgresql://127.0.0.1:5432/postgres", ADMIN, "");
             Statement statement = root.createStatement()) {
            statement.execute("DO $$ BEGIN "
                    + "IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='aurevia_migrate') THEN "
                    + "CREATE ROLE aurevia_migrate LOGIN NOBYPASSRLS NOCREATEDB NOCREATEROLE; END IF; "
                    + "IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='aurevia_app') THEN "
                    + "CREATE ROLE aurevia_app LOGIN NOBYPASSRLS NOCREATEDB NOCREATEROLE; END IF; END $$;");
            statement.execute("DROP DATABASE IF EXISTS " + DB + " WITH (FORCE)");
            statement.execute("CREATE DATABASE " + DB + " OWNER aurevia_migrate");
        }
        Flyway.configure().dataSource(URL, "aurevia_migrate", "")
                .locations("filesystem:../../db/migrations").load().migrate();
        connection = DriverManager.getConnection(URL, "aurevia_migrate", "");
        datasource = new SingleConnectionDataSource(connection, true);
        jdbc = new JdbcTemplate(datasource);
        store = new JdbcExportStore(new NamedParameterJdbcTemplate(datasource));
        seed();
        useTenant(ORG_A);
        TenantContext.set(new TenantContext(ORG_A, "admin", "EXPORT", "corr"));
    }

    @AfterAll
    static void cleanUp() throws Exception {
        TenantContext.clear();
        if (connection != null) {
            connection.close();
        }
        try (Connection root = DriverManager.getConnection(
                "jdbc:postgresql://127.0.0.1:5432/postgres", ADMIN, "");
             Statement statement = root.createStatement()) {
            statement.execute("DROP DATABASE IF EXISTS " + DB + " WITH (FORCE)");
        }
    }

    private static void useTenant(String org) {
        jdbc.execute("SET app.current_org = '" + org + "'");
        jdbc.execute("SET app.actor = 'admin'");
    }

    private static void seed() throws Exception {
        try (Statement statement = connection.createStatement()) {
            seedTenant(statement, ORG_A, "11111111-1111-1111-1111-111111111111", "doc-a");
            seedTenant(statement, ORG_B, "22222222-2222-2222-2222-222222222222", "doc-b");
        }
    }

    private static void seedTenant(Statement statement, String org, String id, String key)
            throws Exception {
        statement.execute("SET app.current_org = '" + org + "'");
        statement.execute("SET app.actor = 'admin'");
        statement.execute("INSERT INTO public.organization (organization_id, display_name) VALUES "
                + "('" + org + "', 'Export " + key + "')");
        document(statement, org, id, key);
        statement.execute("INSERT INTO public.audit_event (organization_id, action, resource_type, "
                + "resource_id, purpose, scope, correlation_id, outcome) VALUES "
                + "('" + org + "', 'released', 'documents', '" + id + "', "
                + "'EXPORT', 'EXPORT', 'corr', 'SUCCESS')");
    }

    private static void document(Statement statement, String org, String id, String key)
            throws Exception {
        statement.execute("INSERT INTO public.document_artifact (organization_id, id, version, "
                + "uploader_subject, context_id, patient_id, file_name, file_type, size_bytes, checksum, "
                + "object_key, object_version, verdict, state, created_at) VALUES ('" + org + "', '" + id
                + "', 1, 'admin', 'ctx-" + key + "', 'patient', 'scan.pdf', 'application/pdf', 4, '"
                + "a".repeat(64) + "', '" + key + "', 1, 'clean', 'completed', now())");
        statement.execute("INSERT INTO public.document_release (organization_id, revision_id, "
                + "revision_version, content_checksum, policy_version, released_by, released_at) VALUES "
                + "('" + org + "', '" + id + "', 1, '" + "a".repeat(64) + "', '"
                + TenantExportService.POLICY_VERSION + "', 'admin', now())");
    }

    @Test
    void authorizedSourcesContainOnlyTheActiveTenant() {
        List<ExportSource> sources = store.authorizedSources(TenantExportService.POLICY_VERSION);
        assertEquals(1, sources.size());
        assertEquals("11111111-1111-1111-1111-111111111111", sources.get(0).recordId());
        assertEquals("doc-a", sources.get(0).objectId());
        assertEquals("release_policy", sources.get(0).authorization());
    }

    @Test
    void auditHistoryIsTenantScoped() {
        List<AuditEntry> entries = store.auditFor("11111111-1111-1111-1111-111111111111");
        assertEquals(1, entries.size());
        assertEquals("released", entries.get(0).action());
        assertTrue(store.auditFor("22222222-2222-2222-2222-222222222222").isEmpty());
    }

    /**
     * A refused export must leave its EXPORT_DENIED audit row behind even
     * though the 403 rolls the command transaction back (#1948): the denial
     * is appended in a second, committed transaction before rethrowing.
     */
    @Test
    void deniedStartAuditSurvivesRollbackOnRealPostgres() throws Exception {
        HikariConfig config = new HikariConfig();
        config.setJdbcUrl(URL);
        config.setUsername("aurevia_app");
        config.setPassword("");
        config.setMaximumPoolSize(4);
        try (HikariDataSource application = new HikariDataSource(config)) {
            NamedParameterJdbcTemplate named = new NamedParameterJdbcTemplate(application);
            ExportPermissionGuard denying = mock(ExportPermissionGuard.class);
            when(denying.mayExport(any())).thenReturn(false);
            TenantExportService service = new TenantExportService(
                    new JdbcExportStore(named), mock(ObjectStorePort.class), new ExportDigests(),
                    denying, new AuditAppender(named),
                    Clock.fixed(Instant.parse("2026-11-21T10:00:00Z"), ZoneOffset.UTC),
                    new TransactionTemplate(new TenantGuardTransactionManager(application)));
            TenantContext.set(new TenantContext(ORG_A, "admin", "EXPORT", "corr"));

            long before = deniedAuditCount();
            ApiException failure = assertThrows(ApiException.class, service::start);
            assertEquals(403, failure.status());
            assertEquals("FORBIDDEN", failure.code());
            assertEquals(before + 1, deniedAuditCount(),
                    "the EXPORT_DENIED row must survive the refused start rollback");
        }
    }

    /** Count committed EXPORT_DENIED/start rows visible to the active tenant. */
    private static long deniedAuditCount() throws Exception {
        try (Statement statement = connection.createStatement()) {
            statement.execute("SET app.current_org = '" + ORG_A + "'");
            statement.execute("SET app.actor = 'admin'");
            try (ResultSet result = statement.executeQuery(
                    "SELECT count(*) FROM public.audit_event WHERE action = 'EXPORT_DENIED' "
                            + "AND outcome = 'DENIED' AND resource_id = 'start'")) {
                assertTrue(result.next());
                return result.getLong(1);
            }
        }
    }

    @Test
    void aJobFromAnotherTenantIsInvisibleAndExpiryIsDurable() {
        ExportJob job = new ExportJob("71111111-1111-1111-1111-111111111111", "COMPLETE",
                "export-a", 1, "b".repeat(64),
                "2026-11-21T10:00:00Z", "2026-11-22T10:00:00Z");
        assertTrue(store.save(job));
        useTenant(ORG_B);
        assertTrue(store.find(job.id()).isEmpty());
        assertFalse(store.markExpired(job.id()));
        useTenant(ORG_A);
        assertTrue(store.find(job.id()).isPresent());
        assertTrue(store.markExpired(job.id()));
        assertEquals("EXPIRED", store.find(job.id()).orElseThrow().status());
    }
}
