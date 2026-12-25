- [-] OPS-API-WIRING · Require agents to implement and verify production wiring as part of API work.
  - agent: swarm-2
  - attempts: 1
  - requirements: OPS-06, WEB-05
  - scope: AGENTS.md, MEMORY.md
  - details:
    Agent brief. Use the acceptance criteria below to select the smallest change that meets the task outcome.
    Start from the declared scope and establish the real entry point before planning edits.
    Identify the nearest integration or feature test and reproduce the acceptance gap before writing production code.

    Require real production callers, constructor injection, HTTP integration evidence for endpoint behavior, and baseline checks. Retain maintainer and swarm ownership for baseline refresh.
  - pending: Repository publication and hosted verification.
