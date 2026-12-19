# START-176 · API: edge-case tests for `ClinicController`

PR #2010, tested branch tip 5ac9f6dbb3e1b60a27d4e959791933e8322aa6dd.

Task: START-176

Swarm worker 3. Checks: passed. Local checks: failed. Agent result: ok.

## Summary
START-176 (CLN-01, ARC-02): added edge-case test class `ClinicControllerEdgeCasesTest` for `ClinicController` (thin HTTP adapter). Tests pin real controller behavior only: If-Match parse edge cases (empty/whitespace/zero/negative) for all 4 versioned endpoints, stale-version (412 STALE_VERSION) propagation unchanged from service, and pass-through/delegation for Unicode/RTL-mark/emoji, representative long values, and null/empty fields. No production code, existing test, contract, or migration changed.

## Affected requirements
- CLN-01 — reception/check-in/worklist flow; controller adapts check-in/worklist commands (identity verification, check-in, encounter open, worklist, assign, handoff, intake).
- ARC-02 — tenant derived from auth/fail closed; controller has no tenant/role input (enforced by `CheckInService` + tenant-guarded repository/RLS), confirmed as N/A at controller boundary.

## Risk class
Routine (test-only; no production behavior, contract, migration, or security boundary change).

## Review owner
orca (worker) + read-only reviewers: plan-reviewer, code-reviewer, coverage-auditor, devsecops.

## Data changes
None.

## Authorization boundaries and audit events
None changed. Controller delegates to `CheckInService` which owns authorization/audit; no new route or permission.

## Migration and rollout considerations
None.

## Test evidence
Tested revision: b87aed28ff026875462c6906c385eaae640b3e0d

Acceptance mapping:
1. Read `ClinicController.java` (parses If-Match via `com.aurevia.api.IfMatch.parse`, delegates all behavior to `CheckInService`; no role/tenant/idempotency/date-time inputs). Read called classes `CheckInService` (role/membership/facility-scope authorization, verification-required, stale-version compare, tenant context, transactional/audit behavior), `CheckInCommands`, `WorkflowInputs`, `WorklistPolicy`, `IfMatch`. Reviewed existing tests `it.schedulingcheckin.ClinicControllerTest`, `WorkflowInputsTest`, `CheckInServiceTest`.
2. Added `ClinicControllerEdgeCasesTest` (same mockito/direct-controller style) covering missing real controller cases.
3. Asserted only current behavior. No production bug found.
4. Ran targeted tests and SpotBugs.
5. No missing scope item; N/A cases recorded below.

Case mapping (templated list):
- empty/null/maximum-length input: covered where real. Empty/whitespace If-Match (`""`, `"   "`) -> 428 PRECONDITION_REQUIRED for all 4 versioned endpoints. Null If-Match -> 428 already covered by existing `ClinicControllerTest` (cited). Null/empty field values passed through by `delegatesNullFieldValuesWithoutControllerValidation` (real pass-through). Maximum-length constraint is N/A at controller (no length validation/truncation in `ClinicController`/`CheckInCommands`/`IfMatch`); representative long values asserted as pass-through only.
- Arabic text, RTL mark, emoji: covered (`"وصول طارئ\u200F🏥"` and Arabic long text pass-through).
- wrong role: N/A for controller (no role input). Nearest protection: `CheckInService.authorize` active-membership/role checks + DENIED audit.
- other-tenant identifier (must look like not found): N/A for controller (no tenant context). Nearest protection: `CheckInService.facilityDenial` + tenant-guarded repository + PostgreSQL RLS/FORCE RLS (ARC-02).
- stale version: covered at boundary (`ApiException(412,"STALE_VERSION",...)` propagated unchanged; service invoked with parsed version).
- same idempotency key twice/concurrently: N/A for controller (no Idempotency-Key header/param). Nearest protection: service transaction/DB uniqueness & compare-and-set.
- midnight/DST/facility time zones: N/A for controller (no date/time input; only `Instant` values passed/returned). Nearest protection: `Instant`/scheduling layer.

Commands (targeted; no full `mvn verify`):
```sh
run_tmp="$(mktemp -d /tmp/aurevia-orca.XXXXXX)"
mvn -f apps/api/pom.xml -Dtest=ClinicControllerEdgeCasesTest,ClinicControllerTest test > "$run_tmp/mvn-test2.out" 2>&1; echo "EXIT:$?"; tail -10 "$run_tmp/mvn-test2.out"
```
Final lines:
```
EXIT:0
[INFO] Results:
[INFO] 
[INFO] Tests run: 13, Failures: 0, Errors: 0, Skipped: 0
[INFO] 
[INFO] ------------------------------------------------------------------------
[INFO] BUILD SUCCESS
[INFO] ------------------------------------------------------------------------
[INFO] Total time:  19.909 s
[INFO] Finished at: 2026-12-16T21:31:02Z
[INFO] ------------------------------------------------------------------------
```

```sh
run_tmp="$(mktemp -d /tmp/aurevia-orca.XXXXXX)"
mvn -q -B -f apps/api/pom.xml -Pno-security -Dspotbugs.skip=false -DskipTests compile spotbugs:check > "$run_tmp/spotbugs.out" 2>&1; echo "EXIT:$?"; tail -10 "$run_tmp/spotbugs.out"
```
Final lines:
```
EXIT:0
```

## Coverage
Test-only change (no production code changed, no new production branch). New test assertions/branches covered:
- `checkInRejectsEmptyWhitespaceZeroAndNegativeIfMatch` — IfMatch parse: blank `""` and `"   "` -> 428/PRECONDITION_REQUIRED; numeric-but-invalid `"0"` and `"-1"` -> 422/INVALID_IF_MATCH; `verifyNoInteractions(service)`.
- `assignRejectsEmptyWhitespaceZeroAndNegativeIfMatch` — same IfMatch parse branches for assign endpoint.
- `handoffRejectsEmptyWhitespaceZeroAndNegativeIfMatch` — same IfMatch parse branches for handoff endpoint.
- `openEncounterRejectsEmptyWhitespaceZeroAndNegativeIfMatch` — same IfMatch parse branches for openEncounter endpoint.
- `staleVersionFromServicePropagatesUnchanged` — stale 412 propagation unchanged for checkIn/assign/handoff/openEncounter; asserts same exception instance and service invoked with parsed expected version/id/request.
- `delegatesUnicodeLongAndEmptyValuesWithoutMangling` — pass-through/no-mangling for Arabic+RTL mark+emoji reason, representative long text/ids/codes, empty facility code, null/explicit limit; verifies delegated arguments and returned bodies/status.
- `delegatesNullFieldValuesWithoutControllerValidation` — null/empty field values passed through to service.verify/worklist with same request/args (no controller null validation).

Existing coverage cited (not duplicated): `ClinicControllerTest` null If-Match 428 for checkIn/openEncounter/assign, malformed "abc"/"x" 422, quoted `W/"1"`, happy-path delegation.

## Clinical and architecture review
Not required (routine test-only change; no signed data, cross-org sharing, patient association, prescribing, or critical results). Clinical safety note: no controller behavior fabricated; role/tenant/idempotency/time-zone controls remain owned by service/DB layers as mapped above.

## Review verdicts
- plan-reviewer: GO (after fixing required gaps: named verification commands; remapped max-length as N/A at controller/representative pass-through only; mapped null precondition to existing ClinicControllerTest and added explicit null/empty pass-through assertion)
- code-reviewer: GO
- devsecops: GO
- coverage-auditor: GO
- aurevia-qa-reviewer: GO

## Findings
- `ClinicController` has no role/tenant/idempotency/date-time inputs; templated wrong-role/cross-tenant/idempotency/DST cases are N/A at this layer. Real protections: `CheckInService.authorize`/`facilityDenial`, tenant-guarded transactions/RLS, DB constraints/state machine (ARC-02/CLN-01).
- Existing `ClinicControllerTest` already covered null If-Match 428 and some malformed cases; this class adds missing empty/whitespace/zero/negative parse cases and stale 412 propagation/pass-through assertions.
- No production bug found.

## Lessons for workers
- For controller edge-case tasks, map templated cases to actual inputs: assert only parse/delegation/propagation the controller owns; mark service/DB-only cases N/A with the exact missing input and nearest real protection.
