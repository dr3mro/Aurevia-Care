package com.aurevia.web;

import static org.hamcrest.Matchers.containsString;
import static org.hamcrest.Matchers.not;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.options;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import java.util.List;

import org.junit.jupiter.api.Test;
import org.springframework.http.MediaType;
import org.springframework.mock.env.MockEnvironment;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.cors.CorsConfigurationSource;
import org.springframework.web.filter.CorsFilter;

import com.aurevia.api.ApiErrorHandler;

/**
 * WEB-04 CORS allowlist and error-shape coverage.
 *
 * <p>Proves the fail-closed default (empty allowlist denies cross-origin),
 * exact-origin matching, preflight handling, and startup validation. Also pins
 * the machine-readable error body contract so a bad request never leaks stack
 * traces or internal class names. All fixtures are synthetic.</p>
 */
class CorsConfigurationTest {

    private static final String ALLOWED_ORIGIN = "https://staff.example.test";
    private static final String DISALLOWED_ORIGIN = "https://evil.example.test";

    /** Minimal endpoint so CORS and error handling can be observed over HTTP. */
    @RestController
    static class ProbeController {
        /**
         * @return a fixed marker for a read
         */
        @GetMapping("/api/v1/probe")
        String read() {
            return "ok";
        }

        /**
         * Echo endpoint used to trigger request-body binding.
         *
         * @param body synthetic payload
         * @return the payload marker
         */
        @PostMapping("/api/v1/probe")
        ProbePayload write(@RequestBody ProbePayload body) {
            return body;
        }
    }

    /**
     * Small JSON payload used to force request-body parsing.
     *
     * @param marker synthetic marker value
     */
    record ProbePayload(String marker) {
    }

    /**
     * Default/empty allowlist denies cross-origin requests by omitting CORS headers.
     *
     * @throws Exception when MockMvc cannot perform the request
     */
    @Test
    void emptyAllowlistDeniesOrigin() throws Exception {
        MockMvc mvc = mvcWithOrigins(List.of());

        mvc.perform(get("/api/v1/probe").header("Origin", ALLOWED_ORIGIN))
                .andExpect(status().isForbidden())
                .andExpect(header().doesNotExist("Access-Control-Allow-Origin"));
    }

    /**
     * An exact configured origin receives CORS allow headers and credentials.
     *
     * @throws Exception when MockMvc cannot perform the request
     */
    @Test
    void allowsExactConfiguredOrigin() throws Exception {
        MockMvc mvc = mvcWithOrigins(List.of(ALLOWED_ORIGIN));

        mvc.perform(get("/api/v1/probe").header("Origin", ALLOWED_ORIGIN))
                .andExpect(status().isOk())
                .andExpect(header().string("Access-Control-Allow-Origin", ALLOWED_ORIGIN))
                .andExpect(header().string("Access-Control-Allow-Credentials", "true"))
                .andExpect(header().string("Vary", containsString("Origin")));
    }

    /**
     * A different origin is denied even when another exact origin is configured.
     *
     * @throws Exception when MockMvc cannot perform the request
     */
    @Test
    void rejectsDifferentOrigin() throws Exception {
        MockMvc mvc = mvcWithOrigins(List.of(ALLOWED_ORIGIN));

        mvc.perform(get("/api/v1/probe").header("Origin", DISALLOWED_ORIGIN))
                .andExpect(status().isForbidden())
                .andExpect(header().doesNotExist("Access-Control-Allow-Origin"));
    }

    /**
     * A preflight OPTIONS request for an allowed origin returns the configured
     * methods, headers and max age.
     *
     * @throws Exception when MockMvc cannot perform the request
     */
    @Test
    void preflightOptionsReturnsCorsHeadersForAllowedOrigin() throws Exception {
        MockMvc mvc = mvcWithOrigins(List.of(ALLOWED_ORIGIN));

        mvc.perform(options("/api/v1/probe")
                        .header("Origin", ALLOWED_ORIGIN)
                        .header("Access-Control-Request-Method", "POST")
                        .header("Access-Control-Request-Headers",
                                "Authorization, Content-Type, Idempotency-Key, If-Match, X-Active-Organization, X-XSRF-TOKEN"))
                .andExpect(status().isOk())
                .andExpect(header().string("Access-Control-Allow-Origin", ALLOWED_ORIGIN))
                .andExpect(header().string("Access-Control-Allow-Methods",
                        "GET,POST,PUT,PATCH,DELETE,OPTIONS"))
                .andExpect(header().string("Access-Control-Allow-Headers",
                        "Authorization, Content-Type, Idempotency-Key, If-Match, X-Active-Organization, X-XSRF-TOKEN"))
                .andExpect(header().string("Access-Control-Expose-Headers",
                        "ETag, Location, Retry-After"))
                .andExpect(header().string("Access-Control-Max-Age", "600"))
                .andExpect(header().string("Access-Control-Allow-Credentials", "true"));
    }

    /**
     * Startup rejects a blank origin entry so a misconfiguration fails closed.
     */
    @Test
    void startupRejectsBlankOrigin() {
        IllegalStateException failure = assertThrows(IllegalStateException.class,
                () -> new CorsConfiguration(List.of("https://ok.example.test", " ")));
        assertTrue(failure.getMessage().contains("blank"));
    }

    /**
     * Startup rejects a wildcard origin so the allowlist stays exact-origin only.
     */
    @Test
    void startupRejectsWildcardOrigin() {
        IllegalStateException failure = assertThrows(IllegalStateException.class,
                () -> new CorsConfiguration(List.of("*")));
        assertTrue(failure.getMessage().contains("wildcard"));
    }

    /**
     * A malformed request body is rendered as machine-readable JSON without
     * stack traces or internal class/package names (WEB-04 error shape).
     *
     * @throws Exception when MockMvc cannot perform the request
     */
    @Test
    void errorBodyIsMachineReadableWithoutLeakage() throws Exception {
        MockMvc mvc = MockMvcBuilders.standaloneSetup(new ProbeController())
                .setControllerAdvice(new ApiErrorHandler())
                .build();

        String body = mvc.perform(post("/api/v1/probe")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{not-json"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("MALFORMED_REQUEST_BODY"))
                .andExpect(jsonPath("$.message").value("request body could not be read"))
                .andExpect(jsonPath("$.correlationId").isString())
                .andReturn().getResponse().getContentAsString();

        assertTrue(body.contains("\"code\""));
        assertTrue(body.contains("\"message\""));
        assertTrue(body.contains("\"correlationId\""));
        org.junit.jupiter.api.Assertions.assertFalse(body.contains("java."));
        org.junit.jupiter.api.Assertions.assertFalse(body.contains("com.aurevia."));
        org.junit.jupiter.api.Assertions.assertFalse(body.contains("Exception"));
        org.junit.jupiter.api.Assertions.assertFalse(body.contains("\tat "));
    }

    /**
     * The default empty-string property binding is treated as deny-all, not as a
     * blank configured origin.
     *
     * @throws Exception when MockMvc cannot perform the request
     */
    @Test
    void defaultEmptyStringPropertyDeniesOrigin() throws Exception {
        CorsConfiguration configuration = new CorsConfiguration(List.of(""));
        MockMvc mvc = mvcWithConfiguration(configuration);

        mvc.perform(get("/api/v1/probe").header("Origin", ALLOWED_ORIGIN))
                .andExpect(status().isForbidden())
                .andExpect(header().doesNotExist("Access-Control-Allow-Origin"));
    }

    /**
     * The exposed CORS source only applies to versioned API paths.
     */
    @Test
    void corsSourceAppliesOnlyToApiPaths() {
        CorsConfiguration configuration = new CorsConfiguration(List.of(ALLOWED_ORIGIN));
        CorsConfigurationSource source = configuration.corsConfigurationSource();
        org.springframework.mock.web.MockHttpServletRequest apiRequest =
                new org.springframework.mock.web.MockHttpServletRequest("GET", "/api/v1/probe");
        org.springframework.mock.web.MockHttpServletRequest healthRequest =
                new org.springframework.mock.web.MockHttpServletRequest("GET", "/health/live");

        org.springframework.web.cors.CorsConfiguration apiCors = source.getCorsConfiguration(apiRequest);
        org.springframework.web.cors.CorsConfiguration healthCors = source.getCorsConfiguration(healthRequest);

        assertEquals(List.of(ALLOWED_ORIGIN), apiCors.getAllowedOrigins());
        org.junit.jupiter.api.Assertions.assertNull(healthCors);
    }

    /**
     * A null origin entry is rejected at startup (fail closed), not treated as a wildcard.
     */
    @Test
    void startupRejectsNullOrigin() {
        IllegalStateException failure = assertThrows(IllegalStateException.class,
                () -> new CorsConfiguration(java.util.Arrays.asList(ALLOWED_ORIGIN, null)));
        assertTrue(failure.getMessage().contains("blank"));
    }

    /**
     * A null configured list is treated as the empty default deny-all allowlist.
     */
    @Test
    void nullOriginsListDefaultsToDeny() {
        assertEquals(List.of(), CorsConfiguration.validateAllowedOrigins(null));
    }

    /**
     * MVC CORS mapping registration is a no-op when the allowlist is empty, so no
     * cross-origin mapping is exposed.
     */
    @Test
    void addCorsMappingsSkipsEmptyAllowlist() {
        CorsConfiguration configuration = new CorsConfiguration(List.of());
        ExposedCorsRegistry registry = new ExposedCorsRegistry();

        configuration.addCorsMappings(registry);

        assertTrue(registry.exposedConfigurations().isEmpty());
    }

    /**
     * MVC CORS mapping registration exposes the configured exact origin for API paths.
     */
    @Test
    void addCorsMappingsRegistersApiPatternForAllowedOrigins() {
        CorsConfiguration configuration = new CorsConfiguration(List.of(ALLOWED_ORIGIN));
        ExposedCorsRegistry registry = new ExposedCorsRegistry();

        configuration.addCorsMappings(registry);

        org.springframework.web.cors.CorsConfiguration mapped = registry.exposedConfigurations().get("/api/**");
        org.junit.jupiter.api.Assertions.assertNotNull(mapped);
        assertEquals(List.of(ALLOWED_ORIGIN), mapped.getAllowedOrigins());
        assertEquals(List.of("GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"), mapped.getAllowedMethods());
        assertEquals(List.of("Authorization", "Content-Type", "Idempotency-Key", "If-Match",
                "X-Active-Organization", "X-XSRF-TOKEN"), mapped.getAllowedHeaders());
        assertEquals(List.of("ETag", "Location", "Retry-After"), mapped.getExposedHeaders());
        assertEquals(Boolean.TRUE, mapped.getAllowCredentials());
        assertEquals(600L, mapped.getMaxAge());
    }

    /**
     * Test-only registry that exposes the protected configuration map for assertions.
     */
    private static final class ExposedCorsRegistry
            extends org.springframework.web.servlet.config.annotation.CorsRegistry {
        /**
         * @return the registered path-to-CORS mappings
         */
        java.util.Map<String, org.springframework.web.cors.CorsConfiguration> exposedConfigurations() {
            return super.getCorsConfigurations();
        }
    }

    /**
     * Size-limit and CORS properties are present in the application YAML.
     *
     * @throws Exception when the configuration resource cannot be read
     */
    @Test
    void applicationConfigurationExposesCorsAndSizeLimitKeys() throws Exception {
        String yaml = java.nio.file.Files.readString(
                java.nio.file.Path.of("src/main/resources/application.yml"));

        assertTrue(yaml.contains("allowed-origins: ${AUREVIA_CORS_ALLOWED_ORIGINS:}"));
        assertTrue(yaml.contains("max-http-request-header-size: 16KB"));
        assertTrue(yaml.contains("max-file-size: 2MB"));
        assertTrue(yaml.contains("max-request-size: 2MB"));
    }

    private static MockMvc mvcWithOrigins(List<String> origins) {
        return mvcWithConfiguration(new CorsConfiguration(origins));
    }

    private static MockMvc mvcWithConfiguration(CorsConfiguration configuration) {
        return MockMvcBuilders.standaloneSetup(new ProbeController())
                .addFilters(new CorsFilter(configuration.corsConfigurationSource()))
                .build();
    }
}
