- [ ] DELIVERED-SCOPE-CHECK · Fail the build when a done task's delivered paths no longer exist
  - priority: high
  - attempts: 0
  - requirements: OPS-06
  - scope: scripts/check-delivered-scope.py, scripts/delivered-scope-baseline.json, scripts/tests/test_delivered_scope.py, scripts/check.sh
  - details:
    Evidence: on 2026-12-25 a scan of done tasks found missing scope paths for READY-26, READY-30, BUILD-45, BUILD-46, BUILD-47, BUILD-49, BUILD-50, BUILD-57, BUILD-58, BUILD-72 to BUILD-75 and SMSG-17. The last five merged only a blocker note, yet were marked done.
    1. Read tasks through `scripts/taskstore.py`. For each done task, report a `scope` path under `apps/`, `db/`, `contracts/` or `infra/` that does not exist. Ignore globs.
    2. Record reviewed historical exceptions (renames, superseded screens) in the baseline with a reason. A new missing path fails; a stale baseline entry prints a note.
    3. Add the check to `scripts/check.sh`.
    Run `bash scripts/python-coverage.sh`.

