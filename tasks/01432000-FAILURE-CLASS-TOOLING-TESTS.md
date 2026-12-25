- [ ] FAILURE-CLASS-TOOLING-TESTS · Classify a failed tooling test as a code failure, not a credentials problem
  - priority: high
  - attempts: 0
  - requirements: OPS-06
  - scope: scripts/swarm.py, scripts/tests/test_swarm.py
  - details:
    Evidence: GitHub issue #2132. Delivery run 51851378102 failed on one assertion in `scripts/tests/test_process_env.py`, but the issue was labelled `needs-human` with class "credentials". `TEST_STEP` in `scripts/swarm.py` does not match the step "Tooling tests with the changed-line coverage gate", so "permission denied", printed by a passing test, won. The suggested cause quoted another passing test's output.
    1. Red test: `classify_failure` with that step name and a log holding "permission denied" must not return "credentials".
    2. Match the tooling-test step name. Prefer the final unittest `FAIL:`/`ERROR:` block over earlier lines when choosing the suspected cause.
    3. Keep a real authentication failure in a non-test step classified as credentials.
    Run `bash scripts/python-coverage.sh`.

