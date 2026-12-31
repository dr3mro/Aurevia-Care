- [-] RESULTS-WORKLIST-API · API: tenant lists for the results inbox and the critical-result queue
  - agent: swarm-2
  - attempts: 4
  - priority: high
  - requirements: XCH-04, XCH-05
  - scope: apps/api/src/main/java/com/aurevia/exchange/result, apps/api/src/main/java/com/aurevia/exchange/critical, apps/api/src/test/java/com/aurevia/exchange/worklist, contracts
  - details:
    Evidence: results and critical results can be read only by ID. `ResultsPage.tsx` records that no inbox endpoint exists and shows synthetic rows instead.
    1. Add `GET /api/v1/xch04/results` and `GET /api/v1/critical-results` with cursor pages and filters for owner, queue, state and overdue. Return due time, escalation state and version.
    2. The caller sees only results owned by them or by a queue they cover. Audit the reads.
    3. Tests on PostgreSQL: another tenant, an uncovered queue, an overdue item, stable paging while rows are added.
    Regenerate the staff client (`npm run gen:api`) in the same change as the contract. Run `bash scripts/worker-check.sh` and `python3 -I scripts/check-wiring.py`.

