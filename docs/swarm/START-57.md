# START-57 · API: negative-path and tenant-isolation tests for the package `observability`

PR #1839, tested branch tip e3c45399d95416853cf702cf238e42f6ac7f814e.

Task: START-57

Swarm worker 4. Checks: passed. Local checks: failed. Agent result: ok.

# START-57 — API: negative-path and tenant-isolation tests for the package `observability`

## Summary

One new test-only class, `apps/api/src/test/java/com/aurevia/observability/ObservabilityNegativePathsTest.java`
(package `com.aurevia.observability`), drives the real `CorrelationIdFilter.doFilter`
servlet-boundary entry point with synthetic `MockHttpServletRequest`/`MockHttpServletResponse`
and a stub `FilterChain`, and asserts the emitted five-field request-log line. Six asserting
tests cover blank, oversized and malformed correlation headers, an `IOException` after a 500,
a tenant-shaped raw path with no matched handler pattern, and reuse of one caller-supplied id
across two requests. No production code, existing test, contract, migration, dependency or
gate was changed.

The task file says the scope path is "absent in this snapshot and needs confirmation". The
senior-developer brief names the exact path and package as the planned new file; that is the
maintainer confirmation. This is an evidence-only wave: it does not close a JaCoCo gap.

Tested revision: df36034cfd3a41241f77d7db39d355f16cfa01c6

The checks below were re-run at that commit, which contains the new test file, so the exact
green numbers are reproducible from the bound revision. (The first run happened at base
`326d57d8` before the commit; the binding was moved to the tested head.)

## Affected requirements

OPS-05, ARC-02 (with ARC-03/ARC-04 read for code semantics only).

## Risk class

Test-only: no runtime behavior, route, schema or contract change. Synthetic fixtures throughout.

## Review owner

Senior Java and Spring Boot; read-only plan, code, coverage, security and QA reviewers.

## Data changes

None. No migration, backfill, lock or volume impact; no rollback or forward-fix.

## Authorization boundaries and audit events

None in this package: `com.aurevia.observability` has no controller, service, tenant context,
role, version or idempotency ledger. Claims are deliberately limited to the correlation-id
servlet boundary and the fixed five-field request-log line.

## Migration and rollout considerations

None. No contract, OpenAPI tag, controller route, regenerated client or Flyway change.

## Skills loaded

- aurevia-delivery — every story; delivery loop and swarm hand-off.
- aurevia-senior-backend — Java/Spring servlet-boundary tests (`CorrelationIdFilter`).
- aurevia-senior-java-build — compile-before-SpotBugs and 100% JaCoCo rules.
- aurevia-context-optimizer — bounded discovery of entry point and existing tests.
- aurevia-test-engineer — red-first asserting matrix for negative paths.
- aurevia-plan-reviewer — mandatory pre-code plan verdict.
- aurevia-code-reviewer — post-code review of the finished change.
- aurevia-coverage-auditor — post-code branch-to-test audit.
- aurevia-devsecops — ARC-02/OPS-05 claim boundaries and PHI-free fixtures.

## Test evidence

Red acceptance gap, before the new file existed (tool evidence):

```
$ mvn -q -B -f apps/api/pom.xml -Pno-security -Dtest=ObservabilityNegativePathsTest test
EXIT=1
[ERROR] Failed to execute goal org.apache.maven.plugins:maven-surefire-plugin:3.6.1:test
(default-test) on project aurevia-api: No tests matching pattern
"ObservabilityNegativePathsTest" were executed!
```

Entry-point-to-test trace: `CorrelationIdFilter.doFilter` (real public `Filter` method of
`OncePerRequestFilter`) -> `resolveCorrelationId` / `isUuid` / `resolveRoute` -> `finally`
-> `RequestLogFormatter.toJson` -> console -> `OutputCaptureExtension` + `RequestLogCapture`
-> asserted JSON fields. No MockMvc or Spring context is needed or used; this is the same
servlet-boundary pattern as `CorrelationIdFilterTest`. It does not exercise a controller,
service, tenant context, role, version or idempotency ledger.

Green tool evidence (all from the repository root at the bound head `df36034c`; captured
output under `/tmp/aurevia-start57.*` and `/tmp/aurevia-start57-head.*` by design, not
committed). The decisive final lines are inlined here; a reviewer with shell access can
reproduce them from the bound commit:

```
$ mvn -q -B -f apps/api/pom.xml -Pno-security -Dtest=ObservabilityNegativePathsTest test
EXIT=0; Surefire TEST-com.aurevia.observability.ObservabilityNegativePathsTest.xml:
tests="6" errors="0" skipped="0" failures="0" flakes="0"

$ mvn -q -B -f apps/api/pom.xml -Pno-security,fast -Dtest='com.aurevia.observability.**' test
EXIT=0; 3 suites: CorrelationIdFilterTest 8 tests, ObservabilityNegativePathsTest 6 tests,
RequestLogFormatterTest 2 tests; 16 tests total, 0 errors, 0 failures, 0 skipped

$ mvn -q -B -f apps/api/pom.xml -Pno-security -Dspotbugs.skip=false -DskipTests compile spotbugs:check
EXIT=0; apps/api/target/spotbugsXml.xml contains 0 <BugInstance> elements

$ python3 -I scripts/check-names.py
EXIT=0 (empty stdout)
$ python3 -I scripts/check-secrets.py
EXIT=0 (empty stdout)
$ python3 -I scripts/check-constraints.py
EXIT=0 (empty stdout)
$ python3 -I scripts/check-wiring.py
EXIT=0 (empty stdout)

$ python3 -I scripts/check-pack.py
EXIT=0; Delivery tooling validated: 39 agents, 39 skills
$ python3 -I scripts/gen-opencode.py --check
EXIT=0; `git ls-files -v` marks .opencode/opencode.json `S` (skip-worktree CI profile)

$ python3 -I -m unittest discover -s scripts/tests
EXIT=1; Ran 2527 tests in 98.043s — FAILED (failures=5, skipped=1)
```

Those five failures are pre-existing and independent of a test-only Java change. All five
are recorded in `docs/pr/notes/START-55.md`; `.agents/reports/2026-11-26.md` records four of
the same class (it does not list the daily-archive case):
three `test_check_pack.PackTests` cases that read the skip-worktree worktree
`opencode.json` directly, `test_notes_files.NotesFileTests.test_daily_archives_keep_the_documented_dated_shape`
(sparse snapshot has archive zips but no tracked archive files), and
`test_process_env.ProductionBoundaryTest.test_run_gate_reaps_a_started_background_descendant`
(sandbox process reaping). The authoritative skip-worktree-aware `check-pack.py` and
`gen-opencode.py --check` both pass; no generated file was edited. No test was skipped,
suppressed or weakened by this change.

Per P2 AGENTS.md and the brief, a worker does not run `bash scripts/worker-check.sh`,
`scripts/check.sh`, `mvn verify` or `scripts/coverage-check.sh`: `worker-check.sh` delegates
to the full unit/frontend/integration gate and `check.sh` delegates to full `mvn verify`.
The trap is those full gates, not `worker-check.sh` itself. Targeted suites, compile-then-
SpotBugs and the cheap policy stages were run individually instead; the integrator runs the
full gate and JaCoCo on the merge result.

## Coverage

No production file was added or changed, so there is no new production line, branch, method
or class and the 100% JaCoCo gate is unaffected. No threshold, exclusion, `@SuppressFBWarnings`,
skip or disabled test was introduced. Senior-backend read every production branch in
`CorrelationIdFilter.doFilterInternal`, `resolveCorrelationId`, `isUuid`, `resolveRoute` and
`RequestLogFormatter.toJson` and confirmed they are all already asserted by
`CorrelationIdFilterTest` / `RequestLogFormatterTest`. This class is defensive regression
hardening, not a coverage fix; the targeted Surefire runs above are the coverage command for
the touched area (6/6 new tests, 16/16 package tests). The integrator's full `mvn verify`
remains the authoritative JaCoCo evidence.

| Production branch / failure path | Test that asserts the outcome |
|---|---|
| `resolveCorrelationId`: non-null header, `isUuid` false (blank value) | `generatesAndEchoesSingleIdWhenHeaderIsBlank` |
| `resolveCorrelationId`: non-null header, `isUuid` false (4096-char value, `UUID.fromString` "too large") | `neverEchoesLongPhiBearingHeader` |
| `resolveCorrelationId`: non-null header, `isUuid` false (near-valid UUID with trailing garbage) | `rejectsUuidWithTrailingGarbage` |
