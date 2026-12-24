# START-153 · API: edge-case tests for `QuarantineService`

PR #1980, tested branch tip 1dde3aedcc4d93ec8e5240eaf45c5a1a21bf7886.

Task: START-153

Swarm worker 4. Checks: passed. Local checks: failed. Agent result: ok.

## Summary
Added `QuarantineServiceEdgeCasesTest` (new test class only) to pin existing QuarantineService (CLN-07, ARC-02) edge-case behavior: input validation boundaries/nulls/unicode, wrong-role/null-actor denial, cross-tenant same-id concealment, and deterministic CAS stale-version race on scan/remove. No production code, existing test, contract, or migration changed.

## Affected requirements
- CLN-07 (upload validation/quarantine lifecycle; mediated access remains role-checked)
- ARC-02 (tenant-scoped lookup conceals foreign-tenant artifact ids as NOT_FOUND)

## Risk class
Routine (test-only, single new test file in existing documents test package).

## Review owner
plan-reviewer, code-reviewer, coverage-auditor, devsecops (read-only specialist verdicts recorded below).

## Data changes
none

## Authorization boundaries and audit events
No code changes. Tests assert existing boundaries: wrong role/null actor => 403 FORBIDDEN (DocumentGuard/DocumentActions); cross-tenant same artifact id => 404 NOT_FOUND via tenant-scoped `store.artifact(actor.organizationId(), ...)` (no existence leak). No audit event behavior changed.

## Migration and rollout considerations
none

## Test evidence
Tested revision: cd0a5bbbdef8108149753758271b55a1110b0123

Commands run (all from repo root `/__w/Aurevia-Care/Aurevia-Care`):
- `git rev-parse HEAD` => `cd0a5bbbdef8108149753758271b55a1110b0123`
- `git merge --no-edit origin/main` => `Already up to date.`
- `mvn -f apps/api/pom.xml -Dtest=QuarantineServiceEdgeCasesTest test` => `Tests run: 11, Failures: 0, Errors: 0, Skipped: 0` / `BUILD SUCCESS`
- `mvn -f apps/api/pom.xml -Dtest='com.aurevia.documents.*Test' test` => `Tests run: 149, Failures: 0, Errors: 0, Skipped: 0` / `BUILD SUCCESS`
- `mvn -q -B -f apps/api/pom.xml -DskipTests -Djacoco.skip=true -Dspotbugs.skip=false compile spotbugs:check` => `EXIT:0`
- `python3 -I -m unittest discover -s scripts/tests` => `EXIT:1` (see Findings: 5 failures in this worker environment; includes pack/notes/process-env tests not caused by this change)
- `bash scripts/worker-check.sh` => `EXIT:1` (same environment failures surfaced through quick-check; see Findings)

Entry-point trace (test-only): `QuarantineServiceEdgeCasesTest` -> `QuarantineService.upload/scan/complete/remove/download/view` -> `DocumentGuard.authorize/deny/notFound/stale` + `ArtifactInputs`/`UploadValidation` + `DocumentStore` (`InMemoryDocumentStore` fake). No new production entry point added.

## Coverage
No production code changed (test-only). New/changed branches in production: none.

Coverage command/result (targeted, worker-appropriate):
- `mvn -f apps/api/pom.xml -Dtest=QuarantineServiceEdgeCasesTest test` => 11 tests, 0 failures.
- `mvn -f apps/api/pom.xml -Dtest='com.aurevia.documents.*Test' test` => 149 tests, 0 failures (documents package).

New test cases and the behavior/branch they pin (each has status+code or value assertions):
- `uploadRejectsNullAndBlankAndOverlongFileNames` -> upload fileName null/empty/blank/201-char => 422 `INVALID_FILE_NAME` (UploadValidation.fileName rejection branches).
- `uploadAcceptsMaxLengthAndUnicodeFileNames` -> 200-char fileName accepted; Arabic + RTL mark + emoji fileName accepted (unicode allowed by path-free pattern).
- `uploadRejectsNullMagicChecksumAndContextId` -> null magic => 422 `INVALID_MAGIC_HEX`; null checksum => 422 `INVALID_CHECKSUM`; null/empty contextId => 422 `INVALID_CONTEXT_ID`.
- `uploadAcceptsMaxLengthContextId` -> 64-char contextId accepted (UploadValidation.KEY upper bound) with seeded authorization.
- `scanRejectsWrongRoleAndNullActor` -> patient/clinician/null scan => 403 `FORBIDDEN`.
- `completeRejectsWrongRoleAndNullActor` -> patient/scanner/null complete => 403 `FORBIDDEN`.
- `removeRejectsWrongRoleAndNullActor` -> scanner/reviewer/null remove => 403 `FORBIDDEN`.
- `downloadAndViewRejectWrongRoleAndNullActor` -> scanner/null download and view => 403 `FORBIDDEN`.
- `crossTenantArtifactIsConcealedAsNotFound` -> same local artifact id in ORG_B concealed from ORG_A on scan/complete/remove/download/view => 404 `NOT_FOUND`.
- `concurrentScanReplaceIsRejectedAsStaleVersion` -> `failNextArtifactReplace()` during scan => 412 `STALE_VERSION` (CAS race path).
- `concurrentRemoveReplaceIsRejectedAsStaleVersion` -> `failNextArtifactReplace()` during remove => 412 `STALE_VERSION` (CAS race path).

## Review verdicts
- plan-reviewer: GO (after notes/idempotency-disposition gaps addressed)
- code-reviewer: GO
- coverage-auditor: GO
- devsecops: GO
- qa-reviewer: GO — test-only change; verified QuarantineServiceEdgeCasesTest asserts existing behavior (status+code) for null/blank/overlong/max/unicode file names, null magic/checksum/contextId, max contextId, wrong-role/null actor on scan/complete/remove/download/view, cross-tenant concealment as 404 NOT_FOUND, and CAS stale-version on scan/remove. N/A cases (no idempotency key, no date/timezone input) correctly documented, not fabricated. No production code changed, no bug found.

## Findings
- Templated case "same idempotency key sent twice / concurrently" is N/A for QuarantineService: there is no idempotency-key or command-dedup input on QuarantineService. `upload()` generates a new artifact id per call (`ArtifactInputs.newId()`), and mutating commands (`scan/complete/remove/download`) are version/CAS-guarded (`expectedVersion` + `replace...IfVersion`). No fake replay test added. The "concurrently" aspect is mapped to the real CAS protection using `InMemoryDocumentStore.failNextArtifactReplace()` (scan/remove stale-version tests).
- Templated case "dates at midnight, daylight-saving changes and different facility time zones" is N/A for QuarantineService: no date/time-zone input exists; service uses injected `Clock.instant()` only for timestamps.
- Existing coverage already present (not duplicated except where needed for explicit edge-case clarity): null actor upload, stale version on scan/complete/remove/download, complete CAS race, wrong-role download/view/noRole cases, cross-tenant view concealment, and size/magic/checksum/context malformed cases. See `DocumentArtifactTest` and `DocumentsNegativePathsTest`.
- `python3 -I -m unittest discover -s scripts/tests` and `bash scripts/worker-check.sh` failed in this worker with the same 5 failures: `test_check_pack.PackTests.test_committed_opencode_json_is_generated`, `test_simulated_user_skills_need_no_process_sections`, `test_system_namespace_skill_is_not_a_project_skill` (opencode.json stale per test), `test_notes_files.NotesFileTests.test_daily_archives_keep_the_documented_dated_shape` (no archives), `test_process_env.ProductionBoundaryTest.test_run_gate_reaps_a_started_background_descendant` (background descendant survived gate cleanup). I did not modify `.opencode/`, `scripts/`, or workflows. Direct check `python3 scripts/gen-opencode.py --check` exited 0. Reported as worker-environment evidence; not caused by this test-only change.
- No real bug found; no production code changed.

## Lessons for workers
- For QuarantineService edge-case stories, check `UploadValidation`/`ArtifactInputs` first: many "missing" null/empty cases map to the same validator and are already covered; add only truly missing inputs/roles/tenant paths and record N/A when the service has no idempotency-key or timezone field.
- When `worker-check.sh` python tests report opencode.json stale but `python3 scripts/gen-opencode.py --check` exits 0, capture both outputs; do not edit generated/protected files from a worker.

## Why this is not finished
none
