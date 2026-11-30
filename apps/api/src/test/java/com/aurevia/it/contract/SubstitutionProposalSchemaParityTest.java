package com.aurevia.it.contract;

import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.io.IOException;
import java.lang.reflect.RecordComponent;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.List;
import java.util.Map;

import org.junit.jupiter.api.Test;
import org.yaml.snakeyaml.Yaml;

import com.aurevia.pharmacyflow.substitution.SubstitutionContract;

/**
 * Parity gate between {@link com.aurevia.pharmacyflow.substitution.SubstitutionContract.Proposal}
 * and the {@code SubstitutionProposal} schema published in {@code contracts/openapi.yaml}.
 *
 * <p>The Java record is the authoritative serialized shape of a proposal: every record
 * component must appear as a key in the OpenAPI {@code SubstitutionProposal.properties}
 * mapping. Route parity only compares paths and methods, so an additive or renamed Java
 * field can otherwise drift invisibly past {@code gen:api:check}; this test closes that
 * gap by reflecting the record components instead of hard-coding their names.</p>
 *
 * <p>The failure-mode tests below exercise each branch of {@link #assertParity(Map)} so a
 * regression in the gate itself cannot be hidden by the committed contract.</p>
 */
class SubstitutionProposalSchemaParityTest {

    private static final String SCHEMA_NAME = "SubstitutionProposal";

    @Test
    void committedContractDeclaresEveryProposalComponent() throws IOException {
        Map<?, ?> contract = parse(Files.readString(locateContract()));
        assertParity(contract);
    }

    @Test
    void aSchemaMissingOneProposalComponentFailsParity() {
        Map<?, ?> contract = parse("""
                openapi: 3.0.3
                components:
                  schemas:
                    SubstitutionProposal:
                      type: object
                      properties:
                        id: { type: string }
                        organizationId: { type: string }
                """);
        AssertionError error = assertThrows(AssertionError.class, () -> assertParity(contract));
        assertTrue(error.getMessage() != null
                        && error.getMessage().contains("SubstitutionProposal is missing property"),
                () -> "expected a missing-property violation but got " + error.getMessage());
        assertTrue(error.getMessage().contains("prescriptionId"),
                () -> "expected the violation to name the first missing property 'prescriptionId' but got "
                        + error.getMessage());
    }

    @Test
    void aMissingSubstitutionProposalSchemaFailsParity() {
        Map<?, ?> contract = parse("""
                openapi: 3.0.3
                components:
                  schemas:
                    Error:
                      type: object
                      properties:
                        code: { type: string }
                """);
        AssertionError error = assertThrows(AssertionError.class, () -> assertParity(contract));
        assertTrue(error.getMessage() != null
                        && error.getMessage().contains("components.schemas." + SCHEMA_NAME + " is missing"),
                () -> "expected a missing-schema violation naming " + SCHEMA_NAME + " but got "
                        + error.getMessage());
    }

    @Test
    void anEmptyPropertiesMapFailsParity() {
        Map<?, ?> contract = parse("""
                openapi: 3.0.3
                components:
                  schemas:
                    SubstitutionProposal:
                      type: object
                      properties: {}
                """);
        AssertionError error = assertThrows(AssertionError.class, () -> assertParity(contract));
        assertTrue(error.getMessage() != null
                        && error.getMessage().contains("declares an empty properties map"),
                () -> "expected an empty-properties violation but got " + error.getMessage());
    }

    @Test
    void aSchemaWithoutPropertiesFailsParity() {
        Map<?, ?> contract = parse("""
                openapi: 3.0.3
                components:
                  schemas:
                    SubstitutionProposal:
                      type: object
                """);
        AssertionError error = assertThrows(AssertionError.class, () -> assertParity(contract));
        assertTrue(error.getMessage() != null
                        && error.getMessage().contains("has no properties"),
                () -> "expected a no-properties violation but got " + error.getMessage());
    }

    @Test
    void aSchemaWithNonMapPropertiesFailsParity() {
        Map<?, ?> contract = parse("""
                openapi: 3.0.3
                components:
                  schemas:
                    SubstitutionProposal:
                      type: object
                      properties: 42
                """);
        AssertionError error = assertThrows(AssertionError.class, () -> assertParity(contract));
        assertTrue(error.getMessage() != null
                        && error.getMessage().contains("has no properties"),
                () -> "expected a no-properties violation but got " + error.getMessage());
    }

    @Test
    void aContractWithoutComponentsFailsParity() {
        Map<?, ?> contract = parse("""
                openapi: 3.0.3
                """);
        AssertionError error = assertThrows(AssertionError.class, () -> assertParity(contract));
        assertTrue(error.getMessage() != null
                        && error.getMessage().contains("components.schemas." + SCHEMA_NAME + " is missing"),
                () -> "expected a missing-schema violation but got " + error.getMessage());
    }

    @Test
    void aContractWithEmptyComponentsFailsParity() {
        Map<?, ?> contract = parse("""
                openapi: 3.0.3
                components: {}
                """);
        AssertionError error = assertThrows(AssertionError.class, () -> assertParity(contract));
        assertTrue(error.getMessage() != null
                        && error.getMessage().contains("components.schemas." + SCHEMA_NAME + " is missing"),
                () -> "expected a missing-schema violation but got " + error.getMessage());
    }

    @Test
    void aContractWithNonMapComponentsFailsParity() {
        Map<?, ?> contract = parse("""
                openapi: 3.0.3
                components: 42
                """);
        AssertionError error = assertThrows(AssertionError.class, () -> assertParity(contract));
        assertTrue(error.getMessage() != null
                        && error.getMessage().contains("components.schemas." + SCHEMA_NAME + " is missing"),
                () -> "expected a missing-schema violation but got " + error.getMessage());
    }

    @Test
    void aContractWithNonMapSchemasFailsParity() {
        Map<?, ?> contract = parse("""
                openapi: 3.0.3
                components:
                  schemas: 42
                """);
        AssertionError error = assertThrows(AssertionError.class, () -> assertParity(contract));
        assertTrue(error.getMessage() != null
                        && error.getMessage().contains("components.schemas." + SCHEMA_NAME + " is missing"),
                () -> "expected a missing-schema violation but got " + error.getMessage());
    }

    @Test
    void aNonMappingContractFailsParity() {
        AssertionError error = assertThrows(AssertionError.class, () -> parse("42"));
        assertTrue(error.getMessage() != null
                        && error.getMessage().contains("contract fixture must be a YAML mapping"),
                () -> "expected a non-mapping violation but got " + error.getMessage());
    }

    private static void assertParity(Map<?, ?> contract) {
        Map<?, ?> properties = schemaProperties(contract, SCHEMA_NAME);
        for (RecordComponent component : SubstitutionContract.Proposal.class.getRecordComponents()) {
            String name = component.getName();
            assertTrue(properties.containsKey(name),
                    () -> "SubstitutionProposal is missing property '" + name
                            + "' declared by SubstitutionContract.Proposal");
        }
    }

    private static Map<?, ?> schemaProperties(Map<?, ?> contract, String schemaName) {
        Map<?, ?> schemas = componentSection(contract, "schemas");
        Object schema = schemas.get(schemaName);
        Map<?, ?> schemaMap = asMap(schema);
        assertTrue(schemaMap != null,
                () -> "components.schemas." + schemaName + " is missing");
        Object properties = schemaMap.get("properties");
        Map<?, ?> propertyMap = asMap(properties);
        assertTrue(propertyMap != null,
                () -> schemaName + " has no properties");
        assertTrue(!propertyMap.isEmpty(),
                () -> schemaName + " declares an empty properties map");
        return propertyMap;
    }

    private static Map<?, ?> componentSection(Map<?, ?> contract, String kind) {
        Object components = contract.get("components");
        if (components instanceof Map<?, ?> componentMap) {
            Object section = componentMap.get(kind);
            Map<?, ?> mapped = asMap(section);
            if (mapped != null) {
                return mapped;
            }
        }
        return Map.of();
    }

    private static Map<?, ?> asMap(Object value) {
        if (value instanceof Map<?, ?> mapping) {
            return mapping;
        }
        return null;
    }

    private static Map<?, ?> parse(String yaml) {
        Object parsed = new Yaml().load(yaml);
        Map<?, ?> mapping = asMap(parsed);
        assertTrue(mapping != null, "contract fixture must be a YAML mapping");
        return mapping;
    }

    /**
     * Locate the authoritative contract whatever directory Maven was invoked from:
     * Surefire uses the module basedir, but some tooling starts at the repository root.
     *
     * @return path of {@code contracts/openapi.yaml}
     */
    static Path locateContract() {
        for (String candidate : List.of("../../contracts/openapi.yaml", "contracts/openapi.yaml",
                "../contracts/openapi.yaml")) {
            Path path = Path.of(candidate);
            if (Files.isRegularFile(path)) {
                return path;
            }
        }
        String basedir = System.getProperty("basedir");
        if (basedir != null) {
            Path path = Path.of(basedir).resolve("../contracts/openapi.yaml").normalize();
            if (Files.isRegularFile(path)) {
                return path;
            }
        }
        throw new IllegalStateException("cannot locate contracts/openapi.yaml");
    }
}