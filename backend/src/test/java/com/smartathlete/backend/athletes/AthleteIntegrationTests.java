package com.smartathlete.backend.athletes;

import com.smartathlete.backend.auth.*;
import java.util.*;
import org.junit.jupiter.api.*;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.boot.testcontainers.service.connection.ServiceConnection;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.test.web.servlet.*;
import org.testcontainers.junit.jupiter.*;
import org.testcontainers.postgresql.PostgreSQLContainer;
import tools.jackson.databind.ObjectMapper;
import static org.assertj.core.api.Assertions.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

@SpringBootTest
@AutoConfigureMockMvc
@Testcontainers
class AthleteIntegrationTests {
    @Container @ServiceConnection
    static final PostgreSQLContainer postgres = new PostgreSQLContainer("postgres:17.9");
    @Autowired MockMvc mvc;
    @Autowired JdbcTemplate jdbc;
    @Autowired PasswordEncoder passwords;
    @Autowired ObjectMapper json;
    @Autowired AuthService auth;
    @Autowired AthleteService athletes;
    String coachToken;
    String athleteToken;
    String otherCoachToken;

    @BeforeEach void fixtures() {
        jdbc.execute("TRUNCATE heart_rate_alert, measurement, training_session, app_user RESTART IDENTITY");
        String hash = passwords.encode("fixture-password");
        jdbc.update("""
                INSERT INTO app_user (email, password_hash, full_name, role, created_at)
                VALUES ('coach@example.test', ?, 'Coach', 'COACH', now()), ('other@example.test', ?, 'Other Coach', 'COACH', now())
                """, hash, hash);
        jdbc.update("""
                INSERT INTO app_user (email, password_hash, full_name, role, coach_id, heart_rate_threshold_bpm, created_at)
                VALUES ('athlete@example.test', ?, 'Athlete', 'ATHLETE', 1, 170, now()),
                       ('other-athlete@example.test', ?, 'Other Athlete', 'ATHLETE', 2, 170, now())
                """, hash, hash);
        coachToken = auth.login("coach@example.test", "fixture-password").accessToken();
        otherCoachToken = auth.login("other@example.test", "fixture-password").accessToken();
        athleteToken = auth.login("athlete@example.test", "fixture-password").accessToken();
    }

    @AfterEach void clearContext() { org.springframework.security.core.context.SecurityContextHolder.clearContext(); }

    String createBody(String email, String password, int threshold) throws Exception {
        return json.writeValueAsString(new AthleteDtos.CreateRequest(email, password, "New Athlete", threshold));
    }
    String updateBody(String email, int threshold) throws Exception {
        return json.writeValueAsString(new AthleteDtos.UpdateRequest(email, "Updated Athlete", threshold));
    }
    String bearer(String token) { return "Bearer " + token; }

    @Test void createHashesPasswordAssignsCallerAndEnablesAthleteLoginAndSelfProfile() throws Exception {
        String body = createBody(" NEW@example.test ", "fixture-password", 40);
        String response = mvc.perform(post("/api/athletes").header("Authorization", bearer(coachToken))
                .contentType(MediaType.APPLICATION_JSON).content(body))
                .andExpect(status().isCreated()).andExpect(header().string("Location", "/api/athletes/5"))
                .andExpect(jsonPath("$.coachId").value(1)).andExpect(jsonPath("$.email").value("new@example.test"))
                .andExpect(jsonPath("$.enabled").value(true)).andExpect(jsonPath("$.heartRateThresholdBpm").value(40))
                .andExpect(jsonPath("$.passwordHash").doesNotExist()).andExpect(jsonPath("$.password").doesNotExist())
                .andReturn().getResponse().getContentAsString();
        String hash = jdbc.queryForObject("SELECT password_hash FROM app_user WHERE id = 5", String.class);
        assertThat(passwords.matches("fixture-password", hash)).isTrue();
        assertThat(hash).isNotEqualTo("fixture-password");
        String token = auth.login("NEW@example.test", "fixture-password").accessToken();
        mvc.perform(get("/api/athletes/me").header("Authorization", bearer(token)))
                .andExpect(status().isOk()).andExpect(content().json(response));
    }

    @Test void listFiltersOwnershipBeforePaginationAndSupportsDisabledFilter() throws Exception {
        jdbc.update("UPDATE app_user SET enabled = false WHERE id = 3");
        mvc.perform(get("/api/athletes?page=0&size=1").header("Authorization", bearer(coachToken)))
                .andExpect(status().isOk()).andExpect(jsonPath("$.totalElements").value(1))
                .andExpect(jsonPath("$.content[0].id").value(3)).andExpect(jsonPath("$.content[0].enabled").value(false));
        mvc.perform(get("/api/athletes?enabled=true").header("Authorization", bearer(coachToken)))
                .andExpect(status().isOk()).andExpect(jsonPath("$.totalElements").value(0));
        mvc.perform(get("/api/athletes?enabled=false").header("Authorization", bearer(coachToken)))
                .andExpect(status().isOk()).andExpect(jsonPath("$.totalElements").value(1));
        mvc.perform(get("/api/athletes?page=1&size=1").header("Authorization", bearer(coachToken)))
                .andExpect(status().isOk()).andExpect(jsonPath("$.content").isEmpty()).andExpect(jsonPath("$.totalElements").value(1));
        mvc.perform(get("/api/athletes").header("Authorization", bearer(otherCoachToken)))
                .andExpect(status().isOk()).andExpect(jsonPath("$.content[0].id").value(4));
    }

    @Test void fullUpdatePreservesAccountSecurityFieldsAndCreationTime() throws Exception {
        Map<String, Object> before = jdbc.queryForMap("SELECT password_hash, role, coach_id, enabled, created_at FROM app_user WHERE id = 3");
        mvc.perform(put("/api/athletes/3").header("Authorization", bearer(coachToken)).contentType(MediaType.APPLICATION_JSON)
                .content(updateBody("UPDATED@example.test", 220)))
                .andExpect(status().isOk()).andExpect(jsonPath("$.email").value("updated@example.test"))
                .andExpect(jsonPath("$.fullName").value("Updated Athlete")).andExpect(jsonPath("$.heartRateThresholdBpm").value(220));
        assertThat(jdbc.queryForMap("SELECT password_hash, role, coach_id, enabled, created_at FROM app_user WHERE id = 3")).isEqualTo(before);
        assertThat(auth.login("updated@example.test", "fixture-password").user().id()).isEqualTo(3L);
    }

    @Test void deactivateIsIdempotentRetainsAccountAndRevokesExistingAccess() throws Exception {
        for (int i = 0; i < 2; i++) {
            mvc.perform(delete("/api/athletes/3").header("Authorization", bearer(coachToken))).andExpect(status().isNoContent());
        }
        assertThat(jdbc.queryForObject("SELECT count(*) FROM app_user WHERE id = 3 AND enabled = false", Integer.class)).isEqualTo(1);
        mvc.perform(get("/api/athletes/me").header("Authorization", bearer(athleteToken))).andExpect(status().isUnauthorized());
        mvc.perform(get("/api/auth/me").header("Authorization", bearer(athleteToken))).andExpect(status().isUnauthorized());
        mvc.perform(post("/api/auth/login").contentType(MediaType.APPLICATION_JSON)
                .content("{\"email\":\"athlete@example.test\",\"password\":\"fixture-password\"}"))
                .andExpect(status().isUnauthorized());
        mvc.perform(get("/api/athletes/3").header("Authorization", bearer(coachToken))).andExpect(status().isOk());
        mvc.perform(put("/api/athletes/3").header("Authorization", bearer(coachToken)).contentType(MediaType.APPLICATION_JSON)
                .content(updateBody("athlete@example.test", 180)))
                .andExpect(status().isOk()).andExpect(jsonPath("$.enabled").value(false));
    }

    @Test void crossCoachMissingAndCoachTargetsAreHiddenAndMutationsDoNotChangeData() throws Exception {
        Map<String, Object> before = jdbc.queryForMap("SELECT * FROM app_user WHERE id = 4");
        for (long id : List.of(4L, 999L, 1L)) {
            mvc.perform(get("/api/athletes/" + id).header("Authorization", bearer(coachToken))).andExpect(status().isNotFound());
            mvc.perform(put("/api/athletes/" + id).header("Authorization", bearer(coachToken)).contentType(MediaType.APPLICATION_JSON)
                    .content(updateBody("attempt@example.test", 170))).andExpect(status().isNotFound());
            mvc.perform(delete("/api/athletes/" + id).header("Authorization", bearer(coachToken))).andExpect(status().isNotFound());
        }
        assertThat(jdbc.queryForMap("SELECT * FROM app_user WHERE id = 4")).isEqualTo(before);
    }

    @Test void athleteCannotManageAccountsOrReadProfilesByIdAndAnonymousIsRejected() throws Exception {
        for (String path : List.of("/api/athletes", "/api/athletes/3", "/api/athletes/4")) {
            mvc.perform(get(path).header("Authorization", bearer(athleteToken))).andExpect(status().isForbidden());
            mvc.perform(get(path)).andExpect(status().isUnauthorized());
        }
        mvc.perform(post("/api/athletes").header("Authorization", bearer(athleteToken)).contentType(MediaType.APPLICATION_JSON)
                .content(createBody("attempt@example.test", "fixture-password", 170))).andExpect(status().isForbidden());
        mvc.perform(put("/api/athletes/3").header("Authorization", bearer(athleteToken)).contentType(MediaType.APPLICATION_JSON)
                .content(updateBody("attempt@example.test", 170))).andExpect(status().isForbidden());
        mvc.perform(delete("/api/athletes/3").header("Authorization", bearer(athleteToken))).andExpect(status().isForbidden());
        mvc.perform(get("/api/athletes/me").header("Authorization", bearer(coachToken))).andExpect(status().isForbidden());
        mvc.perform(get("/api/athletes/me").header("Authorization", bearer(athleteToken)))
                .andExpect(status().isOk()).andExpect(jsonPath("$.id").value(3));
    }

    @Test void validationAndDuplicatesReturnConsistentErrorsAndKeepDataUnchanged() throws Exception {
        mvc.perform(put("/api/athletes/3").header("Authorization", bearer(coachToken)).contentType(MediaType.APPLICATION_JSON)
                .content(updateBody("athlete@example.test", 170).replace("170", "170.5"))).andExpect(status().isBadRequest());
        mvc.perform(post("/api/athletes").header("Authorization", bearer(coachToken)).contentType(MediaType.APPLICATION_JSON)
                .content(createBody("new@example.test", "fixture-password", 170).replace("170", "170.5")))
                .andExpect(status().isBadRequest());
        for (int threshold : List.of(39, 221, 0, 32768)) {
            mvc.perform(post("/api/athletes").header("Authorization", bearer(coachToken)).contentType(MediaType.APPLICATION_JSON)
                    .content(createBody("new@example.test", "fixture-password", threshold))).andExpect(status().isBadRequest());
            mvc.perform(put("/api/athletes/3").header("Authorization", bearer(coachToken)).contentType(MediaType.APPLICATION_JSON)
                    .content(updateBody("athlete@example.test", threshold))).andExpect(status().isBadRequest());
        }
        for (String body : List.of("{}", "{", createBody("bad-email", "fixture-password", 170),
                createBody("new@example.test", "short", 170), createBody("new@example.test", "é".repeat(40), 170),
                createBody("new@example.test", "x".repeat(73), 170),
                "{\"email\":\"new@example.test\",\"password\":\"fixture-password\",\"fullName\":\" \"}")) {
            mvc.perform(post("/api/athletes").header("Authorization", bearer(coachToken)).contentType(MediaType.APPLICATION_JSON)
                    .content(body)).andExpect(status().isBadRequest());
        }
        for (String path : List.of("/api/athletes?page=-1", "/api/athletes?size=101", "/api/athletes?size=0", "/api/athletes?page=bad",
                "/api/athletes?enabled=bad", "/api/athletes/not-an-id")) {
            mvc.perform(get(path).header("Authorization", bearer(coachToken))).andExpect(status().isBadRequest());
        }
        mvc.perform(put("/api/athletes/3").header("Authorization", bearer(coachToken)).contentType(MediaType.APPLICATION_JSON)
                .content("{\"fullName\":\"Partial\"}")).andExpect(status().isBadRequest());
        mvc.perform(post("/api/athletes").header("Authorization", bearer(coachToken)).contentType(MediaType.APPLICATION_JSON)
                .content(createBody("ATHLETE@example.test", "fixture-password", 170))).andExpect(status().isConflict());
        mvc.perform(put("/api/athletes/3").header("Authorization", bearer(coachToken)).contentType(MediaType.APPLICATION_JSON)
                .content(updateBody("OTHER@example.test", 170))).andExpect(status().isConflict());
        assertThat(jdbc.queryForObject("SELECT count(*) FROM app_user", Integer.class)).isEqualTo(4);
        assertThat(jdbc.queryForObject("SELECT email FROM app_user WHERE id = 3", String.class)).isEqualTo("athlete@example.test");
    }

    @Test void suppliedSecurityFieldsCannotChangeOwnershipRoleOrEnabledState() throws Exception {
        String body = createBody("new@example.test", "fixture-password", 170);
        body = body.substring(0, body.length() - 1) + ",\"coachId\":2,\"role\":\"COACH\",\"enabled\":false}";
        mvc.perform(post("/api/athletes").header("Authorization", bearer(coachToken)).contentType(MediaType.APPLICATION_JSON).content(body))
                .andExpect(status().isCreated()).andExpect(jsonPath("$.coachId").value(1)).andExpect(jsonPath("$.enabled").value(true));
        assertThat(jdbc.queryForObject("SELECT role FROM app_user WHERE id = 5", String.class)).isEqualTo("ATHLETE");
    }

    @Test void directServiceCallsAreSecured() {
        assertThatThrownBy(() -> athletes.list(0, 20, null)).isInstanceOf(org.springframework.security.core.AuthenticationException.class);
        var principal = new AccountPrincipal(3L, "athlete@example.test", "Athlete", Role.ATHLETE);
        org.springframework.security.core.context.SecurityContextHolder.getContext().setAuthentication(
                org.springframework.security.authentication.UsernamePasswordAuthenticationToken.authenticated(principal, null,
                        List.of(new org.springframework.security.core.authority.SimpleGrantedAuthority("ROLE_ATHLETE"))));
        assertThatThrownBy(() -> athletes.deactivate(3L)).isInstanceOf(org.springframework.security.access.AccessDeniedException.class);
        assertThat(athletes.self().id()).isEqualTo(3L);
    }
}
