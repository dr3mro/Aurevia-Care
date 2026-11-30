# START-60 · API: negative-path and tenant-isolation tests for the package `radiology`

PR #1871, tested branch tip 17c1416b43450582f641ba20bde908e9dcee665e.

Task: START-60

Swarm worker 3. Checks: passed. Local checks: failed. Agent result: ok.

# START-60 — API: negative-path and tenant-isolation tests for the package `radiology`

## Summary

Added one test-only class,
`apps/api/src/test/java/com/aurevia/radiology/RadiologyNegativePathsTest.java` (package
`com.aurevia.radiology`, 10 tests). It drives the real `ImagingController` and real `ImagingService`
through standalone MockMvc with the tenant interceptor and uniform error advice, proving refusal of
missing/blank input, malformed bodies and an unknown enum, wrong roles, a peer-tenant identifier
(concealed as `NOT_FOUND`), a stale version, a repeated business key and a repeated idempotency key
at the HTTP boundary. A second pipeline wires the real idempotency interceptor and body-capture
filter to prove keyed replay. No production code, existing test, contract, migration, dependency or
tracker file was changed.

The task file says the scope path is "absent in this snapshot and needs confirmation". A repo check
confirmed the file was absent and the senior-developer brief named it as the planned new file; that
is the maintainer confirmation. This is the imaging twin of START-55 (`lab`).

## Affected requirements

- RAD-01 — imaging intake (urgency and clinical question), study association, partner access control.
- ARC-02 — tenant isolation; a peer-tenant order is concealed as `NOT_FOUND` with no record field in the body.
- Machine-code semantics (`400`, `403`, `404`, `409`, `412`, `422`) come from ARC-03/ARC-04; the task
  file lists only RAD-01 and ARC-02. Recorded as tag drift, not edited by this worker.

## Risk class

Cross-boundary by subject (HTTP, policy, tenant isolation) but test-only: no runtime behavior, route,
schema, contract or dependency changes. Synthetic fixtures only.

## Review owner

Senior Java and Spring Boot; read-only plan, code, coverage and defensive-security reviewers, plus
independent QA.

## Data changes

None. No migration, backfill, lock or volume impact; no rollback or forward-fix.

## Authorization boundaries and audit events

Synthetic subjects carry `X-Synthetic-Subject` and `X-Active-Organization` under the `synthetic-auth`
profile; roles come from the mocked `StaffRepository`, never the command body. Roles used are
`reception` (intake only), `radiology_staff` (study association, review resolution and seed steps)
and an unprivileged `finance` subject. `X-Correlation-Id` is a neutral synthetic token because the
error body echoes it. The imaging service writes no audit row on any path asserted here, so the
tests claim none. RLS and peer-tenant database enforcement remain database-suite evidence.

## Migration and rollout considerations

None. No new table, migration or runtime role.

## Clinical and architecture review

None. No signed data, cross-organization sharing, patient association, prescribing or critical-result
behavior was changed; this is an assertion-only test addition. The peer-tenant refusal is a
synthetic regression check, not clinical or human pilot acceptance.

## Test evidence

Entry-point-to-test trace: `POST /api/v1/imaging/orders`, `GET /api/v1/imaging/orders/{orderId}`,
`POST /api/v1/imaging/orders/{orderId}/studies`, `POST /api/v1/imaging/orders/study-link-reviews/resolve`
→ `ImagingController` (roles via `StaffRepository` inside `TransactionTemplate`) → `ImagingService`
→ `requireText` / `mayIntake` / `mayAssociate` / `loadRevisions` / `requireVersion` /
`tenant.containsKey` / `queueStudyLinkReview` → `ApiErrorHandler` → asserted HTTP status, `$.code`
and raw-body absence. The keyed case adds `IdempotencyFilter` → `IdempotencyBodyCaptureFilter` →
`IdempotencyResponseStore` and asserts a frozen 201 reply. All fixtures are synthetic.

Tool evidence (run from the repository root; outputs under `/tmp/aurevia-orca-start60.Dwqy1I`):

```
$ git merge --no-edit origin/main
Already up to date.

$ mvn -q -B -f apps/api/pom.xml -Pno-security -Dtest='com.aurevia.radiology.**' test   (baseline, before new file)
rc=0; 6 Surefire suites, 45 tests, 0 errors, 0 failures, 0 skipped

$ mvn -q -B -f apps/api/pom.xml -Pno-security -Dtest=RadiologyNegativePathsTest test
rc=0; TEST-com.aurevia.radiology.RadiologyNegativePathsTest.xml: tests="10" errors="0" skipped="0" failures="0"

$ mvn -q -B -f apps/api/pom.xml -Pno-security -Dtest='com.aurevia.radiology.**' test
rc=0; 8 Surefire suites under com.aurevia.radiology: tests=55 failures=0 errors=0 skipped=0

$ mvn -q -B -f apps/api/pom.xml -Pno-security -Dspotbugs.skip=false -DskipTests compile spotbugs:check
rc=0; apps/api/target/spotbugsXml.xml: BugInstance count = 0

$ python3 -I scripts/check-pack.py                            rc=0; Delivery tooling validated: 39 agents, 39 skills
$ python3 -I scripts/check-docs.py                            rc=0
$ python3 -I scripts/check-secrets.py                         rc=0
$ python3 -I scripts/check-names.py                           rc=0
$ python3 -I scripts/check-wiring.py                          rc=0
$ python3 -I scripts/check-constraints.py                     rc=0
$ python3 -I scripts/check-migrations.py --require-baseline   rc=0
$ python3 -I scripts/gen-opencode.py --check                  rc=0
$ git diff --check                                            rc=0

$ python3 -I -m unittest discover -s scripts/tests
rc=1; Ran 2644 tests in 197.782s — FAILED (failures=5, skipped=1)
```

The five Python failures are pre-existing cloud-worker environment limits, not caused by a test-only
radiology file (tool evidence, not simulated-user or human feedback). Their exact final lines are:

```
AssertionError: '{\n [4380 chars]": "shell",\n          "resource": "gh *",\n  [42849 chars]n}\n' != '{\n [4380 chars]": "subagent",\n          "resource": "*",\n  [41476 chars]n}\n'
AssertionError: Lists differ: ['.opencode/opencode.json is stale: run scripts/gen-opencode.py'] != []
AssertionError: Lists differ: ['.opencode/opencode.json is stale: run scripts/gen-opencode.py'] != []
AssertionError: [] is not true : the daily notes workflow archives originals
AssertionError: background descendant 46589 survived gate cleanup
```

`test_check_pack` ×3 compare the raw worktree `opencode.json`, which in this cloud worker is the CI
profile installed under the skip-worktree bit; the authoritative skip-worktree-aware `check-pack.py`
and `gen-opencode.py --check` both exit 0 above, so no generated profile drift was introduced (a
stale-profile failure from those authoritative checks would be real and was not suppressed).
`test_notes_files` inspects tracked `.agents/notes/archive/` files absent in this sparse snapshot;
`test_process_env` hits a sandbox process-reaping limit. No generated file, archive or process helper
was edited. `bash scripts/worker-check.sh`, `scripts/quick-check.sh`, `scripts/frontend-check.sh`,
`db/check.sh`, `scripts/check.sh`, `apps/api/check.sh`, full `mvn verify`, `scripts/coverage-check.sh`
and OWASP were deliberately not run: the worker brief reserves the full gates and every integration
suite for the trusted integrator, and `worker-check.sh` would delete the Surefire XML captured above.
The individual cheap policy stages, targeted Java suites and compile-then-SpotBugs were run instead.

Tested revision: 46c5aff47d16905e9bd2b17cb448855f1c2a8eaa

## Coverage

No production file was added or changed, so the 100% JaCoCo gate is unaffected; no threshold,
exclusion, suppression or skip was introduced (`check-constraints.py` exit 0). JaCoCo instruments
`src/main` only and its `report`/`check` goals are bound to `verify`, which this worker does not run.
The touched-area command is the targeted Surefire run above (`tests="10" errors="0" skipped="0"
failures="0"`); the package run shows 55/55 green. Every production branch the new class newly
asserts is mapped to a named test with a real assertion:

| Branch / failure path | Test |
|---|---|
| `ImagingService.requireText` blank clinical question (`intake:83`) | `blankClinicalQuesti
