"""The release app-image smoke must give its ephemeral container an auth mode.

Since FU-1777-01 removed the image's baked synthetic-auth profile (IAM-01),
the API fails closed at startup when no OIDC configuration is supplied, so
the smoke container in ``release-app-image.yml`` never answers. The fix is
scoped to that one loopback ``docker run``: it passes
``AUREVIA_PROFILE=synthetic-auth`` (which ``infra/app/start.sh`` maps to
``SPRING_PROFILES_ACTIVE``) plus the test-only
``AUREVIA_ALLOW_SYNTHETIC_AUTH=true`` opt-in that
``SecurityConfiguration`` requires. Neither value may be baked into the
published image (``Dockerfile.app``) or entrypoint (``infra/app/start.sh``):
the same image is published as ``:latest``.
"""
import re
import unittest

import yaml

from helpers import ROOT

WORKFLOW = ROOT / ".github/workflows/release-app-image.yml"
DOCKERFILE = ROOT / "Dockerfile.app"
ENTRYPOINT = ROOT / "infra/app/start.sh"

def smoke_step_run():
    """Return the ``run:`` script of the build job's smoke step."""
    document = yaml.safe_load(WORKFLOW.read_text(encoding="utf-8"))
    steps = document["jobs"]["build"]["steps"]
    step = next(item for item in steps if item.get("name") == "Smoke-test the image")
    return step["run"]


def docker_run_line():
    """Return the single ``docker run`` line of the smoke step."""
    lines = [line for line in smoke_step_run().splitlines() if "docker run" in line]
    if len(lines) != 1:
        raise AssertionError(f"expected one docker run line, found {len(lines)}: {lines!r}")
    return lines[0]


def env_assignments(node):
    """Yield every ``env:`` mapping value in a parsed workflow tree."""
    if isinstance(node, dict):
        for key, value in node.items():
            if key == "env" and isinstance(value, dict):
                yield from value.items()
            else:
                yield from env_assignments(value)
    elif isinstance(node, list):
        for item in node:
            yield from env_assignments(item)


class ReleaseAppSmokeAuthTest(unittest.TestCase):
    def test_smoke_container_gets_synthetic_auth_opt_in_on_docker_run(self):
        line = docker_run_line()
        # Both assignments must reach the container itself, before the image
        # name, so they are part of the docker run and not shell exports.
        # Token boundaries matter: the profile must be exactly
        # synthetic-auth (never combined with production), and no dummy
        # AUREVIA_OIDC_* may ride along, because a non-blank issuer-uri makes
        # Spring Boot fetch OIDC discovery even under synthetic-auth.
        prefix, _, _ = line.partition("aurevia-app:test")
        self.assertRegex(prefix, r"-e AUREVIA_PROFILE=synthetic-auth(?=\s|$)")
        self.assertRegex(prefix, r"-e AUREVIA_ALLOW_SYNTHETIC_AUTH=true(?=\s|$)")
        self.assertNotIn("AUREVIA_OIDC", prefix)

    def test_smoke_container_stays_loopback_only_with_tmpfs(self):
        line = docker_run_line()
        self.assertIn("-p 127.0.0.1:3000:3000", line)
        self.assertIn("-p 127.0.0.1:8080:8080", line)
        self.assertIn("--tmpfs /pgdata", line)

    def test_opt_in_is_not_a_workflow_or_job_env_value(self):
        document = yaml.safe_load(WORKFLOW.read_text(encoding="utf-8"))
        for key, value in env_assignments(document):
            self.assertNotEqual(key, "AUREVIA_ALLOW_SYNTHETIC_AUTH", f"env value: {value}")
            self.assertNotEqual(key, "AUREVIA_PROFILE", f"env value: {value}")

    def test_image_and_entrypoint_do_not_bake_the_opt_in(self):
        dockerfile = DOCKERFILE.read_text(encoding="utf-8")
        self.assertIsNone(
            re.search(r"AUREVIA_PROFILE\s*=\s*synthetic-auth", dockerfile),
            "Dockerfile.app bakes the synthetic-auth profile",
        )
        self.assertNotIn("AUREVIA_ALLOW_SYNTHETIC_AUTH", dockerfile)

        entrypoint = ENTRYPOINT.read_text(encoding="utf-8")
        self.assertNotIn(":-synthetic-auth", entrypoint)
        self.assertNotIn("AUREVIA_PROFILE=synthetic-auth", entrypoint)
        self.assertIsNone(
            re.search(r"AUREVIA_ALLOW_SYNTHETIC_AUTH\s*=\s*true", entrypoint),
            "entrypoint assigns the synthetic-auth opt-in",
        )
        # The entrypoint keeps forwarding the caller-supplied profile; the
        # effective-profile warning comparison is not an assignment.
        self.assertIn('effective_profile="${AUREVIA_PROFILE:-}"', entrypoint)
        self.assertIn('SPRING_PROFILES_ACTIVE="$effective_profile"', entrypoint)


if __name__ == "__main__":
    unittest.main()
