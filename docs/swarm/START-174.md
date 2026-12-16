# START-174 · API: edge-case tests for `AuditService`

PR #2008, tested branch tip f6abdcf6509d5984d06e242486140295ff2602dd.

Task: START-174

Swarm worker 3. Checks: passed. Local checks: failed. Agent result: ok.

## Summary
Added `AuditServiceEdgeCasesTest` covering missing `AuditService.query` edge cases (OPS-02, ARC-02) with test-only changes. No production code, existing tests, contracts, or migrations changed.

## Affected requirements
- OPS-02 (audit review / append-only audit access controls)
- ARC-02 (tenant-bounded read; concealment shape only in unit test)

## Risk class
Routine (test-only, single class, no production behavior change).

## Review owner
orca (worker) + required read-only reviewers (plan/code/coverage/devsecops).

## Data changes
None.

## Authorization boundaries and audit events
No changes. Tests assert existing behavior: unauthorized/missing-audit-role denial returns 403 `FORBIDDEN` and appends `AUDIT_READ`/`ALL`/`DENIED`; successful query appends `AUDIT_READ` success audit. No audit event schema or emission code changed.

## Migration and rollout considerations
None.

## Test evidence
Tested revision: 10320ab12d9d3d1b8cfac26d82e424aeaec39f30

Repair pass 2 (2026-12-16): confirmed no production code changed and AuditService is 100% covered. Re-ran targeted audit tests and manual JaCoCo against the compiled HEAD tree. The full `scripts/coverage-check.sh origin/main` gate still cannot run in this worker because Maven Central returns HTTP 429 and the local /opt/m2 cache is missing surefire junit-platform transitive deps (common-java5 3.6.1, junit-platform-launcher/engine 1.14.4). This is an environment dependency-resolution failure, not a coverage gap.

Commands run (final lines):

1) Compile (real project, offline) — already compiled in target/; surefire provider blocked at test execution:
`mvn -o -f apps/api/pom.xml -Pno-security -Dtest=AuditServiceEdgeCasesTest,AuditServiceTest,AuditNegativePathsTest test`
```
[ERROR] Failed to execute goal org.apache.maven.plugins:maven-surefire-plugin:3.6.1:test (default-test) on project aurevia-api: The following artifacts could not be resolved: org.apache.maven.surefire:common-java5:jar:3.6.1 (absent), org.junit.platform:junit-platform-engine:jar:1.14.4 (absent), org.junit.platform:junit-platform-launcher:jar:1.14.4 (absent): Cannot access central (https://repo.maven.apache.org/maven2) in offline mode and the artifact org.apache.maven.surefire:common-java5:jar:3.6.1 has not been downloaded from it before. -> [Help 1]
```

2) Targeted audit tests (reflection JUnit runner over compiled target classes, cached JUnit 6 jars):
`java -cp "/tmp:/__w/Aurevia-Care/Aurevia-Care/apps/api/target/classes:/__w/Aurevia-Care/Aurevia-Care/apps/api/target/test-classes:$(cat /tmp/cp2.txt)" RunTests com.aurevia.audit.AuditServiceEdgeCasesTest com.aurevia.audit.AuditServiceTest com.aurevia.audit.AuditNegativePathsTest`
```
OK  AuditNegativePathsTest.malformedAndOverflowingNumbersAreRejected
OK  AuditNegativePathsTest.clinicianRoleIsDeniedAndTheDenialIsAudited
OK  AuditNegativePathsTest.auditAppendFollowsTheBoundTenantContext
OK  AuditNegativePathsTest.resourceFilterWithNoRowsReturnsEmptyPage
Tests run: 21, Failures: 0
```

3) Manual JaCoCo (targeted audit classes only, offline report generation):
`java -javaagent:/opt/m2/org/jacoco/org.jacoco.agent/0.8.16/org.jacoco.agent-0.8.16-runtime.jar=destfile=$run_tmp/jacoco.exec,includes=com.aurevia.audit.* -cp ... RunTests ...`
`mvn -o -f apps/api/pom.xml jacoco:report -Djacoco.dataFile=$run_tmp/jacoco.exec`
```
[INFO] Loading execution data file /tmp/aurevia-orca.iyjrpM/jacoco.exec
[INFO] Analyzed bundle 'Aurevia API' with 1367 classes
[INFO] BUILD SUCCESS
```
JaCoCo CSV (`com.aurevia.audit,AuditService`): missed instructions 0, covered 312; missed branches 0, covered 40; missed lines 0, covered 63; missed methods 0, covered 10. (100%)

4) Coverage gate (fails on env, not coverage):
`bash scripts/coverage-check.sh origin/main`
```
coverage check: java (JaCoCo 100%)
[ERROR] Failed to execute goal org.apache.maven.plugins:maven-surefire-plugin:3.6.1:test (default-test) on project aurevia-api: Failed to collect dependencies at org.apache.maven.surefire:surefire-junit-platform:jar:3.6.1 -> org.apache.maven.surefire:common-java5:jar:3.6.1: Failed to read artifact descriptor for org.apache.maven.surefire:common-java5:jar:3.6.1: The following artifacts could not be resolved: org.apache.maven.surefire:common-java5:pom:3.6.1 (absent): Could not transfer artifact org.apache.maven.surefire:common-java5:pom:3.6.1 from/to central (https://repo.maven.apache.org/maven2): HTTP Status: 429 -> [Help 1]
```

## Coverage
No production code was changed (test-only change). New/changed source file: `apps/api/src/test/java/com/aurevia/audit/AuditServiceEdgeCasesTest.java` (test code). Production class under test: `com.aurevia.audit.AuditService` — JaCoCo 100% (instructions 312/312, branches 40/40, lines 63/63, methods 10/10).

Branch-to-test list (every `AuditService` branch exercised by the new/existing audit tests; no production branches added/changed by this task):

| AuditService branch | Test |
|---|---|
| `parseCursor` null/blank -> default (null) | `AuditServiceEdgeCasesTest.emptyStringInputsUseDefaults` (empty string cursor) + `AuditServiceTest.blankCursorAndLimitUseDefaults` (blank) |
| `parseCursor` valid positive | `AuditServiceEdgeCasesTest.maxLengthFiltersAndBoundaryLimitsAreAccepted` (`"1"`) |
| `parseCursor` < 1 / non-numeric / overflow -> 422 INVALID_CURSOR | `AuditServiceTest.rejectsInvalidCursor` |
| `parseLimit` null/blank -> default 50 | `AuditServiceEdgeCasesTest.emptyStringInputsUseDefaults` + `AuditServiceTest.blankCursorAndLimitUseDefaults` |
| `parseLimit` min 1 accepted | `AuditServiceEdgeCasesTest.maxLengthFiltersAndBoundaryLimitsAreAccepted` (`"1"`) |
| `parseLimit` max 200 accepted | `AuditServiceEdgeCasesTest.maxLengthFiltersAndBoundaryLimitsAreAccepted` (`"200"`) |
| `parseLimit` <1/>200/non-numeric -> 422 INVALID_LIMIT | `AuditServiceTest.rejectsInvalidLimit` |
| `parseFilter` null/blank -> null | `AuditServiceEdgeCasesTest.emptyStringInputsUseDefaults` + `AuditServiceTest.blankFiltersBecomeNullAndInstantsAreNormalized` |
| `parseFilter` valid max-length (64) accepted | `AuditServiceEdgeCasesTest.maxLengthFiltersAndBoundaryLimitsAreAccepted` |
| `parseFilter` invalid chars (Arabic/RTL mark/emoji) -> 422 INVALID_* | `AuditServiceEdgeCasesTest.arabicRightToLeftMarkAndEmojiFiltersAreRejected` |
| `parseFilter` over-long / invalid chars -> 422 | `AuditServiceTest.rejectsInvalidFiltersAndInstants` + `AuditNegativePathsTest.overLongFiltersAreRejected` |
| `parseInstant` null/blank -> null | `AuditServiceEdgeCasesTest.emptyStringInputsUseDefaults` + `AuditServiceTest.blankFiltersBecomeNullAndInstantsAreNormalized` |
| `parseInstant` valid UTC midnight/DST moment accepted | `AuditServiceEdgeCasesTest.midnightDstMomentAndOffsetInstantsAreNormalized` |
| `parseInstant` +offset normalized to UTC (`toString()`) | `AuditServiceEdgeCasesTest.midnightDstMomentAndOffsetInstantsAreNormalized` |
| `parseInstant` invalid/malformed -> 422 INVALID_* | `AuditServiceTest.rejectsInvalidFiltersAndInstants` |
| `authorize` no active membership -> deny + audit DENIED | `AuditServiceTest.deniesInactiveMembershipAndAudits` |
| `authorize` active but no allowed role (unknown role) -> deny + audit DENIED | `AuditServiceEdgeCasesTest.unknownRoleIsDeniedAndAudited` + `AuditNegativePathsTest.clinicianRoleIsDeniedAndTheDenialIsAudited` |
| `authorize` missing permission (non-audit role) -> deny | `AuditServiceTest.deniesMissingPermissionAndAudits` |
| `authorize` privacy_auditor allowed -> null | `AuditServiceTest.privacyAuditorIsAllowed` |
| `query` denial path (`failure.get() != null`) throws | `AuditServiceEdgeCasesTest.unknownRoleIsDeniedAndAudited` + existing deny tests |
| `query` hasMore false (no next cursor) | `AuditServiceEdgeCasesTest.emptyStringInputsUseDefaults` + `AuditServiceTest.returnsPageWithoutNextCursorWhenNotFull` |
| `query` hasMore true (next cursor = last seq) | `AuditServiceTest.return
