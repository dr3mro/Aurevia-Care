"""Fail when patient data travels in a URL instead of a request body (WEB-02, ARC-06).

The application log is mitigated (matched route templates only), but query
strings and path segments are retained independently by proxies, WAF/CDN
access logs and browser history. Patient names are demographics and must
never appear in a URL; patient identifiers are opaque tenant-local UUIDs,
still linkable, so they belong in POST bodies like the search command does.

Rules (production controllers and the published OpenAPI contract):

  demographic-url-param   mrn/dob/email/phone/ssn/name-like parameter, or a
                          bare `name` on any route containing a patient segment
  patient-id-query-param  patientId carried in a query string
  patient-id-path-param   patientId carried in the route path itself

Existing findings are recorded in scripts/url-phi-baseline.json and are
tolerated; the gate fails only on NEW ones, so the debt cannot grow while it
is paid down endpoint by endpoint. When you migrate a route, delete its line
from the baseline (a stale line only prints a note).

Usage: check-url-phi.py [--write-baseline] [--fail-on-stale]
Exit codes: 0 clean, 1 new findings (or stale lines with --fail-on-stale),
2 bad input (missing scan roots or a malformed baseline).
"""
import json
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
BASELINE = "scripts/url-phi-baseline.json"
MAIN = "apps/api/src/main/java"
CONTRACT = "contracts/openapi.yaml"
RULES = ("demographic-url-param", "patient-id-query-param", "patient-id-path-param")

DEMOGRAPHIC_TOKENS = {
    "mrn", "dob", "birthdate", "dateofbirth", "email", "phone", "ssn",
    "socialsecuritynumber", "patientname", "displayname", "fullname",
    "givenname", "familyname",
}
PATIENT_ID_TOKENS = {"patientid", "patientids"}
HTTP_METHODS = {"get": "GET", "post": "POST", "put": "PUT", "delete": "DELETE", "patch": "PATCH"}

MAPPING = re.compile(r"@(Get|Post|Put|Delete|Patch|Request)Mapping\b")
CLASS_NAME = re.compile(r"\bpublic\s+(?:final\s+)?class\s+(\w+)")
STRING_LITERAL = re.compile(r'"((?:[^"\\]|\\.)*)"')
PARAM_ANNOTATION = re.compile(r"@(RequestParam|PathVariable)\b")


def normalize(name):
    """Split camelCase/snake_case parameter names into one comparable token."""
    spaced = re.sub(r"(?<=[a-z0-9])(?=[A-Z])", "_", name)
    return spaced.replace("_", "").replace("-", "").lower()


def rule_for(param, location, route):
    """Return the violated rule for one binding, or None when it is allowed."""
    token = normalize(param)
    if token in DEMOGRAPHIC_TOKENS or (token == "name" and "patient" in route.lower()):
        return "demographic-url-param"
    if token in PATIENT_ID_TOKENS:
        return "patient-id-query-param" if location == "query" else "patient-id-path-param"
    return None


def _parenthesized(text, start):
    """Return (inside, end_index) for the '(' at start, string-aware."""
    depth = 0
    in_string = False
    escaped = False
    for index in range(start, len(text)):
        char = text[index]
        if in_string:
            if escaped:
                escaped = False
            elif char == "\\":
                escaped = True
            elif char == '"':
                in_string = False
            continue
        if char == '"':
            in_string = True
        elif char == "(":
            depth += 1
        elif char == ")":
            depth -= 1
            if depth == 0:
                return text[start + 1:index], index
    return text[start + 1:], len(text) - 1


def _first_string(argument):
    """First string literal of an annotation argument, or an empty string."""
    match = STRING_LITERAL.search(argument)
    return match.group(1) if match else ""


def _route_path(argument):
    """Explicit mapping path from an annotation argument ('' when implicit)."""
    named = re.search(r"(?:value|path)\s*=\s*\{?([^,)}]+)", argument)
    if named:
        literal = STRING_LITERAL.search(named.group(1))
        if literal:
            return literal.group(1)
    return _first_string(argument)


def _join(prefix, path):
    joined = prefix.rstrip("/") + ("/" + path.lstrip("/") if path else "")
    return re.sub(r"/{2,}", "/", joined).rstrip("/") or "/"


def _split_params(text):
    """Split a parameter list on top-level commas, respecting nesting/strings."""
    parts = []
    depth = 0
    in_string = False
    escaped = False
    start = 0
    for index, char in enumerate(text):
        if in_string:
            if escaped:
                escaped = False
            elif char == "\\":
                escaped = True
            elif char == '"':
                in_string = False
            continue
        if char == '"':
            in_string = True
        elif char in "([<":
            depth += 1
        elif char in ")]>":
            depth -= 1
        elif char == "," and depth == 0:
            parts.append(text[start:index])
            start = index + 1
    parts.append(text[start:])
    return [part.strip() for part in parts if part.strip()]


def _param_binding(part):
    """Return (kind, name) for one parameter with a URL binding annotation."""
    match = PARAM_ANNOTATION.search(part)
    if not match:
        return None
    kind = "query" if match.group(1) == "RequestParam" else "path"
    annotation = part[match.start():]
    open_at = annotation.find("(")
    argument = _parenthesized(annotation, open_at)[0] if open_at >= 0 else ""
    explicit = _first_string(argument)
    if explicit:
        return kind, explicit
    cleaned = re.sub(r"@\w+(?:\([^)]*\))?", " ", part)
    words = re.findall(r"[A-Za-z_]\w*", cleaned)
    return kind, (words[-1] if words else "")


def _method_signature(text, after):
    """Return (method_name, params_text) for the method following an annotation.

    Annotations on the method itself may carry parentheses, so they are
    skipped (with their arguments) before the parameter list is located.
    """
    index = after
    in_string = False
    escaped = False
    while index < len(text):
        char = text[index]
        if in_string:
            if escaped:
                escaped = False
            elif char == "\\":
                escaped = True
            elif char == '"':
                in_string = False
            index += 1
            continue
        if char == '"':
            in_string = True
        elif char == "@":
            probe = index + 1
            while probe < len(text) and (text[probe].isalnum() or text[probe] in "._"):
                probe += 1
            while probe < len(text) and text[probe].isspace():
                probe += 1
            if probe < len(text) and text[probe] == "(":
                _, end = _parenthesized(text, probe)
                index = end + 1
                continue
            index = probe
            continue
        elif char == "(":
            header = re.sub(r"/\*[\s\S]*?\*/", " ", text[after:index])
            names = re.findall(r"([A-Za-z_]\w*)", header)
            params, _ = _parenthesized(text, index)
            return (names[-1] if names else ""), params
        elif char == "{":
            return "", ""
        index += 1
    return "", ""


def java_findings(root):
    """Return {(method, route, param, location): key} from production controllers."""
    base = Path(root) / MAIN
    merged = {}
    if not base.is_dir():
        return merged
    for path in sorted(base.rglob("*Controller.java")):
        text = path.read_text(errors="ignore")
        class_match = CLASS_NAME.search(text)
        class_name = class_match.group(1) if class_match else path.stem
        prefix = ""
        for match in MAPPING.finditer(text):
            probe = match.end()
            while probe < len(text) and text[probe].isspace():
                probe += 1
            if probe < len(text) and text[probe] == "(":
                argument, end = _parenthesized(text, probe)
            else:
                # Bare @GetMapping with no argument list.
                argument, end = "", match.end() - 1
            if match.group(1) == "Request":
                prefix = _route_path(argument)
                continue
            method_name, params = _method_signature(text, end + 1)
            route = _join(prefix, _route_path(argument))
            http_method = match.group(1).upper()
            bindings = []
            for part in _split_params(params):
                binding = _param_binding(part)
                if binding is not None and binding[1]:
                    bindings.append(binding)
            for template in re.findall(r"\{(\w+)", route):
                if all(name != template for _, name in bindings):
                    bindings.append(("path", template))
            for location, param in bindings:
                rule = rule_for(param, location, route)
                if rule is not None:
                    key = f"{http_method} {route} :: {param} :: {class_name}.{method_name}"
                    merged[(rule, http_method, route, param)] = key
    return merged


def openapi_findings(root):
    """Return {(method, route, param, location)} from the published contract."""
    path = Path(root) / CONTRACT
    if not path.is_file():
        return set()
    found = set()
    route = ""
    method = ""
    pending = {}
    for line in path.read_text(errors="ignore").splitlines():
        stripped = line.lstrip()
        indent = len(line) - len(stripped)
        if indent == 2 and stripped.startswith("/"):
            route = stripped.split(":")[0].strip()
            method = ""
        elif indent == 4 and stripped.split(":")[0] in HTTP_METHODS:
            method = HTTP_METHODS[stripped.split(":")[0]]
        elif indent == 8 and stripped.startswith("- name:"):
            pending = {"name": stripped.split(":", 1)[1].strip().strip("'\"")}
        elif indent == 10 and stripped.startswith("in:") and pending:
            pending["in"] = stripped.split(":", 1)[1].strip()
            location = "query" if pending.get("in") == "query" else "path"
            if method and route:
                found.add((method, route, pending["name"], location))
            pending = {}
    return found


def findings(root):
    """Return {rule: sorted list of stable keys} for the repository at root."""
    root = Path(root)
    merged = dict(java_findings(root))
    for http_method, route, param, location in sorted(openapi_findings(root)):
        rule = rule_for(param, location, route)
        if rule is None:
            continue
        key = f"{http_method} {route} :: {param} :: OpenApi"
        merged.setdefault((rule, http_method, route, param), key)
    found = {rule: set() for rule in RULES}
    for (rule, _, _, _), key in merged.items():
        found[rule].add(key)
    return {rule: sorted(keys) for rule, keys in found.items()}


def load_baseline(root):
    """Load the baseline, or None when missing/malformed (bad input)."""
    path = Path(root) / BASELINE
    if not path.is_file():
        return None
    try:
        data = json.loads(path.read_text())
    except (OSError, ValueError):
        return None
    if not isinstance(data, dict):
        return None
    baseline = {}
    for rule in RULES:
        entries = data.get(rule, [])
        if not isinstance(entries, list) or not all(isinstance(e, str) for e in entries):
            return None
        baseline[rule] = list(entries)
    return baseline


def compare(current, baseline):
    """Return (new findings, stale baseline lines) as lists of (rule, key)."""
    new, stale = [], []
    for rule in RULES:
        allowed = set(baseline[rule])
        new += [(rule, key) for key in current[rule] if key not in allowed]
        stale += [(rule, key) for key in baseline[rule] if key not in set(current[rule])]
    return new, stale


ADVICE = {
    "demographic-url-param": "move the value into a POST body; URLs are retained by proxies and browser history (WEB-02)",
    "patient-id-query-param": "carry the patient id in a POST body, as the patient search command does",
    "patient-id-path-param": "carry the patient id in a POST body, or record the accepted exception in the baseline with an owner task",
}


def main(argv=None, root=ROOT):
    args = sys.argv[1:] if argv is None else argv
    root = Path(root)
    if not (root / MAIN).is_dir() or not (root / CONTRACT).is_file():
        print(f"url-phi: scan roots missing under {root}", file=sys.stderr)
        return 2
    current = findings(root)
    if "--write-baseline" in args:
        (root / BASELINE).write_text(json.dumps(current, indent=2, sort_keys=True) + "\n")
        print(f"wrote {BASELINE}: " + ", ".join(f"{r}={len(current[r])}" for r in RULES))
        return 0
    baseline = load_baseline(root)
    if baseline is None:
        print(f"url-phi: missing or malformed baseline {BASELINE}", file=sys.stderr)
        return 2
    new, stale = compare(current, baseline)
    for rule, key in stale:
        print(f"note: {rule}: {key} is fixed; delete it from {BASELINE}", file=sys.stderr)
    for rule, key in new:
        print(f"FAIL {rule}: {key}\n     {ADVICE[rule]}", file=sys.stderr)
    if "--fail-on-stale" in args and stale:
        return 1
    return 1 if new else 0


if __name__ == "__main__":
    sys.exit(main())
