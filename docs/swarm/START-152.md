# START-152 · API: edge-case tests for `PdfBindingService`

PR #1979, tested branch tip bdeaf8bcda059bcedea1e9ccf7447cf3c66ac88f.

Task: START-152

Swarm worker 3. Checks: passed. Local checks: failed. Agent result: ok.

## Summary
Added `PdfBindingServiceEdgeCasesTest` to pin missing edge-case behavior for `PdfBindingService` (CLN-07 PDF bind/release, ARC-02 tenant isolation). Test-only change; no production code, contract, or migration changed.

## Affected requirements
- CLN-07
- ARC-02

## Risk class
Routine (test-only coverage addition; no runtime behavior change).

## Review owner
orca (worker) with read-only plan/code/coverage/devsecops subagent reviews.

## Data changes
None.

## Authorization boundaries and audit events
No code changes. Tests assert existing boundaries: failRender denied for non-renderer roles (403 FORBIDDEN) with state unchanged; foreign job IDs concealed as 404 NOT_FOUND with no tenant-A audit fact naming the foreign job; foreign revision organization denied as 403 WRONG_TENANT on bind/release.

## Migration and rollout considerations
None.

## Test evidence
Tested revision: cd0a5bbbdef8108149753758271b55a1110b0123

Entry point to test trace (test-only): `PdfBindingService.requestRender/pickup/finish/fail/bind/release` -> `DocumentGuard`/`ArtifactInputs`/`UploadValidation`/`DocumentStore` behavior asserted by `PdfBindingServiceEdgeCasesTest`.

Commands run:
- `git rev-parse HEAD`
  - `cd0a5bbbdef8108149753758271b55a1110b0123`
- `mvn -f apps/api/pom.xml -pl . -Dtest='com.aurevia.documents.PdfBindingServiceEdgeCasesTest,com.aurevia.documents.DocumentArtifactTest,com.aurevia.documents.clauses.GeneratePdfsAsynchronouslyBindThemImmutableRevisionsTest' test`
  - `[INFO] Tests run: 58, Failures: 0, Errors: 0, Skipped: 0`
  - `[INFO] BUILD SUCCESS`
- `mvn -f apps/api/pom.xml -pl . -Dtest='com.aurevia.documents.PdfBindingServiceEdgeCasesTest' test` (re-run after small test refinements)
  - `[INFO] Tests run: 13, Failures: 0, Errors: 0, Skipped: 0`
  - `[INFO] BUILD SUCCESS`
- `mvn -q -B -f apps/api/pom.xml -Pno-security -Dspotbugs.skip=false -DskipTests compile spotbugs:check`
  - exit 0 (no SpotBugs findings)
- `bash scripts/quick-check.sh`
  - `EXIT:1`
  - `[INFO] Tests run: 58, Failures: 0, Errors: 0, Skipped: 0` / `BUILD SUCCESS` for the targeted trio (same command as above, recorded separately)
  - final lines: `FAILED (failures=5, skipped=1)` in `python3 -I -m unittest discover -s scripts/tests` (Ran 2652 tests in 239.542s). Failures unrelated to this change (only test + notes added): `test_check_pack` opencode.json stale/Ci-profile mismatch (3 tests), `test_daily_archives_keep_the_documented_dated_shape` (1), `test_run_gate_reaps_a_started_background_descendant` process cleanup (1). No Python/script files changed by this task.

## Coverage
Coverage command (targeted, this test-only change; worker gate does not run JaCoCo): `mvn -f apps/api/pom.xml -pl . -Dtest='com.aurevia.documents.PdfBindingServiceEdgeCasesTest,com.aurevia.documents.DocumentArtifactTest,com.aurevia.documents.clauses.GeneratePdfsAsynchronouslyBindThemImmutableRevisionsTest' test` — 58 tests, 0 failures.

New/changed production branches: none (test-only). Case -> test mapping (new test class `PdfBindingServiceEdgeCasesTest`):
- null/blank/65-char templateId rejected; 64-char max templateId accepted -> `requestRenderRejectsNullBlankAndOverlongTemplateId`
- null/blank/65-char revisionId rejected -> `requestRenderRejectsNullBlankAndOverlongRevisionId`
- null/blank/uppercase checksum rejected -> `requestRenderRejectsNullBlankAndUppercaseChecksum`
- null/blank language rejected (real INVALID_LANGUAGE) -> `requestRenderRejectsNullAndBlankLanguage`
- null objectKey rejected; 128-char max accepted; 129-char rejected -> `finishRenderRejectsNullObjectKeyAndAcceptsMaxLengthObjectKey`
- null/blank/65-char policyVersion rejected; 64-char max accepted -> `releaseRejectsNullBlankAndOverlongPolicyVersion`
- Arabic/RTL mark/emoji in key fields rejected (templateId/revisionId/policyVersion) per KEY regex; Arabic+RTL+emoji in failRender detail accepted and recorded -> `keyFieldsRejectArabicRtlMarkAndEmojiButDetailAcceptsUnicode`
- failRender detail null/blank becomes null (recorded as null), 200-char accepted, 201 rejected with state unchanged -> `failRenderAcceptsNullAndMaxDetailAndRejectsTooLongDetail`
- wrong role on failRender denied (clinician/scanner), job state unchanged -> `failRenderDeniesCallerWithoutRendererRole`
- foreign jobId on finishRender/failRender/bind concealed as 404 NOT_FOUND; no tenant-A audit fact names foreign job -> `foreignJobIdsAreConcealedAsNotFound`
- foreign revision org on bind/release denied as 403 WRONG_TENANT (actual behavior) -> `foreignRevisionOrganizationIsDeniedAsWrongTenant`
- failRender stale version 412 and state unchanged; failRender CAS race (failNextJobReplace) 412 and state unchanged -> `failRenderRejectsStaleVersionAndCasRace`
- finishRender CAS race (failNextJobReplace) 412 and state unchanged -> `finishRenderCasRaceIsRejectedAsStaleVersion`

N/A (no such input in service, not fabricated): no idempotency-key input (natural-key replay for requestRender/bind/release already covered by existing tests; CAS race covered by failNextJobReplace/failNextReleaseInsert paths in existing tests); no date/timezone input (service uses injected Clock.instant() only).

## Clinical and architecture review
Not required (test-only edge-case coverage; no clinical workflow, schema, contract, or security boundary change).

## Review verdicts
- plan-reviewer: GO
- code-reviewer: GO
- coverage-auditor: GO
- devsecops: GO
- qa-reviewer: GO

## Findings
- Plan-reviewer (initial NO-GO): notes missing at review time. Resolved by creating notes with exact commands/final lines and coverage mapping; re-review GO. Optional suggestions addressed where real (added null/blank language, blank checksum, removed unused authorization setup, added post-state assertions). PickupRender wrong-role/stale/foreign cases already covered by existing tests; not duplicated.
- Coverage-auditor (initial NO-GO): notes missing at review time. Resolved by notes; re-review GO. Optional post-state assertions added.
- Code-reviewer: GO (no findings).
- DevSecOps: GO (no findings). Confirmed synthetic fixtures only, tenant isolation assertions match actual behavior, no secrets/PHI/logging.
- No production bug found. No missing input fabricated.

## Lessons for workers
- For PdfBindingService, key fields (templateId/revisionId/policyVersion/jobId) use strict `[A-Za-z0-9_-]` validation so Unicode/RTL/emoji are rejected by design; only `failRender` detail is length-bounded free text and accepts Unicode. Cross-tenant behavior is mixed by real code: foreign revision org -> 403 WRONG_TENANT, foreign job lookup -> 404 NOT_FOUND with no audit fact.

## Why this is not finished
Not applicable. (quick-check.sh exited 1 due to 5 unrelated Python-test failures in the worker environment; no script/Python files changed by this task. Targeted Java tests and SpotBugs passed.)
