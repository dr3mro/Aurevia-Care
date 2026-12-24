package com.aurevia.web;

import java.util.List;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Bean;
import org.springframework.stereotype.Component;
import org.springframework.web.cors.CorsConfigurationSource;
import org.springframework.web.cors.UrlBasedCorsConfigurationSource;
import org.springframework.web.servlet.config.annotation.CorsRegistry;
import org.springframework.web.servlet.config.annotation.WebMvcConfigurer;

/**
 * Fail-closed browser CORS allowlist for the versioned API (WEB-04).
 *
 * <p>Only exact configured origins are allowed; the default is an empty
 * allowlist, which denies cross-origin requests. Blank entries and wildcard
 * origins are rejected at startup so a misconfiguration cannot silently widen
 * access. The exposed {@link org.springframework.web.cors.CorsConfigurationSource} is used by Spring
 * Security's {@code cors(withDefaults())} on every production chain.</p>
 */
@Component
public final class CorsConfiguration implements WebMvcConfigurer {

    /** API path pattern that may accept cross-origin browser requests. */
    private static final String API_PATH_PATTERN = "/api/**";

    /** Allowed HTTP methods for browser requests. */
    private static final List<String> ALLOWED_METHODS =
            List.of("GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS");

    /** Request headers a browser client may send. */
    private static final List<String> ALLOWED_HEADERS = List.of(
            "Authorization", "Content-Type", "Idempotency-Key", "If-Match",
            "X-Active-Organization", "X-XSRF-TOKEN");

    /** Response headers a browser client may read. */
    private static final List<String> EXPOSED_HEADERS = List.of("ETag", "Location", "Retry-After");

    /** Preflight cache lifetime in seconds. */
    private static final long MAX_AGE_SECONDS = 600L;

    private final List<String> allowedOrigins;

    /**
     * Create the CORS configuration and validate the configured allowlist.
     *
     * <p>A single blank value is treated as the empty default (no origins
     * allowed). Any other blank entry or any wildcard origin fails startup.
     *
     * @param allowedOrigins configured exact origins; empty denies all cross-origin requests
     * @throws IllegalStateException when an origin is blank or wildcard
     */
    public CorsConfiguration(
            @Value("${aurevia.cors.allowed-origins:}") List<String> allowedOrigins) {
        this.allowedOrigins = validateAllowedOrigins(allowedOrigins);
    }

    /**
     * Register CORS mappings for the versioned API when origins are configured.
     *
     * @param registry Spring MVC CORS registry
     */
    @Override
    public void addCorsMappings(CorsRegistry registry) {
        if (allowedOrigins.isEmpty()) {
            return;
        }
        registry.addMapping(API_PATH_PATTERN)
                .allowedOrigins(allowedOrigins.toArray(String[]::new))
                .allowedMethods(ALLOWED_METHODS.toArray(String[]::new))
                .allowedHeaders(ALLOWED_HEADERS.toArray(String[]::new))
                .exposedHeaders(EXPOSED_HEADERS.toArray(String[]::new))
                .allowCredentials(true)
                .maxAge(MAX_AGE_SECONDS);
    }

    /**
     * Expose the CORS source used by Spring Security filter chains.
     *
     * <p>The configuration is always registered for {@code /api/**} so a
     * cross-origin browser request is denied server-side when the allowlist is
     * empty (default) or when the origin does not match.
     *
     * @return a source that applies the validated allowlist to {@code /api/**}
     */
    @Bean
    CorsConfigurationSource corsConfigurationSource() {
        UrlBasedCorsConfigurationSource source = new UrlBasedCorsConfigurationSource();
        source.registerCorsConfiguration(API_PATH_PATTERN, corsConfiguration());
        return source;
    }

    /**
     * Build the Spring CORS configuration applied to versioned API routes.
     *
     * @return immutable CORS settings for allowed origins
     */
    private org.springframework.web.cors.CorsConfiguration corsConfiguration() {
        org.springframework.web.cors.CorsConfiguration configuration =
                new org.springframework.web.cors.CorsConfiguration();
        configuration.setAllowedOrigins(allowedOrigins);
        configuration.setAllowedMethods(ALLOWED_METHODS);
        configuration.setAllowedHeaders(ALLOWED_HEADERS);
        configuration.setExposedHeaders(EXPOSED_HEADERS);
        configuration.setAllowCredentials(true);
        configuration.setMaxAge(MAX_AGE_SECONDS);
        return configuration;
    }

    /**
     * Validate and normalize the configured origin allowlist.
     *
     * @param configuredOrigins origins from configuration
     * @return immutable list of exact allowed origins, or empty for default deny
     * @throws IllegalStateException when an origin is blank or wildcard
     */
    static List<String> validateAllowedOrigins(List<String> configuredOrigins) {
        if (configuredOrigins == null || configuredOrigins.isEmpty()) {
            return List.of();
        }
        if (configuredOrigins.size() == 1 && configuredOrigins.get(0).isBlank()) {
            return List.of();
        }
        for (String origin : configuredOrigins) {
            if (origin == null || origin.isBlank()) {
                throw new IllegalStateException("aurevia.cors.allowed-origins must not contain a blank origin");
            }
            if ("*".equals(origin)) {
                throw new IllegalStateException("aurevia.cors.allowed-origins must not contain a wildcard origin");
            }
        }
        return List.copyOf(configuredOrigins);
    }
}
