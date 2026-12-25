- [x] OPS-AGENT-WIRING-REFRESH · Require agent wiring checks and removal-only baseline refresh after Java or migration changes.
  - evidence: PR #2090 merged to main (auto-reconciled)
  - pr: #2090
  - agent: swarm-2
  - attempts: 1
  - requirements: OPS-06
  - scope: AGENTS.md, MEMORY.md
  - details:
    Agent brief. Use the acceptance criteria below to select the smallest change that meets the task outcome.
    Start from the declared scope and establish the real entry point before planning edits.
    Identify the nearest integration or feature test and reproduce the acceptance gap before writing production code.

    Use the shared agent instructions. Interactive maintainers refresh the baseline after checking for new violations. Swarm workers report stale entries for trusted integration.
  - pending: Repository publication and hosted evidence. The sandbox denied writes to .git/FETCH_HEAD.
