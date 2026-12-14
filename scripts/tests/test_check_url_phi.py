import json
import shutil
import tempfile
import unittest
from pathlib import Path

from helpers import load

urlphi = load("check-url-phi")
PKG = "apps/api/src/main/java/com/x"


def controller(class_prefix, method_text, class_name="ThingController"):
    return (
        "package com.x;\n"
        "@RestController\n"
        f'@RequestMapping("{class_prefix}")\n'
        f"public class {class_name} {{\n{method_text}\n}}\n"
    )


class CheckUrlPhiTests(unittest.TestCase):
    def setUp(self):
        self.root = Path(tempfile.mkdtemp())
        self.addCleanup(lambda: shutil.rmtree(self.root))
        (self.root / "scripts").mkdir(parents=True)
        (self.root / "apps/api/src/main/java").mkdir(parents=True)
        (self.root / "contracts").mkdir(parents=True)
        (self.root / "contracts/openapi.yaml").write_text("openapi: 3.0.0\npaths: {}\n")
        self.write_baseline()

    def write_baseline(self, **rules):
        payload = {rule: rules.get(rule, []) for rule in urlphi.RULES}
        (self.root / "scripts/url-phi-baseline.json").write_text(json.dumps(payload))

    def java(self, name, body):
        path = self.root / PKG / f"{name}.java"
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(body)

    def contract(self, body):
        (self.root / "contracts/openapi.yaml").write_text(body)

    def run_gate(self, *args):
        return urlphi.main(list(args), root=self.root)

    def keys(self, rule):
        return urlphi.findings(self.root)[rule]

    def test_clean_tree_passes(self):
        self.java(
            "ThingController",
            controller(
                "/api/v1/things",
                '@PostMapping("/search") public Object search(@RequestBody ThingRequest request) { return null; }',
            ),
        )
        self.assertEqual(self.run_gate(), 0)

    def test_body_carried_patient_id_is_not_flagged(self):
        self.java(
            "ThingController",
            controller(
                "/api/v1/things",
                '@PostMapping("/search") public Object search(@RequestBody ThingRequest request) { return null; }'
                + "\npublic record ThingRequest(String patientId, String name) {}",
            ),
        )
        self.assertEqual(self.run_gate(), 0)

    def test_name_on_a_patient_route_is_demographic(self):
        self.java(
            "PatientController",
            controller(
                "/api/v1/patients",
                '@GetMapping public Object search(@RequestParam String name) { return null; }',
                "PatientController",
            ),
        )
        self.assertEqual(
            self.keys("demographic-url-param"),
            ["GET /api/v1/patients :: name :: PatientController.search"],
        )
        self.assertEqual(self.run_gate(), 1)

    def test_name_on_a_non_patient_route_is_allowed(self):
        self.java(
            "FacilityController",
            controller(
                "/api/v1/facilities",
                '@GetMapping public Object search(@RequestParam String name) { return null; }',
                "FacilityController",
            ),
        )
        self.assertEqual(self.run_gate(), 0)

    def test_mrn_query_parameter_is_demographic(self):
        self.java(
            "ThingController",
            controller(
                "/api/v1/things",
                '@GetMapping public Object read(@RequestParam String mrn) { return null; }',
            ),
        )
        self.assertEqual(len(self.keys("demographic-url-param")), 1)
        self.assertEqual(self.run_gate(), 1)

    def test_patient_id_query_camel_and_snake_spellings(self):
        self.java(
            "ThingController",
            controller(
                "/api/v1/things",
                '@GetMapping("/a") public Object a(@RequestParam String patientId) { return null; }\n'
                '@GetMapping("/b") public Object b(@RequestParam("patient_id") String patient) { return null; }',
            ),
        )
        keys = self.keys("patient-id-query-param")
        self.assertEqual(len(keys), 2)
        self.assertEqual(self.run_gate(), 1)

    def test_patient_id_path_template_and_binding_dedupe_to_one_key(self):
        self.java(
            "ChartController",
            controller(
                "/api/v1/chart/patients",
                '@GetMapping("/{patientId}/entries") public Object entries(@PathVariable String patientId) { return null; }',
                "ChartController",
            ),
        )
        self.assertEqual(
            self.keys("patient-id-path-param"),
            ["GET /api/v1/chart/patients/{patientId}/entries :: patientId :: ChartController.entries"],
        )

    def test_bare_mapping_and_multiline_required_false_signature(self):
        self.java(
            "ApptController",
            controller(
                "/api/v1/appts",
                "@GetMapping\n"
                "public Object list(@RequestParam String patientId) { return null; }\n"
                '@GetMapping("/invoices")\n'
                "public Object invoices(\n"
                "        @RequestParam(required = false) String patientId) { return null; }",
                "ApptController",
            ),
        )
        keys = self.keys("patient-id-query-param")
        self.assertEqual(len(keys), 2)
        self.assertTrue(any("ApptController.list" in k for k in keys))
        self.assertTrue(any("ApptController.invoices" in k for k in keys))

    def test_method_annotation_with_arguments_is_skipped_for_the_name(self):
        self.java(
            "ThingController",
            controller(
                "/api/v1/things",
                '@GetMapping("/a") @PreAuthorize("hasRole(\'nurse\')") '
                "public Object byId(@RequestParam String patientId) { return null; }",
            ),
        )
        self.assertEqual(
            self.keys("patient-id-query-param"),
            ["GET /api/v1/things/a :: patientId :: ThingController.byId"],
        )

    def test_named_mapping_path_is_joined(self):
        self.java(
            "ThingController",
            controller(
                "/api/v1/things",
                '@GetMapping(path = "/named") public Object named(@RequestParam String patientId) { return null; }',
            ),
        )
        self.assertEqual(
            self.keys("patient-id-query-param"),
            ["GET /api/v1/things/named :: patientId :: ThingController.named"],
        )

    def test_openapi_only_parameter_is_flagged(self):
        self.contract(
            "openapi: 3.0.0\n"
            "paths:\n"
            "  /api/v1/patients:\n"
            "    get:\n"
            "      parameters:\n"
            "        - name: patientId\n"
            "          in: query\n"
            "        - name: name\n"
            "          in: query\n"
        )
        self.assertEqual(
            self.keys("patient-id-query-param"),
            ["GET /api/v1/patients :: patientId :: OpenApi"],
        )
        self.assertEqual(
            self.keys("demographic-url-param"),
            ["GET /api/v1/patients :: name :: OpenApi"],
        )
        self.assertEqual(self.run_gate(), 1)

    def test_openapi_and_java_findings_merge_to_one_key(self):
        self.java(
            "ThingController",
            controller(
                "/api/v1/things",
                '@GetMapping public Object list(@RequestParam String patientId) { return null; }',
            ),
        )
        self.contract(
            "openapi: 3.0.0\n"
            "paths:\n"
            "  /api/v1/things:\n"
            "    get:\n"
            "      parameters:\n"
            "        - name: patientId\n"
            "          in: query\n"
        )
        self.assertEqual(
            self.keys("patient-id-query-param"),
            ["GET /api/v1/things :: patientId :: ThingController.list"],
        )

    def test_baseline_tolerates_known_findings_and_stale_lines_note(self):
        self.java(
            "ThingController",
            controller(
                "/api/v1/things",
                '@GetMapping public Object list(@RequestParam String patientId) { return null; }',
            ),
        )
        self.write_baseline(**{
            "patient-id-query-param": [
                "GET /api/v1/things :: patientId :: ThingController.list",
                "GET /api/v1/gone :: patientId :: ThingController.gone",
            ]
        })
        self.assertEqual(self.run_gate(), 0)
        self.assertEqual(self.run_gate("--fail-on-stale"), 1)

    def test_write_baseline_regenerates_from_findings(self):
        self.java(
            "ThingController",
            controller(
                "/api/v1/things",
                '@GetMapping public Object list(@RequestParam String patientId) { return null; }',
            ),
        )
        self.assertEqual(self.run_gate("--write-baseline"), 0)
        written = json.loads((self.root / "scripts/url-phi-baseline.json").read_text())
        self.assertEqual(
            written["patient-id-query-param"],
            ["GET /api/v1/things :: patientId :: ThingController.list"],
        )
        self.assertEqual(self.run_gate(), 0)

    def test_missing_baseline_is_bad_input(self):
        (self.root / "scripts/url-phi-baseline.json").unlink()
        self.assertEqual(self.run_gate(), 2)

    def test_malformed_baseline_is_bad_input(self):
        (self.root / "scripts/url-phi-baseline.json").write_text("{not json")
        self.assertEqual(self.run_gate(), 2)
        (self.root / "scripts/url-phi-baseline.json").write_text("[1, 2]")
        self.assertEqual(self.run_gate(), 2)
        (self.root / "scripts/url-phi-baseline.json").write_text(
            json.dumps({"patient-id-query-param": "oops"})
        )
        self.assertEqual(self.run_gate(), 2)
        (self.root / "scripts/url-phi-baseline.json").write_text(
            json.dumps({"patient-id-query-param": [1]})
        )
        self.assertEqual(self.run_gate(), 2)

    def test_missing_scan_roots_are_bad_input(self):
        (self.root / "contracts/openapi.yaml").unlink()
        self.assertEqual(self.run_gate(), 2)

    def test_class_name_falls_back_to_file_stem(self):
        self.java(
            "OddController",
            "package com.x;\n"
            '@RestController @RequestMapping("/api/v1/odd") class OddController {\n'
            '@GetMapping public Object list(@RequestParam String patientId) { return null; }\n}\n',
        )
        self.assertEqual(
            self.keys("patient-id-query-param"),
            ["GET /api/v1/odd :: patientId :: OddController.list"],
        )


if __name__ == "__main__":
    unittest.main()
