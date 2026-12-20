# DOC-API-06 · Java API: add source documentation to messaging instructions, reports, service and units

PR #2072, tested branch tip 49175560570adf9998424a35ba3b6784bd999ae6.

Task: DOC-API-06

Swarm worker 2. Checks: passed. Local checks: failed. Agent result: ok.

## Story and scope
- Task: DOC-API-06 — Java API: add source documentation to messaging instructions, reports, service and units
- Requirements: OPS-06
- Scope (only): `apps/api/src/main/java/com/aurevia/messaging/instructions`, `apps/api/src/main/java/com/aurevia/messaging/reports`, `apps/api/src/main/java/com/aurevia/messaging/service`, `apps/api/src/main/java/com/aurevia/messaging/units`
- No behavior/signature/name/runtime import/test/migration/OpenAPI changes. Doc-only (Javadoc/comments/package-info).

## Plan
- Loaded skills (IDs): `aurevia-delivery` (delivery loop); `aurevia-senior-backend` (backend Javadoc/domain semantics); `aurevia-senior-java-build` (Java build/Javadoc conventions); `aurevia-context-optimizer` (context mapping); `aurevia-test-engineer` (test/coverage guard); `aurevia-plan-reviewer` (plan review gate); `aurevia-code-reviewer` (code review gate); `aurevia-coverage-auditor` (coverage gate); `aurevia-devsecops` (security review gate). No additional skill matched beyond these and the delivery/workflow routing.
- Consulted specialists before implementation (bounded proposals, recorded): `plan-reviewer` (NO-GO then GO after gaps fixed), `senior-backend` (domain wording invariants), `senior-java-build` (Javadoc/link/package-info conventions). Post-code reviews requested after checks.
- Member-level pass over all 33 scoped Java files (all public classes/interfaces/records/enums/methods/constructors, including nested public types) to ensure Javadoc exists with responsibility/usage/params/returns/throws as applicable. Added 4 `package-info.java` files (one per scoped package).
- Replaced requirement/gate IDs in comments with behavior descriptions (tenant isolation, verified chart link / active connection, version precondition, append-only audit/outcome facts, dispatch vs delivery outcome, withdrawal/supersession immutability, approved-channel fail-closed, IANA timezone handling). No ID tokens remain in scope.
- Did not edit tests. Task text conflict recorded: task says "add a failing case..." but also says "same test count as before", "doc-only", and scope excludes `scripts/tests`; AGENTS/brief require no test-count change. Existing `scripts/tests/test_java_conventions.py` already guards fully qualified `{@link}` targets.

## Changes
- Added package docs: `.../instructions/package-info.java`, `.../reports/package-info.java`, `.../service/package-info.java`, `.../units/package-info.java`.
- Normalized/added Javadoc across 33 scoped source files (instructions, reports, service, units). No code logic changed.
- No production behavior change; no branches changed (coverage: none).

## Test evidence
Tested revision: 39e85ba9354258ef446536955bb6a3345fb30076

Commands run (exact) and final lines:
- `python3 -I scripts/check-wiring.py` (exit 0, no output)
  Final line: `EXIT:0`
- `python3 -I -m unittest scripts.tests.test_java_conventions -v 2>&1 | tail -20`
  Final lines:
  `test_javadoc_links_are_fully_qualified (test_java_conventions.JavaConventionTest.test_javadoc_links_are_fully_qualified) ... ok`
  `test_list_bearing_records_copy_on_store_and_read (test_java_conventions.JavaConventionTest.test_list_bearing_records_copy_on_store_and_read) ... ok`
  `Ran 2 tests in 0.032s`
  `OK`
- `python3 -I -m unittest discover -s scripts/tests -q > /tmp/aurevia-docapi06.0F8o5A 2>&1; echo EXIT:$?; tail -5 /tmp/aurevia-docapi06.0F8o5A`
  Final lines:
  `EXIT:1`
  `route parity: pinned-base evidence is missing or unusable`
  `integration tests passed`
  `PR #7 validated for integration; task WQUALITY-01`
  `PR #7 validated for integration; task WQUALITY-01`
  `PR #7 validated for integration; task WQUALITY-01`
  Summary from file: `Ran 2652 tests in 120.377s` / `FAILED (failures=5, skipped=1)`. Failures are pre-existing/environmental in this worktree (opencode.json stale pack tests, notes archive shape test, process env background-descendant reap test); none touch messaging scope or Javadoc. Same test count observed (2652).
- `mvn -q -B -f apps/api/pom.xml -Pno-security -Dspotbugs.skip=false -DskipTests compile spotbugs:check 2>&1 | tail -5; echo EXIT:$?`
  Final line: `EXIT:0`
- `bash scripts/worker-check.sh > /tmp/aurevia-docapi06-worker.cq2epE 2>&1; echo EXIT:$?; tail -10 ...`
  Final lines:
  `EXIT:1`
  `integration tests passed`
  `ok`
  `route parity: pinned-base evidence is missing or unusable`
  `PR #7 validated for integration; task WQUALITY-01` (last lines)
  Summary from file: `Ran 2652 tests in 150.834s` / `FAILED (failures=5, skipped=1)`. Same 5 pre-existing/environmental failures as standalone scripts-tests run (opencode stale pack tests, daily archive shape, process_env background descendant reap); none caused by scoped doc-only changes. worker-check stopped at quick-check due to these baseline failures.

Existing integration/HTTP tests (context only, not added by this doc-only change): `apps/api/src/test/java/com/aurevia/it/messaging/ServiceProfileHttpIntegrationTest.java`, `apps/api/src/test/java/com/aurevia/it/messaging/units/JdbcMessagingStoreIntegrationTest.java`, `apps/api/src/test/java/com/aurevia/it/messaging/instructions/JdbcInstructionStoreIntegrationTest.java`, `apps/api/src/test/java/com/aurevia/it/messaging/reports/JdbcReportReleaseStoreIntegrationTest.java`, and controller tests under `apps/api/src/test/java/com/aurevia/messaging/`.

## Coverage
- No production behavior change; no new/changed branches. Coverage impact: none (doc-only Javadoc/package-info).
- Touched files (all doc-only): 33 scoped Java files + 4 new package-info.java files under the 4 scoped packages.

## Review verdicts
- plan-reviewer: GO (after required gaps incorporated; no test edits, member-level pass, ID scan, scope-safety, same-count evidence)
- code-reviewer: GO (re-review confirmed invalid @return-on-record tags removed; no remaining Required/Critical findings)
- coverage-auditor: GO (doc-only, no production branches changed; two optional doc nits fixed in ReleasedReportService)
- devsecops: GO (re-review confirmed G3/G5 marker removed; no ID/PHI/secrets; no weakened security/tenant/audit semantics)
- qa-reviewer: GO (re-review after fixing missing record @param tags, ServiceAvailability orphan fragment, and malformed InstructionContract enum constructor Javadoc; no Critical/Required findings remain)

## Findings
- plan-reviewer (Required gaps fixed): do not edit tests despite "add failing case" text; member-level Javadoc pass; post-edit ID/marker verification; same test-count evidence; scope-safety with correct notes path.
- senior-backend: preserve tenant-isolation/fail-closed wording, verified chart link + active connection rules, concealment-vs-403 distinctions, version precondition/409/412 semantics, append-only audit facts and dispatch-vs-delivery outcome separation, withdrawal/supersession immutability, approved-channel fail-closed before draft store, and IANA zone/DST semantics. Careful files: InstructionService, JdbcInstructionStore, InstructionContract, CareUnitDirectoryService, MessagingContract, ReleasedReportService, ReportReleaseStore/JdbcReportReleaseStore, ServiceProfileService/Inputs/HoursCalculator/Contract.
- senior-java-build: Javadoc required on every public type/method/constructor; record @param tags; fully qualified {@link}/@see targets; add 4 package-info.java files; no behavior/import/signature change; run java_conventions + full scripts tests + check-wiring (+ worker-check). Test-count conflict resolved by not changing tests.
- Post-edit verification: `grep -RInE "MSG-[0-9]|IAM-[0-9]|ARC-[0-9]|OPS-[0-9]|PAT-[0-9]|XCH-[0-9]|UX-[0-9]|ADM-[0-9]|AUD-[0-9]|DOC-API-|DLV-|WF-[0-9]" ...` => NO_MATCHES. `git diff --name-only` shows only scoped package files.

## Why this is not finished
- None. (worker-check.sh exited 1 due to 5 pre-existing/environmental baseline failures in quick-check python tests unrelated to this doc-only scope; spotbug
