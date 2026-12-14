# START-58 · API: negative-path and tenant-isolation tests for the package `patient`

PR #1868, tested branch tip 4c97ce8dea3e081cfa7d53199b01e2192521c4ac.

Task: START-58

Swarm worker 4. Checks: passed. Local checks: failed. Agent result: ok.

# START-58 — API negative-path and tenant-isolation tests for `patient`

## Skills loaded (task clause that matched)

- `aurevia-delivery` — every story; swarm-worker test-first delivery loop.
- `aurevia-senior-backend` — Java/Spring patient services and repositories under `apps/api/src/main/java/com/aurevia/patient`.
- `aurevia-senior-java-build` — targeted Maven test and compile-then-SpotBugs gate.
- `aurevia-context-optimizer` — bounded repository discovery for the patient package.
- `aurevia-test-engineer` — design the negative-path tests before production code (test-only story).
- `aurevia-plan-reviewer` — mandatory pre-code plan review for every swarm story.
- `aurevia-code-reviewer` — mandatory post-code review.
- `aurevia-coverage-auditor` — mandatory post-code coverage review.
- `aurevia-devsecops` — mandatory post-code defensive security review.

## Requirements and acceptance mapping

- **PAT-01** (appointment/list flows) — no production behaviour changed; the patient slice's input validation and tenant-scoped reads are exercised at the service boundary only.
- **ARC-02** (isolation) — assert the service mapping for an identifier absent in the active tenant: generic 404 with no foreign record content, wrong roles receive 403, and every denial writes a DENIED/NOT_FOUND audit event. Real RLS/FORCE RLS isolation evidence is the existing two-tenant PostgreSQL suite cited in the plan; a mocked repository does not prove isolation and is not claimed to.

Scope: only `apps/api/src/test/java/com/aurevia/patient/PatientNegativePathsTest.java` (new file). No production code, existing test, OpenAPI contract or migration is changed. Synthetic identifiers only.

## Plan (before code) — revised after plan-reviewer NO-GO

**Step 0 — failure paths already covered (task step 1).** `PatientServiceTest` already covers: invalid registration input (name/mrn/issuer/dob), inactive membership, missing permission, MRN conflict and concurrent duplicate-key conflict, invalid get id, concealment of a missing patient, wrong role on search. Clause tests add: HTTP 422 malformed registration/pair/reason, HTTP 403 for wrong roles, real-PostgreSQL two-tenant concealment (`RecordPatientrecordIssuerScopedMrnOrganizationTest.peerOrganizationReusesTheIssuerScopedMrnAndCannotReadTheFirstRecord`, `ShowIdentitiesConflictingDemographicsDependenciesDryRunTest`, `PatientIdentityProofingUsesSiteVerifiedEnrollmentTest.anInvitationIssuedInAnotherTenantCannotBeClaimed`), and HTTP 412 for both stale paths (`MoveChartVisibilityThroughVersionedAssociationSurvivingTest`, `UseAuditedSupportWorkflowCorrectErroneousConsolidationTest`). Genuinely uncovered at this unit boundary: upper-bound lengths on identity fields and TTL, malformed chart id, `open` re-open idempotence, enroll subject conflict, and a service-level no-leak assertion for an identifier absent in the active tenant.

**Step 1 — shape.** One JUnit 5 class, package `com.aurevia.patient`, mirroring `PatientServiceTest`: mocked `PatientRepository`, `IdentityProofingRepository`, `DuplicateRepository`; one mocked `TransactionTemplate` executing the callback; `TenantContext.set`/`clear` per test; synthetic IDs only.

**Step 2 — named tests (service method + status/code + audit assertion).** `registerRejectsMissingMalformedAndOversizedInput` (422 INVALID_NAME/MRN/ISSUER/DOB, no repository contact); `getRejectsMalformedId` (422 INVALID_ID using a space/65 chars, because the id rule is the broad MRN pattern); `searchRejectsMissingAndOversizedName` (422 INVALID_NAME); `enrollRejectsMissingAndOversizedFields` (422 INVALID_SUBJECT/NAME); `issueInvitationRejectsMalformedChartAndOutOfRangeTtl` (422 INVALID_CHART_ID/INVALID_PURPOSE/INVALID_TTL, valid purpose before TTL); `reviewRejectsMalformedPair` (422 INVALID_SURVIVOR/INVALID_PAIR); `consolidateRejectsTooLongReason` (422 INVALID_REASON, valid UUID id first); `registerWrongRoleIsForbidden` / `getWrongRoleIsForbidden` / `enrollWrongRoleIsForbidden` / `worklistWrongRoleIsForbidden` (403 FORBIDDEN + DENIED audit + no write); `getAbsentIdentifierMapsToGenericNotFound` (404 NOT_FOUND, fixed message with no MRN/issuer, NOT_FOUND audit, no duplicate lookup) — explicitly a service-mapping characterization, with the real-PostgreSQL two-tenant tests cited above as the ARC-02 isolation evidence; `consolidateStaleVersionIsRejected` / `correctStaleVersionIsRejected` (412 STALE_VERSION + STALE audit + no append, correct mocked with tenant_admin); `registerRepeatedIssuerMrnConflictsWithoutSecondInsert` and `enrollRepeatedSubjectConflictsWithoutSecondInsert` (409 + one insert + SUCCESS/CONFLICT audits); `openRepeatedPairReturnsExistingReview` (same review id, `insertReview` never called). Each retained case that overlaps an existing test adds a distinct assertion: exact error code, upper bound, no-repository-contact, no-write, or two-call retry sequence.

**Step 3 — characterization limits.** No patient controller parses `Idempotency-Key`; the repeated-key cases use domain natural keys and HTTP replay stays with `com.aurevia.web.IdempotencyFilter`. No RLS claim is made from a mocked repository. The concurrent-enroll duplicate-key defect found by senior-backend is reported, not tested.

**Step 4 — gates.** Targeted `mvn -B -f apps/api/pom.xml -Pno-security -Dtest=PatientNegativePathsTest test`; compile-then-SpotBugs `mvn -B -f apps/api/pom.xml -DskipTests -Djacoco.skip=true -Dspotbugs.skip=false compile spotbugs:check`; `python3 -I -m unittest discover -s scripts/tests`; `python3 -I scripts/check-names.py`, `check-constraints.py`, `check-wiring.py`, `check-secrets.py`, `check-docs.py`. `bash scripts/worker-check.sh` is deliberately NOT run: it executes `mvn -Pno-security -Dgroups=integration test` (every integration suite) and the full frontend gate, which the task brief forbids for a worker; senior-java-build confirmed the targeted substitutes. Full `mvn verify`, `apps/api/check.sh` and `scripts/coverage-check.sh` are integrator-only. Notes carry exactly one canonical `Tested revision: <40-hex>` line from `git rev-parse HEAD`. Test-only change: no production line or branch is added, so there are no new coverage obligations; the touched-area coverage evidence is the existing full JaCoCo gate plus the targeted test run.

## Findings

- **senior-java-build (tool/reviewer evidence, GO):** use `mvn -B -f apps/api/pom.xml -Pno-security -Dtest=PatientNegativePathsTest test` (no `-q` so Surefire counts show); compile-then-SpotBugs with `mvn -B -f apps/api/pom.xml -DskipTests -Djacoco.skip=true -Dspotbugs.skip=false compile spotbugs:check` and count `<BugInstance>` in `apps/api/target/spotbugsXml.xml`. `scripts/worker-check.sh` and `scripts/coverage-check.sh` are unsafe here: the first runs all integration suites, the second runs full `mvn verify`. `-Pfast` sets `excludedGroups=integration`, so `-Dgroups=integration` with it runs zero tests. Baseline `python3 -I scripts/check-names.py` exits 0.

- **context-optimizer (tool/reviewer evidence):** confirmed the scoped file is absent; `PatientServiceTest` already covers invalid registration input, inactive membership, missing permission, MRN conflict, invalid get id, concealment of a missing patient and invalid search name. The remaining gaps are at the identity/consolidation services and at a same-key repeated request. Neighbouring analogues (`chart/ChartNegativePathsTest:516-546`, `clinical/ClinicalNegativePathsTest:252-279`, `therapy/TherapyNegativePathsTest:144-163`) characterize repeated keys as duplicate natural keys or as two effects when no dedup exists; they explicitly do not assert HTTP replay. Spec mapping note: PAT-01 is appointments/push; the patient controllers carry IAM-04/IAM-05 and ARC-02 is the isolation clause actually exercised by the new tests.

- **test-engineer (reviewer evidence):** `PatientService` has no versioned write; the only patient-family 412 is `Conso
