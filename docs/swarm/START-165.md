# START-165 · API: edge-case tests for `Xch03Controller`

PR #1998, tested branch tip 46eeb52f5493d46eff2b1c0813601eab108f4b27.

Task: START-165

Swarm worker 3. Checks: passed. Local checks: failed. Agent result: ok.

## Summary
- Story: START-165 (API: edge-case tests for `Xch03Controller`) — add controller edge-case tests for XCH-03 exchange-response flow.
- Scope respected: only `apps/api/src/test/java/com/aurevia/exchange/response/Xch03ControllerEdgeCasesTest.java` added. No production code, no existing tests, no contract, no migration changed.
- Requirements: XCH-01, ARC-02.

Tested revision: 293bb269ba81354b0ee4ba73131584f65a9c36c3

## Acceptance mapping
- Read `ExchangeResponseController.java` and related classes (`ExchangeResponseCommands.java`, `ExchangeResponseInputs.java`, `ExchangeResponseService.java`) plus existing tests (`ExchangeResponseControllerTest.java`, `ExchangeResponseServiceTest.java`).
- Existing controller tests did not exercise: empty/blank If-Match (they covered null/malformed/non-positive), null/empty/max-length/Unicode/RTL/emoji IDs passed through reads, or empty/null/max-length/Unicode/RTL/emoji body fields passed through commands.
- Added `Xch03ControllerEdgeCasesTest` (Mockito, same style) asserting only behavior the controller has today.

## Requested case mapping (real behavior only)

| Requested case | Controller reality | Evidence / disposition |
|---|---|---|
| Empty / null / maximum-length input | Controller validates no IDs/bodies; it delegates them to service. If-Match blank/empty is parsed as missing (428) before service. | Tested: `delegatesReadEndpointsWithBoundaryAndUnicodeIds` (null, "", 500-char, Unicode/RTL/emoji IDs delegated to get/history/retrieve). `delegatesCommandsWithEmptyNullMaxLengthAndUnicodeTextFields` (null/empty/max-length text fields delegated to all 8 commands). `rejectsBlankIfMatchAsMissingBeforeTheService` ("" and "   " => 428, service not called). |
| Arabic text, RTL marks, emoji in text fields | Controller passes body/path strings through unchanged. | Tested: Arabic+RTL mark+emoji in IDs and in accept/clarify/proposeChange/changeResponse/revoke fields; exact request object verified by Mockito `verify`. |
| Caller with the wrong role | No role/tenant logic in controller. Authorization is service concern (`ExchangeResponseService.authorize`). | N/A at controller (no role input/branch). Cited existing service proof: `ExchangeResponseServiceTest.deniesEveryCommandWithoutMembershipOrWithTheWrongRole`. |
| Identifier from another tenant (must look like not found) | No tenant logic in controller; tenant scoping/concealment is service/repository concern. | N/A at controller (no tenant input/branch). Cited existing service proof: `ExchangeResponseServiceTest.missingOrderIsConcealedForCommandsAndReads` and `retrieveConcealsAMissingOrderAndGetDeniesWithoutMembership`. |
| Stale version | Controller parses If-Match and passes version; it does not compare versions or detect staleness (412 is service concern). | N/A for stale-version detection at controller. Pass-through documented by `passesParsedPositiveVersionThroughWithoutStalenessCheck` (version 999999 delegated). Cited existing service proof: `ExchangeResponseServiceTest.acceptanceStaleVersionAndZeroRowUpdateAreRejected`. |
| Same idempotency key sent twice and at the same time | No idempotency-key input exists in XCH-03 controller method signatures, `ExchangeResponseCommands` records, `ExchangeResponseInputs`, or `ExchangeResponseService` commands. | N/A — exact missing input: no idempotency key/header/field parameter anywhere in the XCH-03 exchange-response controller/service/command surface. No concurrent/replay test fabricated. |
| Dates at midnight, daylight-saving changes and different facility time zones | No date/time/time-zone field exists in any XCH-03 command/read input (`ExchangeResponseCommands`/`ExchangeResponseInputs` contain no temporal field). | N/A — exact missing input: no date/time/timezone field in XCH-03 controller/service/command inputs. No time-based test fabricated. |

## Test evidence
Commands run (from repo root):

```sh
git rev-parse HEAD
# 293bb269ba81354b0ee4ba73131584f65a9c36c3

mvn -f apps/api/pom.xml -Dtest='ExchangeResponseControllerTest,Xch03ControllerEdgeCasesTest,ExchangeResponseServiceTest' test
# [INFO] Tests run: 34, Failures: 0, Errors: 0, Skipped: 0
# [INFO] BUILD SUCCESS
# [INFO] Total time:  34.451 s

mvn -q -B -f apps/api/pom.xml -Pno-security -Dspotbugs.skip=false -DskipTests compile spotbugs:check
# EXIT:0

python3 -I scripts/check-names.py
# EXIT:0

python3 -I scripts/check-wiring.py
# EXIT:0

python3 -I -m unittest discover -s scripts/tests > /tmp/aurevia-orca.scripts.out 2>&1; echo EXIT:$?; tail -5 /tmp/aurevia-orca.scripts.out
# EXIT:1
# Ran 2652 tests in 212.903s
# FAILED (failures=5, skipped=1)
# Failures (all unrelated to this change; no scripts/opencode/pack files touched):
# - test_check_pack.PackTests.test_committed_opencode_json_is_generated (worktree opencode.json is CI profile in this worker; `python3 -I scripts/gen-opencode.py --check` => EXIT:0)
# - test_check_pack.PackTests.test_simulated_user_skills_need_no_process_sections (same pack test class / worker env)
# - test_check_pack.PackTests.test_system_namespace_skill_is_not_a_project_skill (same pack test class / worker env)
# - test_notes_files.NotesFileTests.test_daily_archives_keep_the_documented_dated_shape (worker env)
# - test_process_env.ProductionBoundaryTest.test_run_gate_reaps_a_started_background_descendant (worker env / background descendant cleanup)
```

## Coverage
Test-only change; no production code branches added. New test class `Xch03ControllerEdgeCasesTest` (4 tests) covers:
- `delegatesReadEndpointsWithBoundaryAndUnicodeIds`: controller read delegation branch for `get`/`history`/`retrieve` with null, empty, 500-char max-length, and Arabic+RTL-mark+emoji ID inputs (verifies exact pass-through arguments).
- `delegatesCommandsWithEmptyNullMaxLengthAndUnicodeTextFields`: all 8 command delegation paths (`accept`, `reject`, `clarify`, `proposeChange`, `changeResponse`, `requestCancellation`, `cancellationResponse`, `revoke`) with null/empty/max-length/Arabic+RTL+emoji body fields; asserts returned id and verifies exact request object + parsed version passed to service.
- `rejectsBlankIfMatchAsMissingBeforeTheService`: If-Match blank/empty precondition branch (`""` and `"   "`) => 428 before service; verifies service not called for both commands.
- `passesParsedPositiveVersionThroughWithoutStalenessCheck`: parsed positive version pass-through (999999) for command delegation; documents staleness detection is service-side (N/A at controller).

No threshold lowered, no exclusion added, no test skipped.

## Review verdicts
- plan-reviewer: GO
- code-reviewer: GO
- coverage-auditor: GO
- devsecops: GO
- aurevia-qa-reviewer: GO

## Findings
- `ExchangeResponseController` is a thin HTTP adapter: it parses `If-Match` only and delegates IDs/bodies unchanged. Role/tenant/staleness/UUID/text validation/concealment are enforced in `ExchangeResponseService`/`ExchangeResponseInputs`/repository, not the controller.
- No idempotency-key or date/time/timezone input exists in XCH-03 exchange-response command/read contracts; corresponding requested cases are not applicable to this controller surface.
- The mandated scope filename/class `Xch03ControllerEdgeCasesTest` contains `Xch03`; this is required by START-165 scope and passes `scripts/check-names.py` and `scripts/check-wiring.py` (both EXIT:0). No rename performed outside scope.

## Lessons for workers
- For templated edge-case stories on thin controllers, map each requested case to a real input/branch or mark N/A with the exact missing input and cite the service-layer test that owns the behavior; do not fabricate controller behavior.
