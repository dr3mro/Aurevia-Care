package com.aurevia.messaging.attachments;

import java.util.Optional;
import java.util.Set;

import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.transaction.support.TransactionTemplate;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import com.aurevia.api.ApiException;
import com.aurevia.api.IfMatch;
import com.aurevia.api.contract.ApiErrorCode;
import com.aurevia.api.contract.IdempotencyKey;
import com.aurevia.messaging.acknowledgment.InstructionFactStore;
import com.aurevia.messaging.attachments.AttachmentContract.Actor;
import com.aurevia.messaging.attachments.AttachmentContract.Attachment;
import com.aurevia.messaging.attachments.AttachmentContract.AttachmentState;
import com.aurevia.messaging.attachments.AttachmentContract.FileRequest;
import com.aurevia.staff.StaffRepository;
import com.aurevia.tenant.TenantContext;

/**
 * HTTP command that files a published patient-supplied attachment in the chart.
 *
 * <p>This is a thin adapter over
 * {@link com.aurevia.messaging.attachments.AttachmentService}; the lifecycle and
 * append-only fact invariants stay in the domain service and the V82 ledger.
 * Every authorization input is re-derived from a live server-side fold on the
 * request: the caller's active roles, the staff-to-unit assignment and the
 * tenant-owned chart subject. None of them is accepted from the command body.
 * A prior filing fact makes a retry a no-op, so original bytes and the
 * immutable attachment version are never rewritten.</p>
 */
@RestController
@RequestMapping("/api/v1/patient/files")
public final class AttachmentFilingController {

    private final AttachmentService service;
    private final AttachmentStore store;
    private final StaffRepository staff;
    private final InstructionFactStore assignments;
    private final EncounterStore encounters;
    private final TransactionTemplate transactions;

    /**
     * Create the filing route over injected collaborators.
     *
     * @param service      attachment domain service
     * @param store        tenant-scoped attachment store and fact ledger
     * @param staff        fresh membership and role source
     * @param assignments  live staff-to-unit assignment fold
     * @param encounters   tenant-owned encounter-to-patient verifier
     * @param transactions tenant-guarded transaction template
     */
    @Autowired
    public AttachmentFilingController(AttachmentService service, AttachmentStore store,
                                       StaffRepository staff, InstructionFactStore assignments,
                                       EncounterStore encounters, TransactionTemplate transactions) {
        this.service = service;
        this.store = store;
        this.staff = staff;
        this.assignments = assignments;
        this.encounters = encounters;
        this.transactions = transactions;
    }

    /**
     * File one published attachment as an authorized reviewer.
     *
     * <p>All refusal checks run before the ledger is consulted, so an already
     * filed attachment is never returned to a caller whose authorization has
     * since lapsed. A successful command appends exactly one
     * {@link com.aurevia.messaging.attachments.AttachmentContract.EventType#FILED_TO_CHART}
     * fact; a retry returns the unchanged projection without a second fact.
     * Idempotency here is per attachment ("file once"); key-level replay is owned
     * by the platform's idempotency filter.</p>
     *
     * @param id       attachment identifier from the path
     * @param request  chart subject and non-sensitive provenance note
     * @param ifMatch  expected attachment version
     * @param idem     caller retry key, validated before any domain work
     * @return the unchanged attachment
     * @throws ApiException on missing context, denial, stale version, missing
     *                      chart subject or an unpublished attachment
     */
    @PostMapping("/{id}/file")
    public Attachment file(@PathVariable String id, @RequestBody FileRequest request,
                           @RequestHeader(value = "If-Match", required = false) String ifMatch,
                           @RequestHeader(value = "Idempotency-Key", required = false) String idem) {
        TenantContext context = context();
        int expected = IfMatch.parse(ifMatch);
        IdempotencyKey.parse(idem);
        Attachment current = store.attachment(context.organizationId(), id)
                .orElseThrow(() -> new ApiException(404, "NOT_FOUND", "attachment not found"));
        Set<String> roles = Set.copyOf(
                transactions.execute(status -> staff.activeRoles(context.subject())));
        if (roles.stream().noneMatch(role -> AttachmentActions.allows(AttachmentActions.FILE, role))) {
            throw new ApiException(403, "FORBIDDEN",
                    "missing " + AttachmentActions.FILE + " permission");
        }
        // Unit authorization precedes the version probe so a caller outside the
        // receiving unit cannot use the response code to test version freshness.
        // The attachment's own unit is only the target of the check; the
        // authoritative answer comes from the live staff-unit fold.
        if (!assignments.isStaffAssignedToUnit(
                context.organizationId(), context.subject(), current.unitId())) {
            throw new ApiException(403, "WRONG_UNIT",
                    "the clinician is not assigned to the receiving unit");
        }
        if (current.version() != expected) {
            throw ApiErrorCode.STALE_VERSION.exception();
        }
        // Validate before probing: the encounter fold casts the key to uuid, while
        // the domain contract accepts any bounded opaque key.
        // Encounter identifiers are UUIDs in the RLS fold; validating the form here
        // keeps a key-shaped but non-UUID value from becoming a database error.
        String encounterId = AttachmentInputs.uuid(request.encounterId(), "encounterId");
        // The encounter fold is a plain JDBC repository, so bind the tenant GUC
        // through the guarded transaction before reading forced-RLS rows.
        Optional<String> encounterPatient = transactions.execute(status ->
                encounters.patientId(context.organizationId(), encounterId));
        if (encounterPatient.isEmpty()) {
            throw new ApiException(404, "NOT_FOUND", "chart subject not found");
        }
        if (current.state() != AttachmentState.PUBLISHED) {
            throw new ApiException(409, "NOT_PUBLISHED", "only published material can be filed");
        }
        // Filing is idempotent per attachment, not per client key: the global
        // keyed replay filter owns key-level semantics. The indexed ledger
        // probe prevents a second fact when a retry reaches this handler.
        if (store.hasFilingFact(context.organizationId(), current.id())) {
            return current;
        }
        Actor actor = new Actor(context.organizationId(), context.subject(), roles, null, current.unitId());
        return service.fileIntoChart(actor, current.id(), request, expected);
    }

    /**
     * Read the active tenant context, failing closed when none is bound.
     *
     * @return the bound tenant context
     */
    private static TenantContext context() {
        TenantContext context = TenantContext.current();
        if (context == null) {
            throw new ApiException(401, "UNAUTHENTICATED", "authentication required");
        }
        return context;
    }
}
