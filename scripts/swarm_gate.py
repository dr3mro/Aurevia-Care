"""Independent, fail-closed swarm verification for protected-branch integration.

The Swarm gate answers a different question from Delivery: Delivery verifies
that code builds and passes tests; this module verifies the *swarm contract*.
It classifies each pull request, validates task metadata and protected-file
policy against the protected base revision, checks that worker evidence names
a tested revision proven by the trusted commit graph to be in the pull request
ancestry, and validates an integration manifest against real commit ancestry.
Exact head currency is checked separately from the evidence claim. A first-time
worker cannot add evidence to a still-open or taken task on the protected base,
so those tasks may satisfy `task_evidence` from the worker note's required
sections and canonical command; done tasks and non-worker PRs keep the
base-only rule.

Trust model: GitHub Actions runs this module from a checkout of the protected
base revision, never from the PR head. The immutable GitHub event payload
supplies the revision; worker-authored notes are supporting metadata only and
can never mark a mandatory check passed. No token is read or logged here and
no worker code is executed. ``evaluate`` is pure over plain data.
"""

import argparse
import datetime
import fnmatch
import json
import os
import re
import subprocess
import sys
from dataclasses import dataclass
from pathlib import Path
from typing import Mapping

# ``python3 -I scripts/<tool>.py`` omits the repository root from sys.path.
sys.path.insert(0, str(Path(__file__).resolve().parent))
from process_env import child_environment

PASSED, FAILED, NOT_APPLICABLE, ERROR = "passed", "failed", "not_applicable", "error"
VALID_STATES = frozenset({PASSED, FAILED, NOT_APPLICABLE, ERROR})
WORKER, INTEGRATION, RECONCILIATION, HUMAN, UNKNOWN = "worker", "integration", "reconcile", "human", "unknown"

# Mirrored from scripts/swarm.py. Kept local so a worker PR cannot edit the
# policy copy used to judge it; a test asserts the two sets stay in sync.
GATE_CONFIG = ("apps/api/spotbugs-exclude.xml", "scripts/wiring-baseline.json",
               ".opencode/setup/CODING_STYLE.md", "apps/staff-web/vite.config.ts",
               "apps/staff-web/eslint.config.ts", "apps/patient-mobile/jest.config.ts",
               "apps/patient-mobile/eslint.config.mjs")
PROTECTED = (".github/*", ".opencode/*", ".opencode/opencode.json", "scripts/*",
             ".opencode/setup/AGENTS.md", "check.sh", "*/check.sh", "compose.yaml", "Dockerfile",
             "apps/api/pom.xml", *GATE_CONFIG)
TRACKERS = ("tasks/*", ".opencode/config/MEMORY.md", ".opencode/config/WORKSPACE.md",
            ".opencode/config/BUGS.md", ".opencode/config/PROJECT.md", "docs/swarm/*")

TASK_ID = re.compile(r"^[A-Za-z0-9][A-Za-z0-9-]*$")
SHA = re.compile(r"^[0-9a-f]{40}$")
# A worker note is a claim, not proof. The canonical line is the only field
# used as a compare query; a SHA anywhere else in a log must not count.
# A canonical line may carry a trailing explanation, but it must hold exactly
# one revision token. Parsing the line first keeps a bare SHA in prose from ever
# becoming a tested revision; the trusted compare API still proves ancestry.
CANONICAL_LINE = re.compile(r"^Tested revision:[ \t]*(.*)$", re.M)
SHA_TOKEN = re.compile(r"(?<![0-9A-Za-z_])[0-9a-f]{40}(?![0-9A-Za-z_])")
# Anchor to the filename suffix: an eight-digit task ID followed by a date
# would otherwise be read as a timestamp and select a stale note.
NOTE_STAMP = re.compile(r"(\d{8}-\d{6})(?:-[A-Za-z0-9_-]+)?\.md$")
REPO_SLUG = re.compile(r"^[A-Za-z0-9_.-]+/[A-Za-z0-9_.-]+$")
SWARM_BRANCH = re.compile(r"^swarm/([A-Za-z0-9-]+)-\d+$")
INTEGRATION_BRANCH = re.compile(r"^swarm/integration/[A-Za-z0-9._-]+$")
RECONCILE_BRANCH = re.compile(r"^swarm/reconcile/[A-Za-z0-9._-]+$")
TASK_TITLE = re.compile(r"^([A-Za-z0-9][A-Za-z0-9-]*):\s+\S")
TASK_MARK = re.compile(r"^- \[([ x!-])\] (\S+)\s+·", re.M)
# Reconcile reads the first open or taken task line of every file and its single
# pr: field. Mirror that exact contract here so a local preflight cannot pass a
# tracker that the integrator will later reject. [x] and [!] files are skipped,
# but a later open checkbox in them is a latent false task id and is reported.
TASK_LINE = re.compile(r"^- \[([ x!-])\] (\S+)", re.M)
ACTIVE_TASK_LINE = re.compile(r"^- \[[- ]\] (\S+)", re.M)
PR_FIELD = re.compile(r"^  - pr:[ \t]*(.*)$", re.M)
PR_NUMBER = re.compile(r"#?[1-9][0-9]*")
EVIDENCE_SECTIONS = ("## Test evidence", "## Coverage", "## Review verdicts")
CHECK_COMMANDS = ("scripts/quick-check.sh", "scripts/check.sh", "mvn ",
                  "python3 -I -m unittest", "apps/patient-mobile/check.sh", "apps/staff-web/check.sh")
MANIFEST_PATH = ".agent/integration-manifest.json"


def _valid_repo(repo):
    """True for an ``owner/name`` slug without dot path segments.

    The compare endpoint interpolates this value into a URL path, so a note or
    event cannot turn it into a different route.
    """
    return bool(REPO_SLUG.fullmatch(repo)
                and all(part not in (".", "..") for part in repo.split("/")))


@dataclass(frozen=True)
class CheckResult:
    """One mandatory check, its terminal state and the reason for it."""

    name: str
    state: str
    reason: str

    def __post_init__(self):
        if self.state not in VALID_STATES:
            raise ValueError(f"invalid check state {self.state!r}")


@dataclass(frozen=True)
class GateResult:
    """Structured verdict for one revision, bound to the exact SHA tested."""

    pr_number: int
    task_id: str
    kind: str
    head_sha: str
    tested_sha: str
    base_sha: str
    verified_at: str
    checks: tuple
    failures: tuple

    @property
    def passed(self):
        """True only when no check failed or errored."""
        return not self.failures

    @property
    def overall(self):
        """The overall state, ``passed`` or ``failed``."""
        return PASSED if self.passed else FAILED

    def check(self, name):
        """Return one check by name, or None when it was not evaluated."""
        return next((c for c in self.checks if c.name == name), None)

    def as_dict(self):
        """Return a JSON-serialisable summary including per-check states."""
        return {"pr_number": self.pr_number, "task_id": self.task_id, "kind": self.kind,
                "head_sha": self.head_sha, "tested_sha": self.tested_sha,
                "base_sha": self.base_sha, "verified_at": self.verified_at,
                "checks": [c.__dict__ for c in self.checks],
                "failures": list(self.failures), "overall": self.overall}


@dataclass(frozen=True)
class GateContext:
    """Inputs gathered by the trusted workflow from GitHub and the base tree."""

    pr_number: int = 0
    event_name: str = "pull_request"
    head_ref: str = ""
    head_sha: str = ""
    base_sha: str = ""
    tested_sha: str = ""
    refresh_from: str = ""
    labels: tuple = ()
    title: str = ""
    commit_authors: tuple = ()
    author_association: str = ""
    files: tuple = ()
    task_text: str = ""
    evidence_text: str = ""
    required_checks: tuple = ()
    check_runs: Mapping = None
    manifest: Mapping = None
    ancestors: Mapping = None
    verified_at: str = ""
    note_sha: str = ""
    revision_evidence: Mapping = None
    cross_repo_head: bool = False
    task_scope_missing: tuple = ()


def _check(name, ok, reason, when=True, na_reason="not applicable to this PR kind"):
    """Build a passed/failed check, or a not_applicable one when disabled."""
    if not when:
        return CheckResult(name, NOT_APPLICABLE, na_reason)
    return CheckResult(name, PASSED if ok else FAILED, reason)


def _matches(path, patterns):
    """True when one fnmatch pattern covers ``path``."""
    return any(fnmatch.fnmatch(path, pattern) for pattern in patterns)


def parse_note_revision(text):
    """Return ``(sha, error)`` for one note's canonical tested revision.

    ``sha`` is the sole lowercase 40-hex token on the sole canonical line, or
    empty when the shape is invalid. ``error`` is an actionable explanation for
    a local validator and is empty on success. This reads note shape only: it
    never contacts GitHub or reads a token, so a local call cannot mark a check
    passed. The trusted compare API proves ancestry later in ``evaluate``.
    """
    lines = CANONICAL_LINE.findall(text or "")
    if len(lines) != 1:
        return "", f"note revision requires exactly one 'Tested revision:' line, found {len(lines)}"
    tokens = SHA_TOKEN.findall(lines[0])
    if len(tokens) != 1:
        return "", (f"note revision requires exactly one 40-character lowercase SHA "
                    f"on that line, found {len(tokens)}")
    return tokens[0], ""


def extract_note_revision(text):
    """Return the single canonical ``Tested revision`` SHA, or empty when absent.

    Worker notes are untrusted data. A second canonical line or a second
    revision token is rejected instead of choosing one, so a stale or repeated
    claim cannot satisfy the binding by accident. Trailing explanation is
    allowed because the token is still proven in the pull request ancestry.
    """
    sha, _ = parse_note_revision(text)
    return sha


def validate_tasks(directory):
    """Validate task tracker shape offline, without a token or GitHub call.

    ``directory`` is a path to the task markdown files. The returned pair is
    ``(count, errors)``: ``count`` is the number of files inspected and each
    error is a ``(path, reason)`` pair so the caller can report every bad file.
    Only open ``[ ]`` and taken ``[-]`` entries are active, matching reconcile;
    ``[x]`` and ``[!]`` entries are valid states but a later open checkbox in
    such a file is reported because reconcile would read it as the task id.
    An active task may have no ``pr:``, or one numeric ``pr:``; duplicate task
    ids and repeated or malformed ``pr:`` fields fail closed.
    """
    count, errors, seen = 0, [], {}
    root = Path(directory)
    if not root.is_dir():
        return 0, [(str(directory), "unreadable task directory")]
    try:
        paths = sorted(root.glob("*.md"))
    except OSError as error:
        return 0, [(str(directory), f"unreadable task directory: {error}")]
    for path in paths:
        try:
            text = path.read_text(encoding="utf-8")
        except OSError as error:
            errors.append((str(path), f"unreadable task file: {error}"))
            continue
        first = TASK_LINE.search(text)
        if first is None:
            # Instructions such as tasks/_head.md are not task entries; reconcile
            # skips them too, so a validator must not fail the whole tracker.
            continue
        count += 1
        tid, state = first.group(2), first.group(1)
        if state in ("x", "!"):
            buried = ACTIVE_TASK_LINE.search(text, first.end())
            if buried is not None:
                errors.append((str(path),
                               f"{tid} contains an open task line after its task mark"))
            continue
        if tid in seen:
            errors.append((str(path), f"{tid} appears in more than one task file"))
        seen[tid] = path
        fields = PR_FIELD.findall(text)
        if len(fields) > 1:
            errors.append((str(path), f"{tid} has repeated pr: fields"))
        elif len(fields) == 1 and not PR_NUMBER.fullmatch(fields[0].strip()):
            errors.append((str(path), f"{tid} has a malformed pr: field"))
    return count, errors


def _note_key(path):
    """Sort key that prefers the newest timestamp, not lexicographic order.

    A fix note named ``-fix-...`` sorts after a dated story note but can be
    older; the timestamp is the only reliable ordering signal in a filename.
    """
    stamp = NOTE_STAMP.search(path.name)
    return (stamp.group(1) if stamp else "", path.name)


def check_revision_ancestry(claimed, head, repo=""):
    """Ask the trusted GitHub compare API whether ``claimed`` is in ``head`` history.

    The note supplies only a validated query token; the returned status,
    behind-by count and merge-base SHA come from GitHub. Any malformed input or
    API failure returns an error mapping so the caller fails closed.
    """
    error = {"status": "error", "merge_base": "", "behind_by": None, "reason": ""}
    if not (SHA.fullmatch(claimed) and SHA.fullmatch(head) and _valid_repo(repo)):
        return {**error, "reason": "invalid tested revision or repository"}
    try:
        data = _gh_json(
            "api", f"repos/{repo}/compare/{claimed}...{head}", "--jq",
            "{status: .status, behind_by: .behind_by, merge_base: .merge_base_commit.sha}",
            use_repo_selector=False,
        )
    except (OSError, ValueError, subprocess.CalledProcessError):
        return {**error, "reason": "compare evidence unavailable"}
    if not isinstance(data, Mapping):
        return {**error, "reason": "compare evidence malformed"}
    return data


def classify_pull_request(head_ref="", labels=(), title="", commit_authors=(),
                          author_association=""):
    """Return ``(kind, task_id)`` for one pull request.

    Several independent signals identify automation, so removing one label or
    renaming a branch cannot turn a worker PR into an ordinary human PR. A PR
    with an automation signal it cannot parse is ``unknown`` and fails closed.

    ``author_association`` is GitHub's trusted association of the PR author
    with the repository. A maintainer (OWNER/MEMBER/COLLABORATOR) may use any
    branch name for a manual PR; automation can never claim that association
    by editing a label or branch name. Watchdog repair PRs carry a FIX-/DLV-
    title (or the autofix label) and may change protected files, so a trusted
    repair is manual for this gate; an untrusted repair fails closed.
    """
    authors = tuple(a.lower() for a in commit_authors)
    swarm_author = any("swarm" in a or "github-actions" in a for a in authors)
    trusted_human = str(author_association).upper() in ("OWNER", "MEMBER", "COLLABORATOR")
    label_automation = bool({"swarm", "autofix"} & set(labels))
    automation = label_automation or swarm_author
    title_match = TASK_TITLE.match(title or "")
    if INTEGRATION_BRANCH.fullmatch(head_ref or ""):
        return INTEGRATION, ""
    if RECONCILE_BRANCH.fullmatch(head_ref or ""):
        return RECONCILIATION, ""
    worker = SWARM_BRANCH.fullmatch(head_ref or "")
    if worker:
        return (WORKER, worker.group(1)) if TASK_ID.fullmatch(worker.group(1)) else (UNKNOWN, "")
    if (title or "").startswith(("FIX-", "DLV-")):
        # A repair PR is trusted by its author association or the watchdog's
        # autofix label, not by a title any worker can write.
        if trusted_human or "autofix" in set(labels):
            return HUMAN, ""
        return UNKNOWN, ""
    if (head_ref or "").startswith("swarm/"):
        return (UNKNOWN, "") if (automation or not trusted_human) else (HUMAN, "")
    if title_match and TASK_ID.fullmatch(title_match.group(1)):
        return WORKER, title_match.group(1)
    if automation and not trusted_human:
        return UNKNOWN, ""
    return HUMAN, ""


def _field(task_text, name):
    """Return one simple ``key: value`` field of the first task entry."""
    match = re.search(rf"^  - {re.escape(name)}:[ \t]*(.*)$", task_text, re.M)
    return match.group(1).strip() if match else ""


def _scope_paths(task_text):
    """Return the scoped paths declared by the first task entry."""
    raw = _field(task_text, "scope")
    return [p for p in re.split(r"\s*,\s*", raw) if p and p != "-"]


def _missing_scope_paths(task_text, root):
    """Scoped paths of a done task that are absent from *root*.

    Only done tasks are checked: an open or taken task is still being
    delivered, so its files may legitimately be missing from the base tree.
    """
    mark = TASK_MARK.search(task_text) if task_text else None
    if not (mark and mark.group(1) == "x"):
        return ()
    return tuple(p for p in _scope_paths(task_text) if not (Path(root) / p).exists())


def validate_task_metadata(task_text, task_id, pr_number, evidence_text=""):
    """Check task existence, identifier, eligibility, evidence and PR reference.

    The protected base cannot know a first-time worker's evidence: the task is
    still ``[ ]``/``[-]`` there because only the integrator writes ``evidence:``
    when a task becomes ``[x]``. An ``[!]`` incomplete entry is recognized but
    never eligible and cannot use the notes fallback. For open or taken tasks the
    worker note read from the PR head may supply the same shape that
    ``validate_verification_evidence`` already requires. Done tasks and non-worker
    PRs keep the base-only rule; notes are never treated as proof of a passing check.
    """
    exists = bool(task_text)
    mark = TASK_MARK.search(task_text) if exists else None
    declared = mark.group(2) if mark else ""
    open_or_taken = bool(mark and mark.group(1) in (" ", "-") and declared == task_id)
    eligible = open_or_taken
    evidence = _field(task_text, "evidence") if exists else ""
    base_ok = bool(evidence) and evidence.lower() not in ("none", "pending")
    # An explicit none/pending is a verdict, not a missing field: notes may fill
    # a gap, but they cannot override a base record that says evidence is absent.
    base_rejected = bool(evidence) and not base_ok
    notes = evidence_text or ""
    notes_ok = (open_or_taken
                and not base_rejected
                and all(section in notes for section in EVIDENCE_SECTIONS)
                and any(command in notes for command in CHECK_COMMANDS))
    if base_ok:
        reason = "task record carries evidence"
    elif notes_ok:
        reason = "worker notes carry the required evidence sections and a canonical command; base task record has none"
    else:
        reason = ("task record carries evidence, or worker notes carry the required "
                  "sections and a canonical command")
    declared_pr = _field(task_text, "pr").lstrip("#")
    pr_ok = not declared_pr or (declared_pr.isdigit() and int(declared_pr) == pr_number)
    return [
        _check("task_exists", exists, "task file exists on the protected base revision"),
        _check("task_identifier", bool(task_id and TASK_ID.fullmatch(task_id)),
               "task identifier is valid"),
        _check("task_eligible", eligible, "task is open or taken by this worker"),
        _check("task_evidence", base_ok or notes_ok, reason),
        _check("task_pr_reference", pr_ok, "task record names this PR or no PR"),
    ]


def validate_task_scope_exists(task_text, missing_paths=()):
    """Reject a done task whose scoped deliverables are absent from the tree.

    A task marked done but missing a scoped file overstates completion; the
    gate fails so the missing deliverable is noticed before the state is trusted.
    Open and taken tasks are not checked because their files may still be in flight.
    """
    mark = TASK_MARK.search(task_text) if task_text else None
    done = bool(mark and mark.group(1) == "x")
    if not done:
        return [_check("task_scope_exists", True,
                       "task is not done; scoped deliverables not required yet", when=False)]
    missing = tuple(missing_paths)
    ok = not missing
    reason = "every scoped path exists in the tree"
    if missing:
        shown = ", ".join(missing[:5])
        reason = f"missing scoped paths: {shown}"
        if len(missing) > 5:
            reason += f" (+{len(missing) - 5} more)"
    return [_check("task_scope_exists", ok, reason)]


def validate_protected_files(files, kind):
    """Reject worker changes to gates, workflows, coverage config and trackers."""
    paths = tuple(files)
    applicable = kind != HUMAN
    gate_files = [p for p in paths if _matches(p, GATE_CONFIG) or p == "apps/api/pom.xml"]
    workflows = [p for p in paths if p.startswith(".github/workflows/")]
    tracked = [p for p in paths if _matches(p, TRACKERS)]
    other = [p for p in paths if (_matches(p, PROTECTED) or p in tracked)
             and p not in gate_files and p not in workflows]
    if kind == RECONCILIATION:
        other = [p for p in other if not _matches(p, TRACKERS)]
    return [
        _check("protected_files", not other, "no unauthorized workflow, agent or script change",
               when=applicable),
        _check("coverage_config", not gate_files, "no coverage or test-gate configuration change",
               when=applicable),
        _check("workflow_config", not workflows, "no workflow modification in an automated PR",
               when=applicable),
    ]


def validate_verification_evidence(evidence_text, kind, note_sha="", revision_evidence=None,
                                   cross_repo_head=False):
    """Check evidence schema, a canonical command and tested-revision lineage.

    A worker can name the revision it tested but cannot know the final head
    SHA. The claim passes only when it matches the canonical note field and
    trusted compare evidence proves that revision is the merge base of the
    head (an ancestor, or the head itself). ``evaluate`` stays pure: all
    network facts arrive in ``revision_evidence``.
    """
    text = evidence_text or ""
    evidence = revision_evidence if isinstance(revision_evidence, Mapping) else {}
    behind = evidence.get("behind_by")
    # bool is a subclass of int: a malformed compare payload must not pass.
    integer_behind = isinstance(behind, int) and not isinstance(behind, bool)
    bound = bool(
        note_sha and SHA.fullmatch(note_sha)
        and extract_note_revision(text) == note_sha
        and not cross_repo_head
        and evidence.get("status") in ("ahead", "identical")
        and evidence.get("merge_base") == note_sha
        and integer_behind and behind == 0
    )
    reason = "notes name a tested revision proven in the pull request ancestry"
    detail = evidence.get("reason", "") if not bound else ""
    if detail:
        reason = f"{reason}: {detail}"
    return [
        _check("evidence_schema", all(h in text for h in EVIDENCE_SECTIONS),
               "notes use the documented required headings", when=kind == WORKER),
        _check("mandatory_commands", any(c in text for c in CHECK_COMMANDS),
               "notes name a canonical verification command", when=kind == WORKER),
        _check("revision_binding", bound, reason, when=kind == WORKER),
    ]


def validate_check_results(runs, required):
    """Treat missing, failed, cancelled or unknown mandatory results as failure."""
    runs = runs or {}
    required = tuple(required)
    if not required:
        return [_check("check_results", True, "no checks configured", when=False,
                       na_reason="no required check names configured")]
    bad = [name for name in required if str(runs.get(name, "")).lower() not in ("success", "neutral")]
    return [_check("check_results", not bad,
                   "required checks are success: " + (", ".join(bad) or "all present"))]


def validate_integration_manifest(manifest, ancestors, base_sha, kind):
    """Verify a batch manifest against real commit ancestry, not its own claims."""
    data = manifest if isinstance(manifest, Mapping) else {}
    prs = data.get("worker_prs") if isinstance(data.get("worker_prs"), (list, tuple)) else []
    valid_prs = bool(prs) and all(isinstance(p, Mapping) and isinstance(p.get("number"), int)
                                  and isinstance(p.get("head_sha"), str) and SHA.fullmatch(p["head_sha"])
                                  and isinstance(p.get("task_id"), str) and p["task_id"] for p in prs)
    base_ok = (isinstance(data.get("base_sha"), str) and SHA.fullmatch(data["base_sha"])
               and (not base_sha or data["base_sha"] == base_sha))
    verification = data.get("verification") if isinstance(data.get("verification"), Mapping) else {}
    ancestry = ancestors or {}
    missing = [p["head_sha"][:12] for p in prs if isinstance(p, Mapping)
               and isinstance(p.get("head_sha"), str) and ancestry.get(p["head_sha"]) is not True]
    applicable = kind == INTEGRATION or manifest is not None
    return ([
        _check("integration_manifest", bool(data.get("batch_id")) and valid_prs and base_ok
               and verification.get("passed") is True,
               "manifest names a batch, base, verified worker heads and a passed verification"),
        _check("manifest_ancestry", not missing,
               "worker revisions not integrated: " + ", ".join(missing) if missing
               else "every worker revision is an ancestor of the tested commit"),
    ] if applicable else [
        _check("integration_manifest", True, "no manifest", when=False),
        _check("manifest_ancestry", True, "no manifest", when=False),
    ])


def evaluate(ctx):
    """Return the full :class:`GateResult` for one trusted context."""
    kind, task_id = classify_pull_request(ctx.head_ref, ctx.labels, ctx.title,
                                         ctx.commit_authors, ctx.author_association)
    checks = [_check("pr_classification", kind != UNKNOWN, f"classified as {kind}")]
    if kind == WORKER:
        checks.extend(validate_task_metadata(ctx.task_text, task_id, ctx.pr_number,
                                             ctx.evidence_text))
        checks.extend(validate_task_scope_exists(ctx.task_text, ctx.task_scope_missing))
    else:
        checks.extend(_check(n, True, "not a worker PR", when=False) for n in
                      ("task_exists", "task_identifier", "task_eligible", "task_evidence",
                       "task_pr_reference", "task_scope_exists"))
    checks.extend(validate_protected_files(ctx.files, kind))
    checks.extend(validate_verification_evidence(
        ctx.evidence_text, kind, ctx.note_sha, ctx.revision_evidence, ctx.cross_repo_head))
    checks.extend(validate_check_results(ctx.check_runs, ctx.required_checks))
    checks.extend(validate_integration_manifest(ctx.manifest, ctx.ancestors, ctx.base_sha, kind))
    # The event head is frozen when the run is triggered; the live headRefOid
    # can move while it queues. Naming both lets a CI reader tell a stale
    # verdict from a malformed API response without re-running the gate.
    event_head = (ctx.head_sha or "")[:12] or "missing"
    live_head = (ctx.tested_sha or "")[:12] or "missing"
    current = bool(ctx.head_sha and ctx.tested_sha and ctx.head_sha == ctx.tested_sha)
    reason = "the verified revision is the current GitHub head"
    if current and ctx.refresh_from:
        reason += f"; refreshed from {ctx.refresh_from[:12]}"
    if not current:
        reason = f"event head {event_head} vs live headRefOid {live_head}"
        if ctx.head_sha and ctx.tested_sha:
            reason += "; head moved after the event; a newer run will supersede this one"
    checks.append(_check("tested_revision", current, reason))
    failures = tuple(f"{c.name}: {c.reason}" for c in checks if c.state in (FAILED, ERROR))
    timestamp = ctx.verified_at or datetime.datetime.now(datetime.timezone.utc).isoformat()
    return GateResult(ctx.pr_number, task_id, kind, ctx.head_sha, ctx.tested_sha,
                      ctx.base_sha, timestamp, tuple(checks), failures)


def _gh_repo_args():
    """Return the repository selector ``gh`` needs outside a repo worktree.

    The gate checks the trusted verifier and the tested revision out into
    subdirectories, so the working root is not a Git worktree and ``gh`` cannot
    infer the repository. GitHub Actions exports GITHUB_REPOSITORY; local tests
    run inside the repo and leave the selector out.
    """
    repo = os.environ.get("GITHUB_REPOSITORY", "")
    return ("--repo", repo) if repo else ()


def _gh_json(*args, use_repo_selector=True):
    """Run ``gh`` with the workflow's read-only token and parse its JSON output.

    ``gh api`` takes the repository in its endpoint, not through ``--repo``;
    callers building a REST path must opt out of the selector.
    """
    selector = _gh_repo_args() if use_repo_selector else ()
    return json.loads(subprocess.check_output(
        ["gh", *selector, *args], text=True, stderr=subprocess.DEVNULL,
        env=child_environment(read_only=True),
    ) or "{}")


def _same_repository(head_repo, base_repo):
    """True when every known repository name agrees with the configured repository.

    Fork heads are classified as workers by title alone, so repository identity
    comes only from the immutable event and the workflow's configured slug.
    """
    names = {name.lower() for name in
             (head_repo, base_repo, os.environ.get("GITHUB_REPOSITORY", "")) if name}
    return len(names) <= 1


def collect_context(event, event_name, root, required_checks=(), head_root=None,
                    ancestry_checker=None):
    """Gather a :class:`GateContext` from the immutable event and read-only APIs.

    ``root`` is the trusted base checkout (verifier, tasks, evidence);
    ``head_root`` is a separate checkout of the tested revision (manifest).
    ``ancestry_checker`` is a test seam; production uses the trusted compare API.
    """
    tested_root = head_root or root
    if event_name == "merge_group":
        group = event.get("merge_group") or {}
        ctx = GateContext(event_name=event_name, head_ref="swarm/integration/merge-group",
                          head_sha=group.get("head_sha", ""), base_sha=group.get("base_sha", ""),
                          tested_sha=group.get("head_sha", ""),
                          required_checks=tuple(required_checks))
        return _collect_manifest(ctx, tested_root)
    pr = event.get("pull_request") or {}
    head, base = pr.get("head") or {}, pr.get("base") or {}
    cross_repo = not _same_repository((head.get("repo") or {}).get("full_name", ""),
                                      (base.get("repo") or {}).get("full_name", ""))
    number = pr.get("number", 0)
    ctx = GateContext(pr_number=number, event_name=event_name,
                      head_ref=head.get("ref", ""),
                      head_sha=head.get("sha", ""),
                      base_sha=base.get("sha", ""),
                      tested_sha=head.get("sha", ""),
                      labels=tuple(x.get("name", "") for x in pr.get("labels", [])),
                      title=pr.get("title", ""),
                      author_association=pr.get("author_association", ""),
                      required_checks=tuple(required_checks))
    if not number:
        return ctx
    details = _gh_json("pr", "view", str(number), "--json", "headRefOid,title,labels,commits")
    files = subprocess.check_output(
        ["gh", *_gh_repo_args(), "pr", "diff", str(number), "--name-only"],
        text=True, env=child_environment(read_only=True),
    ).split()
    # A trusted workflow may rewrite the event head after moving to the live PR
    # head; keep the original SHA so the verdict still records the refresh.
    refresh = event.get("swarm_gate_head_refresh")
    refresh_from = refresh.get("from", "") if isinstance(refresh, Mapping) else ""
    ctx = GateContext(**{**ctx.__dict__, "title": details.get("title") or ctx.title,
                         "labels": tuple(x.get("name", "") for x in details.get("labels", [])),
                         "commit_authors": tuple((x.get("author") or {}).get("login", "")
                                                 for x in details.get("commits", [])),
                         "tested_sha": details.get("headRefOid", ""),
                         "refresh_from": refresh_from,
                         "files": tuple(files)})
    ctx = _collect_task_and_evidence(ctx, root, tested_root)
    kind, _ = classify_pull_request(ctx.head_ref, ctx.labels, ctx.title,
                                    ctx.commit_authors, ctx.author_association)
    if kind == WORKER:
        note_sha = extract_note_revision(ctx.evidence_text)
        repo = os.environ.get("GITHUB_REPOSITORY") or (base.get("repo") or {}).get("full_name", "")
        evidence = {}
        # extract_note_revision already validated the canonical field, so the
        # compare token is safe without a second, unreachable SHA guard.
        if note_sha and not cross_repo and repo:
            checker = ancestry_checker or check_revision_ancestry
            evidence = checker(note_sha, ctx.head_sha, repo)
        ctx = GateContext(**{**ctx.__dict__, "note_sha": note_sha,
                             "revision_evidence": evidence, "cross_repo_head": cross_repo})
    return _collect_manifest(ctx, tested_root)


def _task_file(root, task_id):
    """Resolve a task ID to its file on the protected base revision.

    Repository task files carry a numeric prefix (``00906000-START-18.md``),
    while a worker PR names only the task ID. Prefer an exact match so callers
    can also point at an unnumbered file, then fall back to the numbered name.
    """
    tasks = Path(root) / "tasks"
    exact = tasks / f"{task_id}.md"
    if exact.is_file():
        return exact
    numbered = sorted(tasks.glob(f"[0-9]*-{task_id}.md"))
    return numbered[0] if numbered else exact


def _collect_task_and_evidence(ctx, root, head_root=None):
    """Read the task from the trusted base and notes from the tested PR head.

    The protected base supplies the task record; worker-authored notes are
    supporting metadata that belongs to the revision under test, so they must
    be read from that checkout. Since the notes layout migration they live in
    ``.agents/notes``; the legacy ``docs/pr/notes`` path is still accepted on
    the head for pull requests opened before the migration.
    """
    _, task_id = classify_pull_request(ctx.head_ref, ctx.labels, ctx.title, ctx.commit_authors)
    if not task_id:
        return ctx
    task_path = _task_file(root, task_id)
    notes_root = Path(head_root or root)
    notes = list((notes_root / ".agents" / "notes").glob(f"{task_id}-*.md"))
    if not notes:
        notes = list((notes_root / "docs" / "pr" / "notes").glob(f"{task_id}-*.md"))
    newest = max(notes, key=_note_key) if notes else None
    task_text = task_path.read_text() if task_path.is_file() else ""
    return GateContext(**{**ctx.__dict__,
                          "task_text": task_text,
                          "evidence_text": newest.read_text() if newest else "",
                          "task_scope_missing": _missing_scope_paths(task_text, root)})


def _collect_manifest(ctx, root):
    """Read the integration manifest and verify ancestry in the tested tree."""
    path = Path(root) / MANIFEST_PATH
    if not path.is_file():
        return ctx
    manifest = json.loads(path.read_text())
    ancestors = {}
    for item in manifest.get("worker_prs", []):
        sha = item.get("head_sha", "")
        if not SHA.fullmatch(sha):
            continue
        done = subprocess.run(
            ["git", "merge-base", "--is-ancestor", sha, ctx.tested_sha],
            cwd=root, capture_output=True, text=True, env=child_environment(read_only=True),
        )
        ancestors[sha] = done.returncode == 0
    return GateContext(**{**ctx.__dict__, "manifest": manifest, "ancestors": ancestors})


def refresh_event(event_path, head_sha, original_sha, output_path):
    """Copy a GitHub event with its PR head moved to a trusted checked-out SHA.

    The workflow checks out the live PR head into a separate tree before calling
    this pure JSON rewrite. Both SHAs must be lowercase 40-hex, the event must be
    a pull_request event, and the original SHA must equal that event's head so the
    provenance marker is self-verifying. The original head is recorded so the
    verdict can name the refresh instead of silently rewriting history.

    @param event_path path to the immutable GitHub event payload
    @param head_sha exact SHA checked out and about to be evaluated
    @param original_sha event head SHA before the trusted refresh
    @param output_path path of the rewritten event; written only on success
    @raises ValueError when either SHA or the event shape is invalid
    """
    if not SHA.fullmatch(head_sha or "") or not SHA.fullmatch(original_sha or ""):
        raise ValueError("refreshed heads must be 40-character lowercase SHAs")
    event = json.loads(Path(event_path).read_text(encoding="utf-8"))
    pr = event.get("pull_request") if isinstance(event, Mapping) else None
    if not isinstance(pr, Mapping) or not isinstance(pr.get("head"), dict):
        raise ValueError("only pull_request events can refresh their head")
    event_sha = pr["head"].get("sha", "")
    if not SHA.fullmatch(event_sha or "") or event_sha != original_sha:
        raise ValueError("the original head must match the event head")
    refreshed = json.loads(json.dumps(event))
    refreshed["pull_request"]["head"]["sha"] = head_sha
    refreshed["swarm_gate_head_refresh"] = {"from": original_sha, "to": head_sha}
    Path(output_path).write_text(json.dumps(refreshed), encoding="utf-8")


def main(argv=None):
    """Evaluate an event, refresh a moved head, or validate a note or task tree.

    Exit 0 only when the requested operation succeeds; malformed input and
    unavailable verification data return 2 so a CI reader can act on them.
    """
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("command", nargs="?", default="evaluate",
                        choices=("evaluate", "refresh-event", "validate-note", "validate-tasks"))
    # The event is required only for the two event-driven commands; validate-note
    # works on a single note and must not need a GitHub event or a token.
    parser.add_argument("--event-path", default="")
    parser.add_argument("--note-path", default="")
    parser.add_argument("--dir", default="")
    parser.add_argument("--event-name")
    parser.add_argument("--root", default=".")
    # The verifier runs from the trusted base checkout, but the manifest and
    # ancestry describe the revision under test and live in a separate checkout.
    # Reading them from --root would judge a stale revision.
    parser.add_argument("--head-root", default=None)
    parser.add_argument("--required-checks", default=os.environ.get("SWARM_GATE_REQUIRED_CHECKS", ""))
    parser.add_argument("--head-sha", default="")
    parser.add_argument("--original-sha", default="")
    parser.add_argument("--output", default="")
    args = parser.parse_args(argv)
    try:
        if args.command == "validate-note":
            if not args.note_path:
                raise ValueError("note revision validation requires --note-path")
            try:
                note_text = Path(args.note_path).read_text(encoding="utf-8")
            except OSError as read_error:
                print(f"Swarm gate: note validation error: {args.note_path}: {read_error}",
                      file=sys.stderr)
                return 2
            sha, error = parse_note_revision(note_text)
            if error:
                print(f"Swarm gate: note validation error: {args.note_path}: {error}",
                      file=sys.stderr)
                return 2
            print(f"Swarm gate: note revision valid: {sha}")
            return 0
        if args.command == "validate-tasks":
            if not args.dir:
                raise ValueError("task validation requires --dir")
            count, errors = validate_tasks(args.dir)
            for path, reason in errors:
                print(f"Swarm gate: task validation error: {path}: {reason}",
                      file=sys.stderr)
            if errors:
                return 2
            print(f"Swarm gate: task validation valid: {count} task files")
            return 0
        if not args.event_path:
            raise ValueError("evaluate and refresh-event require --event-path")
        if args.command == "refresh-event":
            refresh_event(args.event_path, args.head_sha, args.original_sha, args.output)
            return 0
        if not args.event_name:
            raise ValueError("evaluate requires --event-name")
        event = json.loads(Path(args.event_path).read_text())
        required = tuple(n.strip() for n in args.required_checks.split(",") if n.strip())
        ctx = collect_context(event, args.event_name, args.root, required,
                              head_root=args.head_root)
        result = evaluate(ctx)
    except (OSError, ValueError, subprocess.CalledProcessError) as error:
        print(f"Swarm gate: verification error: {error}", file=sys.stderr)
        return 2
    print(f"Swarm gate: {result.overall} ({result.kind}, PR #{result.pr_number or '-'})")
    for check in result.checks:
        print(f"  {check.name}: {check.state} — {check.reason}")
    for failure in result.failures:
        print(f"Swarm gate failure: {failure}", file=sys.stderr)
    return 0 if result.passed else 1


if __name__ == "__main__":
    sys.exit(main())
