"""Pure helpers for the scheduled CI failure sweep.

The sweep reads failed GitHub Actions runs, reduces them to a sanitized cause
fingerprint, opens one issue and one pull request with a dedicated label, and
accepts a trusted owner reply of ``/ci-fix-<issue-number> <request>``. No
function here performs I/O: the workflow passes JSON files and env values, so
untrusted text never becomes a shell command, a label or a branch name. Inputs
are JSON-compatible values; outputs are plain strings or dictionaries. The
invariants are: at most one issue per fingerprint, no raw log or secret is ever
published, and only a trusted non-bot author can request a revision.
"""
import datetime
import hashlib
import re

LABEL = "ci-sweep"
ISSUE_LABELS = ("swarm-issue", LABEL, "ci-failure", "needs-human")
PR_LABELS = (LABEL,)
TRUSTED = ("OWNER", "MEMBER", "COLLABORATOR")
DIRECTIVE = re.compile(r"^/ci-fix-(\d{1,10})\s+(.+)$")
PROCESSED = re.compile(r"swarm-ci-fix-comment:(\d+)")
HEX12 = re.compile(r"^[0-9a-f]{12}$")
ANSI = re.compile(r"\x1b\[[0-9;]*[A-Za-z]")
HTML_COMMENT = re.compile(r"<!--.*?-->")
SECRET = re.compile(
    r"gh[pousr]_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,}|sk-[A-Za-z0-9_-]{20,}|"
    r"AKIA[0-9A-Z]{16}|xox[baprs]-[A-Za-z0-9-]{10,}|"
    r"eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}|"
    r"(?:password|api_key|token)=[^\s&]+",
    re.I,
)
ERROR_LINE = re.compile(
    r"\b(?:FAIL(?:ED)?|AssertionError|Error:|ERROR|Exception|BUILD FAILURE|Tests? failed)\b",
    re.I,
)
MAX_REQUEST = 1000
LOG_LIMIT = 2000
CONCLUSIONS = ("failure", "timed_out", "startup_failure")


def mask(text):
    """Replace token-shaped strings with a fixed marker before anything is published."""
    return SECRET.sub("***", text or "")


def quote_commands(text):
    """Prefix workflow-command-shaped lines so GitHub cannot parse them as commands."""
    return "\n".join(
        f"> {line}" if "::" in line or "##[" in line else line
        for line in (text or "").splitlines()
    )


def fingerprint(*parts):
    """Fold a cause into a stable 12-hex id; digits fold so run numbers do not split it."""
    normal = "|".join(re.sub(r"\d+", "#", str(p)).strip().lower() for p in parts)
    return hashlib.sha1(normal.encode()).hexdigest()[:12]


def branch(fp):
    """Return the server-computed branch name, or None for an untrusted fingerprint."""
    return f"ci-fix/{fp}" if HEX12.fullmatch(fp or "") else None


def title(fp):
    """Return a PR title that cannot match the task-id title regex or repair prefixes."""
    return f"CI failure sweep {fp}"


def reminder(number):
    """Return the directive hint written into every automation issue body."""
    return f"To request a change, reply on this issue with `/ci-fix-{number} <what to change>`."


def directive(body, issue_number):
    """Return a trusted owner's revision request, or an empty string.

    Only a line-anchored command for this exact issue counts. Quoted and fenced
    text is inert, an empty or oversized request is rejected, and workflow
    command markers inside the request are quoted before it reaches a prompt.
    """
    fenced = False
    for raw in (body or "").splitlines():
        line = raw.strip()
        if line.startswith("```"):
            fenced = not fenced
            continue
        if fenced or line.startswith(">"):
            continue
        match = DIRECTIVE.fullmatch(line)
        if match and int(match.group(1)) == int(issue_number):
            request = match.group(2).strip()
            if not request or len(request) > MAX_REQUEST:
                return ""
            return quote_commands(request)
    return ""


def safe_log(text):
    """Return a masked, clipped, non-executable excerpt of a failed log."""
    plain = ANSI.sub("", text or "").replace("\r", "\n")
    lines = [quote_commands(HTML_COMMENT.sub("", mask(line))) for line in plain.splitlines()]
    return "\n".join(lines)[:LOG_LIMIT]


def first_error(log):
    """Return the first error line, stripped of colour codes and masked."""
    for raw in (log or "").splitlines():
        line = ANSI.sub("", raw).strip()
        if "Process completed" in line or not ERROR_LINE.search(line):
            continue
        return mask(re.sub(r"\s+", " ", line))[:100]
    return ""


def patch_paths_safe(text):
    """Whether a unified diff touches only paths the automation may change."""
    for line in (text or "").splitlines():
        if line.startswith("diff --git "):
            paths = line.split()[2:4]
            candidates = [p[2:] if p.startswith(("a/", "b/")) else p for p in paths]
        elif line.startswith(("rename from ", "rename to ")):
            candidates = [line.split(" ", 2)[2].strip()]
        elif line.startswith(("+++ ", "--- ")):
            path = line[4:].strip().strip('"')
            if line.startswith("--- ") and path == "/dev/null":
                continue
            candidates = [path[2:] if path.startswith(("a/", "b/")) else path]
        else:
            continue
        for path in candidates:
            path = path.strip('"')
            while path.startswith("./"):
                path = path[2:]
            if path.startswith("/") or ".." in path or path.startswith(
                    (".github/", "scripts/", ".opencode/", "tasks/")):
                return False
    return True


def patch_has_secret(text):
    """Whether a patch carries a token-shaped string that must never be pushed."""
    return bool(SECRET.search(text or ""))


def issue_body(number, summary, fp):
    """Compose an issue body with the hidden dedupe marker and the reply reminder."""
    tags = f"<!-- swarm-fingerprint:ci-sweep-{fp} -->"
    return f"{tags}\n{reminder(number)}\n\n{rule_break(summary)}\n"


def rule_break(text):
    """Keep a safe summary on one line so it cannot forge hidden markers."""
    return safe_log(text).replace("\n", " ")


def collect(runs, now, window_hours, max_candidates, logs=None):
    """Reduce failed runs in the window to bounded, deduplicated causes."""
    if not 1 <= window_hours <= 24:
        raise ValueError("window_hours must be between 1 and 24")
    if not 1 <= max_candidates <= 4:
        raise ValueError("max_candidates must be between 1 and 4")
    logs = logs or {}
    cutoff = now - datetime.timedelta(hours=window_hours)
    seen = set()
    found = []
    for item in runs:
        if item.get("conclusion") not in CONCLUSIONS or item.get("event") == "pull_request":
            continue
        created = datetime.datetime.fromisoformat(item["createdAt"].replace("Z", "+00:00"))
        if created < cutoff:
            continue
        jobs = item.get("jobs") or []
        job = jobs[0].get("name", "unknown") if jobs else "unknown"
        error = first_error(logs.get(item["databaseId"], item.get("log", "")))
        fp = fingerprint("ci-sweep", item.get("name", "workflow"), job, error)
        if fp in seen:
            continue
        seen.add(fp)
        found.append({
            "run_id": str(item["databaseId"]),
            "workflow": item.get("name", "workflow"),
            "job": job,
            "error": error,
            "fingerprint": fp,
            "url": item.get("url", ""),
            "sha": item.get("headSha", ""),
        })
        if len(found) >= max_candidates:
            break
    return found


def processed_comment_ids(text):
    """Return only well-formed processed comment ids from untrusted issue text."""
    return [int(match.group(1)) for match in PROCESSED.finditer(text or "")]


def feedback(comments, issue_number, processed=()):
    """Return trusted, unprocessed revision requests for this issue."""
    done = set(processed)
    found = []
    for comment in comments:
        if comment["id"] in done:
            continue
        if comment.get("author_association") not in TRUSTED:
            continue
        if str(comment.get("login", "")).endswith("[bot]"):
            continue
        request = directive(comment.get("body", ""), issue_number)
        if request:
            found.append({"comment_id": comment["id"], "request": request})
    return found
