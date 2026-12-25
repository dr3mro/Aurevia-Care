- [ ] ROLE-GUIDES-REFRESH · Docs: match the role guides to the running screens and add pharmacy and therapy
  - priority: normal
  - attempts: 0
  - requirements: PRD-01, UX-01
  - scope: docs/guides
  - depends: LIVE-APP-JOURNEYS
  - details:
    Evidence: the laboratory, radiology and finance steps still describe planned screens, although collection, turnaround and radiology worklist screens now exist. No pharmacy or therapy guide exists.
    1. Walk through each routed screen and rewrite the steps with the exact labels. Mark only missing screens as planned, with the task that will add them.
    2. Add `pharmacy.md` and `therapy.md` and link them from `index.md`.
    Run `python3 -I scripts/check-docs.py`.

