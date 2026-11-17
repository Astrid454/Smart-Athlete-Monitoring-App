package com.smartathlete.backend.auth;

import java.util.Locale;
import org.springframework.boot.ApplicationRunner;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.crypto.password.PasswordEncoder;

/** Explicit provisioning of predefined Coaches; never exposes a registration endpoint. */
@Configuration
@ConditionalOnProperty(name = "sam.security.bootstrap.enabled", havingValue = "true")
public class CoachBootstrap {
    @Bean
    ApplicationRunner provisionCoach(JdbcTemplate jdbc, PasswordEncoder passwords,
            @Value("${COACH_EMAIL}") String email, @Value("${COACH_FULL_NAME}") String name,
            @Value("${COACH_PASSWORD}") String password) {
        return args -> {
            String normalizedEmail = email.strip().toLowerCase(Locale.ROOT);
            if (normalizedEmail.length() > 254 || !normalizedEmail.matches("[^\\s@]+@[^\\s@]+\\.[^\\s@]+")
                    || name.isBlank() || name.length() > 150 || password.isBlank()
                    || password.length() < 12 || password.getBytes(java.nio.charset.StandardCharsets.UTF_8).length > 72) {
                throw new IllegalArgumentException("Invalid predefined Coach configuration");
            }
            var roles = jdbc.queryForList("SELECT role FROM app_user WHERE lower(email) = ?", String.class, normalizedEmail);
            if (!roles.isEmpty()) {
                if (!roles.getFirst().equals("COACH")) throw new IllegalStateException("Predefined Coach email is already in use");
                return;
            }
            jdbc.update("""
                    INSERT INTO app_user (email, password_hash, full_name, role, created_at)
                    VALUES (?, ?, ?, 'COACH', now())
                    """, normalizedEmail, passwords.encode(password), name.strip());
        };
    }
}
