"""The Python tooling bootstrap must survive a transient apt mirror failure.

An apt mirror returned ``select (11): Resource temporarily unavailable`` while
fetching python3-coverage, which turned one Swarm integrator run red even though
the same action succeeded before and after. These tests execute the composite
action's provisioning step with synthetic apt and sleep stubs, so retries,
backoff and fail-closed behaviour are proven without sudo, network or a real
runner. The venv step stays separate and unchanged: a failed install must never
write GITHUB_PATH.
"""
import os
import subprocess
import tempfile
import unittest
from pathlib import Path

import yaml

from helpers import ROOT

ACTION = ROOT / ".github" / "actions" / "setup-tooling-python" / "action.yml"

APT_STUB = """#!/usr/bin/env bash
set -u
n=$(cat "$APT_COUNT_FILE" 2>/dev/null || printf '0')
n=$((n + 1))
printf '%s\\n' "$n" > "$APT_COUNT_FILE"
printf '%s %s\\n' "$n" "$*" >> "$APT_LOG"
line=$(sed -n "${n}p" "$APT_PLAN")
code=${line%%|*}
message=${line#*|}
if [ -n "$line" ] && [ "$code" -ne 0 ]; then
  printf '%s\\n' "$message" >&2
  exit "$code"
fi
if [ -z "$line" ]; then
  printf 'Could not wait for server fd\\n' >&2
  exit 100
fi
exit 0
"""

SUDO_STUB = """#!/usr/bin/env bash
exec "$@"
"""

SLEEP_STUB = """#!/usr/bin/env bash
printf '%s\\n' "$*" >> "$SLEEP_LOG"
"""

FAIL_LINE = "100|Could not wait for server fd - select (11): Resource temporarily unavailable"
OK_LINE = "0|ok"


def action_steps():
    """Load the composite action's steps from its YAML definition."""
    document = yaml.safe_load(ACTION.read_text())
    assert document["runs"]["using"] == "composite"
    return document["runs"]["steps"]


def step_run(step):
    """Return a step's shell body as text."""
    return step.get("run", "")


def find_step(needle):
    """Return the first step whose shell body contains ``needle``."""
    return next(step for step in action_steps() if needle in step_run(step))


class SetupToolingPythonActionTest(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.directory = Path(self.temp.name)
        self.bin = self.directory / "bin"
        self.bin.mkdir()
        for name, body in (("sudo", SUDO_STUB), ("apt-get", APT_STUB), ("sleep", SLEEP_STUB)):
            path = self.bin / name
            path.write_text(body)
            path.chmod(0o755)
        self.plan = self.directory / "apt-plan.txt"
        self.count = self.directory / "apt-count.txt"
        self.calls = self.directory / "apt-calls.txt"
        self.sleeps = self.directory / "sleep-calls.txt"
        self.github_path = self.directory / "github-path.txt"

    def run_provisioning(self, plan_lines):
        """Execute the provisioning step with stubs; return its completed process."""
        self.plan.write_text("\n".join(plan_lines) + "\n")
        self.count.write_text("0\n")
        self.calls.write_text("")
        self.sleeps.write_text("")
        self.github_path.write_text("")
        env = dict(os.environ)
        env.update({
            "PATH": f"{self.bin}{os.pathsep}{env.get('PATH', '')}",
            "APT_PLAN": str(self.plan),
            "APT_COUNT_FILE": str(self.count),
            "APT_LOG": str(self.calls),
            "SLEEP_LOG": str(self.sleeps),
            "GITHUB_PATH": str(self.github_path),
            "RUNNER_TEMP": str(self.directory),
        })
        return subprocess.run(
            ["bash", "--noprofile", "--norc", "-e", "-o", "pipefail", "-c",
             step_run(find_step("apt-get"))],
            cwd=ROOT, env=env, capture_output=True, text=True, timeout=30,
            check=False,
        )

    def apt_calls(self):
        """Return the stubbed apt invocations, one argv per line."""
        return self.calls.read_text().splitlines()

    def sleep_calls(self):
        """Return the stubbed backoff delays, one per line."""
        return self.sleeps.read_text().splitlines()

    def test_apt_and_venv_are_separate_steps_in_order(self):
        steps = action_steps()
        self.assertEqual(len(steps), 2)
        bodies = [step_run(step) for step in steps]
        self.assertIn("apt-get", bodies[0])
        self.assertIn("-m venv", bodies[1])
        self.assertNotIn("apt-get", bodies[1])
        # GitHub skips a step after a failed one by default. Assert that the
        # manifest keeps that default: a failed install must never reach the
        # step that writes GITHUB_PATH.
        self.assertNotIn("continue-on-error", steps[0])
        self.assertNotIn("continue-on-error", steps[1])
        self.assertNotIn("if", steps[1])

    def test_first_attempt_success_does_not_retry_or_backoff(self):
        result = self.run_provisioning([OK_LINE, OK_LINE])
        self.assertEqual(result.returncode, 0, result.stderr)
        # Pin the privileged apt contract: dropping one package here would
        # reintroduce the missing-coverage failure this fix is about.
        self.assertEqual(self.apt_calls(), [
            "1 update -qq",
            "2 install -y -qq python3-yaml python3-venv python3-coverage",
        ])
        self.assertEqual(self.sleep_calls(), [])
        self.assertNotIn("attempt", result.stderr)
        self.assertEqual(self.github_path.read_text(), "")

    def test_update_failure_is_retried_and_then_succeeds(self):
        result = self.run_provisioning([FAIL_LINE, OK_LINE, OK_LINE])
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertEqual(len(self.apt_calls()), 3)
        self.assertEqual(self.sleep_calls(), ["10"])
        self.assertIn("apt install attempt 1 failed; retrying", result.stderr)

    def test_install_failure_is_retried_and_then_succeeds(self):
        result = self.run_provisioning([OK_LINE, FAIL_LINE, OK_LINE, OK_LINE])
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertEqual(len(self.apt_calls()), 4)
        self.assertEqual(self.sleep_calls(), ["10"])
        self.assertIn("apt install attempt 1 failed; retrying", result.stderr)

    def test_backoff_is_bounded_and_increasing(self):
        plan = [OK_LINE, FAIL_LINE, OK_LINE, FAIL_LINE, OK_LINE, OK_LINE]
        result = self.run_provisioning(plan)
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertEqual(len(self.apt_calls()), 6)
        self.assertEqual(self.sleep_calls(), ["10", "20"])
        self.assertIn("apt install attempt 2 failed; retrying", result.stderr)

    def test_exhausted_retries_fail_closed_without_path_side_effect(self):
        # Each attempt runs update successfully and fails the install, so the
        # exhausted path proves all three installs were attempted. Only step 1
        # runs here; the guarantee that step 2 never writes GITHUB_PATH on
        # failure is enforced by the step-order and YAML-key assertions above.
        result = self.run_provisioning([OK_LINE, FAIL_LINE] * 4)
        self.assertNotEqual(result.returncode, 0)
        self.assertEqual(len(self.apt_calls()), 6)
        self.assertEqual(self.sleep_calls(), ["10", "20"])
        self.assertIn("::error::apt provisioning failed after 3 attempts", result.stderr)
        self.assertEqual(self.github_path.read_text(), "")
        self.assertFalse((self.directory / "aurevia-tooling-python").exists())

    def test_venv_and_github_path_contract_is_unchanged(self):
        body = step_run(find_step("-m venv"))
        self.assertIn("$RUNNER_TEMP/aurevia-tooling-python", body)
        self.assertIn("/usr/bin/python3 -m venv --without-pip --system-site-packages", body)
        self.assertIn("import yaml", body)
        self.assertIn("import coverage", body)
        self.assertIn('echo "$tooling_env/bin" >> "$GITHUB_PATH"', body)

    def test_retry_step_is_valid_bash_and_has_no_suppression(self):
        for step in action_steps():
            syntax = subprocess.run(["bash", "-n"], input=step_run(step), text=True,
                                    capture_output=True, check=False)
            self.assertEqual(syntax.returncode, 0, syntax.stderr)
        body = step_run(find_step("apt-get"))
        self.assertIn("for attempt in 1 2 3", body)
        self.assertNotIn("|| true", body)
        self.assertNotIn("continue-on-error", body)


if __name__ == "__main__":
    unittest.main()
