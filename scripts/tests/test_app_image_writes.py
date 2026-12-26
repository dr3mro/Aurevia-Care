"""Writes from the staff web must work in the local application image.

The image must give the staff web a CSRF cookie in the synthetic profile only, and tell
the API which port the browser used.

The staff web refuses to send any write without a readable ``XSRF-TOKEN`` cookie. The
API issues it at a real sign-in; the ``synthetic-auth`` profile has none, so every
patient search and registration failed in the browser without reaching the API.
"""
import re
import subprocess
import tempfile
import unittest
from pathlib import Path

from helpers import ROOT

START = ROOT / "infra/app/start.sh"
NGINX = ROOT / "infra/app/nginx.conf"


class AppImageWritesTest(unittest.TestCase):
    def cookie_conf(self, profile, stale=False):
        """Run the checked-in block for one profile and return the written file, or None."""
        text = START.read_text(encoding="utf-8")
        block = text.split("# CSRF-COOKIE-BEGIN", 1)[1].split("# CSRF-COOKIE-END", 1)[0]
        with tempfile.TemporaryDirectory() as tmp:
            conf = Path(tmp) / "csrf.conf"
            if stale:
                conf.write_text("old", encoding="utf-8")
            subprocess.run(["bash", "-euo", "pipefail", "-c", block], check=True,
                           env={"PATH": "/usr/bin:/bin", "effective_profile": profile,
                                "CSRF_CONF": str(conf)})
            return conf.read_text(encoding="utf-8") if conf.exists() else None

    def test_synthetic_profile_gets_a_fresh_readable_cookie(self):
        first, second = (self.cookie_conf("synthetic-auth") for _ in range(2))
        self.assertRegex(first, re.compile(
            r'\Aadd_header Set-Cookie "XSRF-TOKEN=[0-9a-f]{32}; Path=/; SameSite=Strict";\n\Z'))
        # HttpOnly would hide the cookie from the code that has to read it.
        self.assertNotIn("HttpOnly", first)
        self.assertNotEqual(first, second)

    def test_other_profiles_get_no_cookie_and_lose_a_stale_one(self):
        for profile in ("", "production", "synthetic-auth,production"):
            with self.subTest(profile=profile):
                self.assertIsNone(self.cookie_conf(profile, stale=True))

    def test_nginx_includes_the_file_only_for_the_staff_web(self):
        text = NGINX.read_text(encoding="utf-8")
        include = "include /tmp/aurevia-synthetic-csrf*.conf;"
        self.assertEqual(text.count(include), 1)
        self.assertIn(include, text.split("location / {", 1)[1])
        self.assertIn("/tmp/aurevia-synthetic-csrf.conf", START.read_text(encoding="utf-8"))
        self.assertNotIn("XSRF-TOKEN", text)

    def test_the_api_learns_the_port_the_browser_used(self):
        """Without it the API treats the staff web's own writes as cross-origin (403)."""
        text = NGINX.read_text(encoding="utf-8")
        api = text.split("location /api/ {", 1)[1].split("}", 1)[0]
        self.assertIn("proxy_set_header X-Forwarded-Port $browser_port;", api)
        port = re.compile(re.search(r'"~(.+)" \$port_in_host;', text).group(1)
                          .replace("(?<", "(?P<"))
        self.assertEqual(port.search("localhost:3100").group("port_in_host"), "3100")
        self.assertIsNone(port.search("localhost"))


if __name__ == "__main__":
    unittest.main()
