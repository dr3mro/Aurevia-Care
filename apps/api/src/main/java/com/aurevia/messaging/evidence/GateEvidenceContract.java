package com.aurevia.messaging.evidence;

import java.time.Instant;
import java.util.List;

/**
 * Domain vocabulary for synthetic G3 gate evidence.
 *
 * <p>The types here are pure values: they carry no transport or persistence
 * concerns. Every collection-bearing record freezes its list in the compact
 * constructor so a caller cannot mutate an evidence record after it has been
 * evaluated and chained. All fixtures are synthetic; no patient data is used.</p>
 */
public final class GateEvidenceContract {

    private GateEvidenceContract() {
    }

    /**
     * The five G3 evidence categories required by the specification gates.
     */
    public enum Category {
        /** Restore and reconciliation evidence (OPS-04, ARC-05). */
        RESTORE("restore"),
        /** Downtime, runbook and replay evidence (OPS-05). */
        DOWNTIME("downtime"),
        /** Load and capacity evidence (OPS-03). */
        LOAD("load"),
        /** Accessibility and localization evidence (UX-01). */
        ACCESSIBILITY("accessibility"),
        /** Audit completeness and chain evidence (OPS-02). */
        AUDIT("audit");

        private final String wire;

        /**
         * Create a category with its stable wire key.
         *
         * @param wire lowercase key used in persisted and serialized evidence
         */
        Category(String wire) {
            this.wire = wire;
        }

        /**
         * Return the stable lowercase key.
         *
         * @return machine-readable category key
         */
        public String wire() {
            return wire;
        }

        /**
         * Parse a stored or supplied category key.
         *
         * @return the matching category
         * @throws IllegalArgumentException when the key is unknown
         */
        public static Category from(String value) {
            for (Category candidate : values()) {
                if (candidate.wire.equals(value)) {
                    return candidate;
                }
            }
            throw new IllegalArgumentException("unknown evidence category: " + value);
        }
    }

    /**
     * Outcome of a single evidence category or of the whole report.
     */
    public enum Verdict {
        /** Every check in scope passed. */
        PASS("pass"),
        /** At least one check in scope failed. */
        FAIL("fail");

        private final String wire;

        /**
         * Create a verdict with its stable wire key.
         *
         * @param wire lowercase key used in persisted and serialized evidence
         */
        Verdict(String wire) {
            this.wire = wire;
        }

        /**
         * Return the stable lowercase key.
         *
         * @return machine-readable verdict key
         */
        public String wire() {
            return wire;
        }

        /**
         * Parse a stored or supplied verdict key.
         *
         * @return the matching verdict
         * @throws IllegalArgumentException when the key is unknown
         */
        public static Verdict from(String value) {
            for (Verdict candidate : values()) {
                if (candidate.wire.equals(value)) {
                    return candidate;
                }
            }
            throw new IllegalArgumentException("unknown evidence verdict: " + value);
        }
    }

    /**
     * Immutable snapshot metadata used by the restore drill.
     *
     * @param hash       deterministic hash of the captured state
     * @param version     application or schema version captured in the snapshot
     * @param capturedAt instant the snapshot was taken
     */
    public record Snapshot(String hash, String version, Instant capturedAt) {
    }

    /**
     * One immutable journal event in the synthetic restore scenario.
     *
     * @param eventId    stable event identifier used for replay reconciliation
     * @param hash       deterministic hash of the event payload
     * @param occurredAt instant the event was originally recorded
     */
    public record JournalEvent(String eventId, String hash, Instant occurredAt) {
    }

    /**
     * Observed result of a synthetic restore and journal replay.
     *
     * @param stateHash        recomputed state hash after restore and replay
     * @param replayedEventIds event identifiers replayed in order
     * @param startedAt        instant the restore started
     * @param completedAt      instant the restore completed
     */
    public record RestoreResult(String stateHash, List<String> replayedEventIds,
                                Instant startedAt, Instant completedAt) {
        /**
         * Freeze the replayed event identifiers so evidence cannot be mutated after capture.
         *
         * @throws NullPointerException when {@code replayedEventIds} is null
         */
        public RestoreResult {
            replayedEventIds = List.copyOf(replayedEventIds);
        }
    }

    /**
     * The four required downtime runbook elements checked by the downtime evaluator.
     *
     * @param paperCapture          whether paper capture is available during downtime
     * @param patientIdentification whether patient identification steps are defined
     * @param criticalContacts      whether critical contacts are reachable and documented
     * @param supervisedBackEntry   whether supervised back-entry is required before normal use
     */
    public record DowntimeRunbook(boolean paperCapture, boolean patientIdentification,
                                  boolean criticalContacts, boolean supervisedBackEntry) {
    }

    /**
     * One idempotent replay command used to prove recovery replay safety.
     *
     * @param key    idempotency key that identifies the logical command
     * @param digest digest of the command payload for conflict detection
     */
    public record IdempotentCommand(String key, String digest) {
    }

    /**
     * One measured latency sample from the synthetic load run.
     *
     * @param command    {@code true} for a command/write sample, {@code false} for a read sample
     * @param durationMs observed duration in milliseconds
     */
    public record LatencySample(boolean command, long durationMs) {
    }

    /**
     * Availability measurement over a fixed request population.
     *
     * @param successes number of successful requests
     * @param total     total number of requests attempted
     */
    public record Availability(long successes, long total) {
    }

    /**
     * The approved pilot load profile used for capacity evidence.
     *
     * @param organizations     number of organizations in the pilot profile
     * @param charts            total patient charts represented
     * @param concurrentStaff   concurrently active staff users
     * @param requestsPerSecond mixed API request rate sustained during the run
     * @param durationMinutes   run duration in minutes
     */
    public record LoadProfile(int organizations, int charts, int concurrentStaff,
                              int requestsPerSecond, int durationMinutes) {
        /** The specification's pilot profile: 20/100000/200/50/30. */
        public static final LoadProfile PILOT = new LoadProfile(20, 100_000, 200, 50, 30);
    }

    /**
     * One accessibility check for a locale and criterion.
     *
     * @param criterion  accessibility criterion identifier
     * @param locale     locale under test
     * @param rtlCapable whether the rendered flow supports right-to-left layout for this locale
     * @param passed     whether the check passed
     * @param owner      accountable owner for the check result
     */
    public record AccessibilityCheck(String criterion, String locale, boolean rtlCapable,
                                     boolean passed, String owner) {
    }

    /**
     * One audit event with the mandatory audit-trail fields.
     *
     * @param actor         actor who performed the action
     * @param purpose       declared business purpose
     * @param scope         tenant or system scope for the action
     * @param correlationId request correlation identifier
     * @param action        action performed
     * @param resourceId    affected resource identifier
     * @param timestamp     instant the action was recorded
     * @param outcome       recorded outcome
     */
    public record AuditEvent(String actor, String purpose, String scope, String correlationId,
                             String action, String resourceId, Instant timestamp, String outcome) {
    }

    /**
     * All synthetic fixture families needed to produce the composite gate-evidence report.
     *
     * @param snapshot      restore snapshot metadata
     * @param journal       journal events expected to be replayed
     * @param restore       observed restore outcome
     * @param runbook       downtime runbook readiness flags
     * @param commands      original idempotent commands
     * @param effects       effects observed after recovery replay
     * @param profile       load profile under test
     * @param samples       measured latency samples
     * @param availability  measured availability
     * @param accessibility accessibility checks by locale and criterion
     * @param audit         audit events inspected for completeness
     */
    public record EvidenceInput(Snapshot snapshot, List<JournalEvent> journal, RestoreResult restore,
                                DowntimeRunbook runbook, List<IdempotentCommand> commands,
                                List<IdempotentCommand> effects, LoadProfile profile,
                                List<LatencySample> samples, Availability availability,
                                List<AccessibilityCheck> accessibility, List<AuditEvent> audit) {
        /**
         * Freeze every collection-bearing fixture so evidence cannot change after evaluation.
         *
         * @throws NullPointerException when any collection component is null
         */
        public EvidenceInput {
            journal = List.copyOf(journal);
            commands = List.copyOf(commands);
            effects = List.copyOf(effects);
            samples = List.copyOf(samples);
            accessibility = List.copyOf(accessibility);
            audit = List.copyOf(audit);
        }
    }

    /**
     * The evidence produced for one evaluated category.
     *
     * @param category   evidence category
     * @param detail     deterministic summary or failure-code detail
     * @param verdict    pass/fail outcome for the category
     * @param observedAt instant the evidence was observed or evaluated
     */
    public record EvidenceRecord(Category category, String detail, Verdict verdict, Instant observedAt) {
    }

    /**
     * One append-only ledger entry chaining an evidence record to its predecessor.
     *
     * @param sequence     1-based sequence number in the chain
     * @param record       evidence record committed by this entry
     * @param previousHash hash of the previous entry, or {@value com.aurevia.messaging.evidence.EvidenceLedger#GENESIS} for the first
     * @param hash         hash of this entry's canonical content and predecessor
     */
    public record LedgerEntry(long sequence, EvidenceRecord record, String previousHash, String hash) {
    }

    /**
     * The immutable composite gate-evidence report for one organization.
     *
     * @param organizationId owning organization identifier
     * @param records        category evidence records in evaluation order
     * @param chainHead      hash of the final ledger entry for this report
     * @param verdict        overall verdict, pass only when every category passed
     * @param generatedAt    instant the report was generated
     */
    public record GateEvidenceReport(String organizationId, List<EvidenceRecord> records,
                                     String chainHead, Verdict verdict, Instant generatedAt) {
        /**
         * Freeze the category records so the report is immutable after creation.
         *
         * @throws NullPointerException when {@code records} is null
         */
        public GateEvidenceReport {
            records = List.copyOf(records);
        }
    }
}
