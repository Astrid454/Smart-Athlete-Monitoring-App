package com.smartathlete.backend.auth;

import java.util.List;
import org.junit.jupiter.api.*;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.boot.testcontainers.service.connection.ServiceConnection;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.test.web.servlet.MockMvc;
import org.testcontainers.junit.jupiter.*;
import org.testcontainers.postgresql.PostgreSQLContainer;
import tools.jackson.databind.ObjectMapper;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;
import static org.assertj.core.api.Assertions.*;

@SpringBootTest
@AutoConfigureMockMvc
@Testcontainers
class AuthenticationIntegrationTests {
    @Container @ServiceConnection
    static final PostgreSQLContainer postgres = new PostgreSQLContainer("postgres:17.9");
    @Autowired MockMvc mvc;
    @Autowired JdbcTemplate jdbc;
    @Autowired PasswordEncoder passwords;
    @Autowired ObjectMapper json;
    @Autowired AppUserRepository users;
    @Autowired AthleteAuthorization authorization;

    @BeforeEach void fixtures() {
        jdbc.execute("TRUNCATE heart_rate_alert, measurement, training_session, app_user RESTART IDENTITY");
        String hash = passwords.encode("fixture-password");
        jdbc.update("""
                INSERT INTO app_user (email, password_hash, full_name, role, created_at)
                VALUES ('coach@example.test', ?, 'Coach', 'COACH', now()),
                       ('other@example.test', ?, 'Other Coach', 'COACH', now())
                """, hash, hash);
        jdbc.update("""
                INSERT INTO app_user (email, password_hash, full_name, role, coach_id, heart_rate_threshold_bpm, created_at)
                VALUES ('athlete@example.test', ?, 'Athlete', 'ATHLETE', 1, 170, now()),
                       ('other-athlete@example.test', ?, 'Other Athlete', 'ATHLETE', 2, 170, now())
                """, hash, hash);
    }

    @AfterEach void clearContext() { org.springframework.security.core.context.SecurityContextHolder.clearContext(); }

    @Test void bothRolesAuthenticateAgainstPostgresAndDeactivationInvalidatesAccess() throws Exception {
        for (String email : List.of("COACH@example.test", "athlete@example.test")) {
            String body = mvc.perform(post("/api/auth/login").contentType(MediaType.APPLICATION_JSON)
                    .content(json.writeValueAsString(new AuthController.LoginRequest(email, "fixture-password"))))
                    .andExpect(status().isOk()).andReturn().getResponse().getContentAsString();
            String token = json.readTree(body).get("accessToken").asText();
            mvc.perform(get("/api/auth/me").header("Authorization", "Bearer " + token)).andExpect(status().isOk());
            jdbc.update("UPDATE app_user SET enabled = false WHERE lower(email) = lower(?)", email);
            mvc.perform(get("/api/auth/me").header("Authorization", "Bearer " + token)).andExpect(status().isUnauthorized());
        }
    }

    @Test void persistedOwnershipIsEnforcedThroughServiceProxy() {
        for (long caller : List.of(1L, 3L)) {
            AppUser user = users.findById(caller).orElseThrow();
            org.springframework.security.core.context.SecurityContextHolder.getContext().setAuthentication(
                    org.springframework.security.authentication.UsernamePasswordAuthenticationToken.authenticated(
                            AccountPrincipal.from(user), null, List.of(new org.springframework.security.core.authority.SimpleGrantedAuthority("ROLE_" + user.getRole()))));
            authorization.requireAccess(3L);
            assertThatThrownBy(() -> authorization.requireAccess(4L))
                    .isInstanceOf(org.springframework.web.server.ResponseStatusException.class);
        }
    }

    @Test void predefinedCoachProvisioningHashesPasswordsAndDoesNotResetExistingAccounts() throws Exception {
        CoachBootstrap bootstrap = new CoachBootstrap();
        var runner = bootstrap.provisionCoach(jdbc, passwords, " Predefined@example.test ", "Predefined Coach", "fixture-password");
        runner.run(null);
        String storedHash = jdbc.queryForObject("SELECT password_hash FROM app_user WHERE email = 'predefined@example.test'", String.class);
        assertThat(passwords.matches("fixture-password", storedHash)).isTrue();
        bootstrap.provisionCoach(jdbc, passwords, "predefined@example.test", "Changed", "different-password").run(null);
        assertThat(jdbc.queryForObject("SELECT password_hash FROM app_user WHERE email = 'predefined@example.test'", String.class))
                .isEqualTo(storedHash);
        assertThatThrownBy(() -> bootstrap.provisionCoach(jdbc, passwords, "athlete@example.test", "Invalid Coach", "fixture-password").run(null))
                .isInstanceOf(IllegalStateException.class);
        assertThatThrownBy(() -> bootstrap.provisionCoach(jdbc, passwords, "valid@example.test", "Coach", "short").run(null))
                .isInstanceOf(IllegalArgumentException.class);
    }
}
