- [x] ATTACHMENT-SCANNER · Scan uploads with a real malware scanner instead of a caller-supplied verdict
  - pr: #2162
  - evidence: PR #2162; integrator ran scripts/integrator-gate.sh on the merge result (tool evidence); Delivery re-verifies main after the push; notes in docs/swarm/ATTACHMENT-SCANNER.md; simulated review only
  - attempts: 1
  - priority: high
  - requirements: MSG-03, ARC-06, OPS-02
  - scope: apps/api/src/main/java/com/aurevia/documents/scanning, apps/api/src/test/java/com/aurevia/documents/scanning
  - details:
    Evidence: the document, patient-file and staff-attachment flows take the scan verdict from a `/scan` request, and no scanner adapter exists. Nothing examines an uploaded file.
    1. Add a scanner port with a ClamAV network adapter and a deterministic test adapter. Run it from a background job on quarantined bytes and record engine, version, checksum and time.
    2. Only the scanner identity may record a verdict. A timeout or missing scanner keeps the file in quarantine.
    3. Tests: the standard EICAR test string, a scanner outage, a file replaced after its scan, a staff user who calls `/scan`.
    Run `bash scripts/worker-check.sh` and `python3 -I scripts/check-wiring.py`.

