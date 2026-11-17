package com.smartathlete.backend.auth;

import java.time.Duration;
import org.springframework.boot.context.properties.ConfigurationProperties;

@ConfigurationProperties("sam.security.jwt")
public record JwtSettings(String secret, String issuer, String audience, Duration expiration) {
    public JwtSettings {
        if (secret == null || secret.isBlank() || issuer == null || issuer.isBlank()
                || audience == null || audience.isBlank() || expiration == null
                || expiration.compareTo(Duration.ofSeconds(1)) < 0) {
            throw new IllegalArgumentException("Valid JWT secret, issuer, audience and positive expiration are required");
        }
    }
}
