package com.smartathlete.backend.training;

import com.smartathlete.backend.auth.*;
import com.smartathlete.backend.athletes.AthleteService;
import java.time.*;
import java.util.*;
import java.util.concurrent.*;
import java.util.function.Supplier;
import org.junit.jupiter.api.*;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.boot.testcontainers.service.connection.ServiceConnection;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.transaction.support.TransactionTemplate;
import org.springframework.web.server.ResponseStatusException;
import org.testcontainers.junit.jupiter.*;
import org.testcontainers.postgresql.PostgreSQLContainer;
import static org.assertj.core.api.Assertions.*;
import static org.awaitility.Awaitility.await;
import static org.mockito.Mockito.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

@SpringBootTest
@AutoConfigureMockMvc
@Testcontainers
class TrainingSessionIntegrationTests {
    @Container @ServiceConnection
    static final PostgreSQLContainer postgres = new PostgreSQLContainer("postgres:17.9");
    @Autowired MockMvc mvc;
    @Autowired JdbcTemplate jdbc;
    @Autowired PasswordEncoder passwords;
    @Autowired AuthService auth;
    @Autowired TrainingSessionService sessions;
    @Autowired TransactionTemplate transactions;
    @Autowired AthleteService athletes;
    @MockitoBean Clock clock;
    final Instant t = Instant.parse("2026-01-01T10:00:00Z");
    String coachToken;
    String athleteToken;

    @BeforeEach void fixtures() {
        when(clock.instant()).thenReturn(t);
        jdbc.execute("TRUNCATE heart_rate_alert, measurement, training_session, app_user RESTART IDENTITY");
        String hash = passwords.encode("fixture-password");
        jdbc.update("""
                INSERT INTO app_user (email, password_hash, full_name, role, created_at)
                VALUES ('coach@example.test', ?, 'Coach', 'COACH', now()), ('other@example.test', ?, 'Other Coach', 'COACH', now())
                """, hash, hash);
        jdbc.update("""
                INSERT INTO app_user (email, password_hash, full_name, role, coach_id, heart_rate_threshold_bpm, created_at)
                VALUES ('athlete@example.test', ?, 'Athlete', 'ATHLETE', 1, 170, now()),
                       ('other-athlete@example.test', ?, 'Other Athlete', 'ATHLETE', 2, 180, now())
                """, hash, hash);
        coachToken = auth.login("coach@example.test", "fixture-password").accessToken();
        athleteToken = auth.login("athlete@example.test", "fixture-password").accessToken();
    }
    @AfterEach void clear() { SecurityContextHolder.clearContext(); }
    String bearer(String token) { return "Bearer " + token; }
    SessionDtos.IntensityRequest intensity() { return new SessionDtos.IntensityRequest(Intensity.RESTING); }

    <T> T as(long id, Supplier<T> action) {
        var previous = SecurityContextHolder.getContext().getAuthentication();
        Role role = id <= 2 ? Role.COACH : Role.ATHLETE;
        SecurityContextHolder.getContext().setAuthentication(UsernamePasswordAuthenticationToken.authenticated(
                new AccountPrincipal(id, "fixture@example.test", "Fixture", role), null,
                List.of(new SimpleGrantedAuthority("ROLE_" + role))));
        try { return action.get(); }
        finally { SecurityContextHolder.getContext().setAuthentication(previous); }
    }

    @Test void athleteListIncludesOnlyAssignedOngoingSessions() {
        as(2, () -> sessions.start(4, intensity()));
        var started = as(1, () -> sessions.start(3, intensity()));
        Supplier<List<Long>> ongoing = () -> as(1, () -> athletes.list(0, 20, null).ongoingAthleteIds());
        assertThat(ongoing.get()).containsExactly(3L);
        as(1, () -> sessions.pause(started.id()));
        assertThat(ongoing.get()).containsExactly(3L);
        as(1, () -> sessions.complete(started.id()));
        assertThat(ongoing.get()).isEmpty();
    }

    @Test void completedHistoryAccessAndPaging() throws Exception {
        String path = "/api/athletes/3/sessions/history";
        for (int i = 1; i <= 11; i++) {
            var started = as(1, () -> sessions.start(3, intensity()));
            as(1, () -> sessions.complete(started.id()));
        }
        as(1, () -> sessions.start(3, intensity()));
        var athlete = bearer(athleteToken);
        mvc.perform(get(path + "/12").header("Authorization", athlete)).andExpect(status().isNotFound());
        mvc.perform(get(path + "?from=2026-01-01&to=2026-01-01").header("Authorization", athlete))
                .andExpect(status().isOk()).andExpect(jsonPath("$.sessions.length()").value(10))
                .andExpect(jsonPath("$.sessions[0].id").value(11)).andExpect(jsonPath("$.hasNext").value(true));
        mvc.perform(get(path + "?page=1").header("Authorization", athlete))
                .andExpect(jsonPath("$.sessions.length()").value(1)).andExpect(jsonPath("$.hasNext").value(false));
        mvc.perform(get(path + "?from=2026-01-02").header("Authorization", athlete))
                .andExpect(jsonPath("$.sessions.length()").value(0));
        for (String query : List.of("?page=-1", "?from=2026-01-02&to=2026-01-01")) {
            mvc.perform(get(path + query).header("Authorization", athlete)).andExpect(status().isBadRequest());
        }
        for (String email : List.of("other@example.test", "other-athlete@example.test")) {
            String token = bearer(auth.login(email, "fixture-password").accessToken());
            for (String suffix : List.of("", "/1")) {
                mvc.perform(get(path + suffix).header("Authorization", token)).andExpect(status().isNotFound());
            }
        }
        jdbc.update("update app_user set enabled=false where id=3");
        mvc.perform(get(path).header("Authorization", bearer(coachToken))).andExpect(status().isOk());
        mvc.perform(get(path + "/1").header("Authorization", bearer(coachToken))).andExpect(status().isOk())
                .andExpect(jsonPath("$.distanceM").isEmpty()).andExpect(jsonPath("$.averageHr").isEmpty())
                .andExpect(jsonPath("$.maximumHr").isEmpty()).andExpect(jsonPath("$.averageSpeedMps").isEmpty())
                .andExpect(jsonPath("$.points").isEmpty()).andExpect(jsonPath("$.alerts").isEmpty());
    }

    @Test void statisticsIncludeSamplesOmittedFromChart() throws Exception {
        as(1, () -> sessions.start(3, intensity()));
        when(clock.instant()).thenReturn(t.plusSeconds(500));
        as(1, () -> sessions.pause(1));
        when(clock.instant()).thenReturn(t.plusSeconds(600));
        as(1, () -> sessions.complete(1));
        jdbc.update("""
                insert into measurement (sample_id, session_id, recorded_at, received_at, heart_rate_bpm, speed_mps, distance_m)
                select gen_random_uuid(), 1, started_at + i * interval '1 second', completed_at,
                       case when i = 499 then 200 else 100 end, 3, i * 2
                from training_session cross join generate_series(0,500) i
                """);
        jdbc.update("""
                insert into heart_rate_alert (measurement_id, threshold_bpm, created_at)
                select id, 170, received_at from measurement where heart_rate_bpm = 200
                """);
        mvc.perform(get("/api/athletes/3/sessions/history/1").header("Authorization", bearer(athleteToken)))
                .andExpect(status().isOk()).andExpect(jsonPath("$.session.activeDurationMs").value(500000))
                .andExpect(jsonPath("$.points.length()").value(500)).andExpect(jsonPath("$.points[0].distanceM").value(0))
                .andExpect(jsonPath("$.points[499].distanceM").value(1000)).andExpect(jsonPath("$.distanceM").value(1000))
                .andExpect(jsonPath("$.averageSpeedMps").value(2.0)).andExpect(jsonPath("$.maximumHr").value(200))
                .andExpect(jsonPath("$.averageHr").value(50200.0 / 501)).andExpect(jsonPath("$.alerts.length()").value(1));
    }

    @Test void unrelatedCoachCannotReadAlertHistory() throws Exception {
        String token = auth.login("other@example.test", "fixture-password").accessToken();
        mvc.perform(get("/api/athletes/3/alerts").header("Authorization", bearer(token)))
                .andExpect(status().isNotFound());
    }

    @Test void recentMeasurementsUseSessionAccessAndReturnNewestWindowChronologically() throws Exception {
        long id = as(1, () -> sessions.start(3, intensity())).id();
        String path = "/api/training-sessions/" + id + "/measurements";
        mvc.perform(get(path)).andExpect(status().isUnauthorized());
        for (String email : List.of("other@example.test", "other-athlete@example.test")) {
            String token = auth.login(email, "fixture-password").accessToken();
            mvc.perform(get(path).header("Authorization", bearer(token))).andExpect(status().isNotFound());
        }
        mvc.perform(get(path).header("Authorization", bearer(coachToken)))
                .andExpect(status().isOk()).andExpect(jsonPath("$.length()").value(0));
        jdbc.update("""
                insert into measurement(session_id,sample_id,recorded_at,received_at,heart_rate_bpm,speed_mps,distance_m)
                select ?,gen_random_uuid(),now()+n*interval '1 second',now(),100+n,2,n*2
                from generate_series(1,61) n
                """, id);
        mvc.perform(get(path).header("Authorization", bearer(athleteToken)))
                .andExpect(status().isOk()).andExpect(jsonPath("$.length()").value(60))
                .andExpect(jsonPath("$[0].heartRateBpm").value(102)).andExpect(jsonPath("$[59].distanceM").value(122));
        mvc.perform(get(path).param("limit","1").header("Authorization", bearer(coachToken)))
                .andExpect(status().isOk()).andExpect(jsonPath("$.length()").value(1))
                .andExpect(jsonPath("$[0].athleteId").value(3)).andExpect(jsonPath("$[0].sampleId").exists());
        mvc.perform(get(path).param("limit","101").header("Authorization", bearer(coachToken)))
                .andExpect(status().isBadRequest());
    }

    @Test void restLifecycleAllowsBothRolesAndReturnsDurationAndLocation() throws Exception {
        mvc.perform(post("/api/athletes/3/sessions").header("Authorization", bearer(coachToken))
                .contentType(MediaType.APPLICATION_JSON).content("{\"intensity\":\"RESTING\"}"))
                .andExpect(status().isCreated()).andExpect(header().string("Location", "/api/training-sessions/1"))
                .andExpect(jsonPath("$.state").value("ACTIVE")).andExpect(jsonPath("$.activeDurationMs").value(0))
                .andExpect(jsonPath("$.thresholdBpm").value(170)).andExpect(jsonPath("$.asOf").value(t.toString()));
        when(clock.instant()).thenReturn(t.plusSeconds(30));
        mvc.perform(get("/api/athletes/3/sessions/current").header("Authorization", bearer(athleteToken)))
                .andExpect(status().isOk()).andExpect(jsonPath("$.activeDurationMs").value(30000));
        mvc.perform(post("/api/training-sessions/1/pause").header("Authorization", bearer(athleteToken)))
                .andExpect(status().isOk()).andExpect(jsonPath("$.state").value("PAUSED"));
        mvc.perform(put("/api/training-sessions/1/intensity").header("Authorization", bearer(coachToken))
                .contentType(MediaType.APPLICATION_JSON).content("{\"intensity\":\"RUNNING\"}"))
                .andExpect(status().isOk()).andExpect(jsonPath("$.state").value("PAUSED"));
        when(clock.instant()).thenReturn(t.plusSeconds(50));
        mvc.perform(post("/api/training-sessions/1/resume").header("Authorization", bearer(coachToken))).andExpect(status().isOk());
        when(clock.instant()).thenReturn(t.plusSeconds(65));
        mvc.perform(post("/api/training-sessions/1/complete").header("Authorization", bearer(athleteToken)))
                .andExpect(status().isOk()).andExpect(jsonPath("$.activeDurationMs").value(45000));
        mvc.perform(get("/api/training-sessions/1").header("Authorization", bearer(coachToken)))
                .andExpect(status().isOk()).andExpect(jsonPath("$.state").value("COMPLETED"));
        mvc.perform(get("/api/athletes/3/sessions/current").header("Authorization", bearer(coachToken))).andExpect(status().isNotFound());
    }

    @Test void uniquenessIncludesPausedAndCompletionAllowsNewSessionWithNewThreshold() {
        long id = as(3, () -> sessions.start(3, intensity()).id());
        jdbc.update("UPDATE training_session SET threshold_violation_active = true WHERE id = ?", id);
        assertConflict(() -> as(1, () -> sessions.start(3, intensity())));
        as(1, () -> sessions.pause(id));
        assertConflict(() -> as(3, () -> sessions.start(3, intensity())));
        jdbc.update("UPDATE app_user SET heart_rate_threshold_bpm = 190 WHERE id = 3");
        assertThat(as(3, () -> sessions.get(id)).thresholdBpm()).isEqualTo((short) 170);
        as(1, () -> sessions.complete(id));
        assertThat(jdbc.queryForObject("SELECT threshold_violation_active FROM training_session WHERE id = ?", Boolean.class, id)).isTrue();
        assertThat(as(3, () -> sessions.start(3, intensity())).thresholdBpm()).isEqualTo((short) 190);
    }

    @Test void authorizationHidesForeignSessionsAndRejectsAnonymousAndInvalidRequests() throws Exception {
        long foreignId = as(2, () -> sessions.start(4, intensity()).id());
        for (String token : List.of(coachToken, athleteToken)) {
            for (String command : List.of("pause", "resume", "complete")) {
                mvc.perform(post("/api/training-sessions/" + foreignId + "/" + command).header("Authorization", bearer(token)))
                        .andExpect(status().isNotFound());
            }
            mvc.perform(get("/api/training-sessions/" + foreignId).header("Authorization", bearer(token))).andExpect(status().isNotFound());
            mvc.perform(put("/api/training-sessions/" + foreignId + "/intensity").header("Authorization", bearer(token))
                    .contentType(MediaType.APPLICATION_JSON).content("{\"intensity\":\"WALKING\"}")).andExpect(status().isNotFound());
            mvc.perform(post("/api/athletes/4/sessions").header("Authorization", bearer(token))
                    .contentType(MediaType.APPLICATION_JSON).content("{\"intensity\":\"WALKING\"}")).andExpect(status().isNotFound());
            mvc.perform(get("/api/athletes/4/sessions/current").header("Authorization", bearer(token))).andExpect(status().isNotFound());
        }
        mvc.perform(get("/api/training-sessions/" + foreignId)).andExpect(status().isUnauthorized());
        for (String body : List.of("{}", "{", "{\"intensity\":\"SPRINTING\"}", "{\"intensity\":null}")) {
            mvc.perform(post("/api/athletes/3/sessions").header("Authorization", bearer(coachToken))
                    .contentType(MediaType.APPLICATION_JSON).content(body)).andExpect(status().isBadRequest());
        }
        mvc.perform(get("/api/training-sessions/999").header("Authorization", bearer(coachToken))).andExpect(status().isNotFound());
        mvc.perform(get("/api/training-sessions/bad").header("Authorization", bearer(coachToken))).andExpect(status().isBadRequest());
        assertThat(jdbc.queryForObject("SELECT state FROM training_session WHERE id = ?", String.class, foreignId)).isEqualTo("ACTIVE");
        assertThatThrownBy(() -> sessions.get(foreignId)).isInstanceOf(org.springframework.security.core.AuthenticationException.class);
    }

    @Test void completedIsTerminalAndRepeatedCommandsConflict() throws Exception {
        long id = as(1, () -> sessions.start(3, intensity()).id());
        mvc.perform(post("/api/training-sessions/" + id + "/resume").header("Authorization", bearer(coachToken))).andExpect(status().isConflict());
        as(3, () -> sessions.pause(id));
        mvc.perform(post("/api/training-sessions/" + id + "/pause").header("Authorization", bearer(coachToken))).andExpect(status().isConflict());
        as(1, () -> sessions.complete(id));
        for (String command : List.of("pause", "resume", "complete")) {
            mvc.perform(post("/api/training-sessions/" + id + "/" + command).header("Authorization", bearer(coachToken))).andExpect(status().isConflict());
        }
        mvc.perform(put("/api/training-sessions/" + id + "/intensity").header("Authorization", bearer(coachToken))
                .contentType(MediaType.APPLICATION_JSON).content("{\"intensity\":\"RUNNING\"}")).andExpect(status().isConflict());
    }

    @Test void disabledAthleteCanBeViewedPausedAndCompletedByCoachOnly() throws Exception {
        long id = as(1, () -> sessions.start(3, intensity()).id());
        mvc.perform(delete("/api/athletes/3").header("Authorization", bearer(coachToken))).andExpect(status().isNoContent());
        assertConflict(() -> as(1, () -> sessions.start(3, intensity())));
        assertConflict(() -> as(1, () -> sessions.intensity(id, intensity())));
        as(1, () -> sessions.pause(id));
        assertConflict(() -> as(1, () -> sessions.resume(id)));
        mvc.perform(get("/api/training-sessions/" + id).header("Authorization", bearer(coachToken))).andExpect(status().isOk());
        mvc.perform(post("/api/training-sessions/" + id + "/complete").header("Authorization", bearer(athleteToken))).andExpect(status().isUnauthorized());
        as(1, () -> sessions.complete(id));
        assertThat(jdbc.queryForObject("SELECT state FROM training_session WHERE id = ?", String.class, id)).isEqualTo("COMPLETED");
    }

    @Test void persistedActiveIntervalReconstructsDurationAndBackwardClockRollsBack() {
        long id = as(1, () -> sessions.start(3, intensity()).id());
        when(clock.instant()).thenReturn(t.plusSeconds(120));
        assertThat(as(1, () -> sessions.get(id)).activeDurationMs()).isEqualTo(120000);
        assertThat(jdbc.queryForObject("SELECT accumulated_active_duration_ms FROM training_session WHERE id = ?", Long.class, id)).isZero();
        when(clock.instant()).thenReturn(t.minusSeconds(1));
        assertConflict(() -> as(1, () -> sessions.pause(id)));
        assertThat(jdbc.queryForObject("SELECT state FROM training_session WHERE id = ?", String.class, id)).isEqualTo("ACTIVE");
    }

    @Test void recoveryWaitsForConcurrentPauseAndResumeBeforeSamplingTime() throws Exception {
        long id = as(1, () -> sessions.start(3, intensity())).id();
        try (var pool = Executors.newSingleThreadExecutor()) {
            for (boolean pause : new boolean[]{true, false}) {
                Instant commandTime = t.plusSeconds(pause ? 10 : 30);
                when(clock.instant()).thenReturn(commandTime);
                var pending = transactions.execute(tx -> {
                    as(1, () -> pause ? sessions.pause(id) : sessions.resume(id));
                    int writer = jdbc.queryForObject("select pg_backend_pid()", Integer.class);
                    var read = pool.submit(() -> as(3, () -> pause ? sessions.current(3) : sessions.get(id)));
                    await().atMost(Duration.ofSeconds(5)).until(() -> jdbc.queryForObject("""
                            select exists(select from pg_stat_activity where ? = any(pg_blocking_pids(pid)))
                            """, Boolean.class, writer));
                    when(clock.instant()).thenReturn(commandTime.plusSeconds(2));
                    return read;
                });
                var snapshot = pending.get(5, TimeUnit.SECONDS);
                assertThat(snapshot.state()).isEqualTo(pause ? SessionState.PAUSED : SessionState.ACTIVE);
                assertThat(snapshot.asOf()).isEqualTo(commandTime.plusSeconds(2));
                assertThat(snapshot.activeDurationMs()).isEqualTo(pause ? 10_000L : 12_000L);
            }
        }
    }

    @Test void simultaneousCoachAndAthleteRestStartsCreateOneSession() throws Exception {
        String path = "/api/athletes/3/sessions";
        var gate = new CyclicBarrier(2);
        try (var pool = Executors.newFixedThreadPool(2)) {
            var results = new ArrayList<Future<Integer>>();
            for (String token : List.of(coachToken, athleteToken)) {
                results.add(pool.submit(() -> {
                    gate.await(10, TimeUnit.SECONDS);
                    return mvc.perform(post(path).header("Authorization", bearer(token))
                                    .contentType(MediaType.APPLICATION_JSON).content("{\"intensity\":\"RUNNING\"}"))
                            .andReturn().getResponse().getStatus();
                }));
            }
            assertThat(List.of(results.getFirst().get(20, TimeUnit.SECONDS), results.getLast().get(20, TimeUnit.SECONDS)))
                    .containsExactlyInAnyOrder(201, 409);
        }
        // queryForObject also fails if more than one row survived.
        Long id = jdbc.queryForObject("select id from training_session where athlete_id=3 and state <> 'COMPLETED'", Long.class);
        for (String token : List.of(coachToken, athleteToken)) {
            mvc.perform(get(path + "/current").header("Authorization", bearer(token)))
                    .andExpect(status().isOk()).andExpect(jsonPath("$.id").value(id.intValue()))
                    .andExpect(jsonPath("$.state").value("ACTIVE"));
        }
    }

    @Test void zeroDurationWithMeasurementHasNoAverageSpeed() throws Exception {
        as(1, () -> sessions.start(3, intensity()));
        jdbc.update("""
                insert into measurement (sample_id, session_id, recorded_at, received_at, heart_rate_bpm, speed_mps, distance_m)
                select gen_random_uuid(), id, started_at, started_at, 85, 0, 0 from training_session where id=1
                """);
        as(1, () -> sessions.complete(1));
        mvc.perform(get("/api/athletes/3/sessions/history/1").header("Authorization", bearer(athleteToken)))
                .andExpect(status().isOk()).andExpect(jsonPath("$.session.activeDurationMs").value(0))
                .andExpect(jsonPath("$.distanceM").value(0)).andExpect(jsonPath("$.averageHr").value(85.0))
                .andExpect(jsonPath("$.points.length()").value(1))
                .andExpect(jsonPath("$.averageSpeedMps").hasJsonPath())
                .andExpect(jsonPath("$.averageSpeedMps").value(org.hamcrest.Matchers.nullValue()));
    }

    @Test void concurrentStartsAndCommandsPreserveUniquenessAndDuration() throws Exception {
        List<Integer> starts = race(() -> { sessions.start(3, intensity()); return 200; }, () -> { sessions.start(3, intensity()); return 200; });
        assertThat(starts).containsExactlyInAnyOrder(200, 409);
        long id = jdbc.queryForObject("SELECT id FROM training_session WHERE athlete_id = 3", Long.class);
        when(clock.instant()).thenReturn(t.plusSeconds(10));
        assertThat(race(() -> { sessions.pause(id); return 200; }, () -> { sessions.pause(id); return 200; }))
                .containsExactlyInAnyOrder(200, 409);
        assertThat(jdbc.queryForObject("SELECT accumulated_active_duration_ms FROM training_session WHERE id = ?", Long.class, id)).isEqualTo(10000);
        assertThat(race(() -> { sessions.resume(id); return 200; }, () -> { sessions.resume(id); return 200; }))
                .containsExactlyInAnyOrder(200, 409);
        when(clock.instant()).thenReturn(t.plusSeconds(20));
        assertThat(race(() -> { sessions.pause(id); return 200; }, () -> { sessions.complete(id); return 200; }))
                .contains(200).allMatch(status -> status == 200 || status == 409);
        assertThat(jdbc.queryForObject("SELECT state FROM training_session WHERE id = ?", String.class, id)).isEqualTo("COMPLETED");
        assertThat(jdbc.queryForObject("SELECT accumulated_active_duration_ms FROM training_session WHERE id = ?", Long.class, id)).isEqualTo(20000);
    }

    @Test void concurrentDeactivationAndStartOrResumeLeaveAccountDisabledAndSessionConsistent() throws Exception {
        assertThat(race(() -> { sessions.start(3, intensity()); return 200; }, () -> { athletes.deactivate(3); return 200; }))
                .contains(200).allMatch(status -> status == 200 || status == 409);
        assertThat(jdbc.queryForObject("SELECT enabled FROM app_user WHERE id = 3", Boolean.class)).isFalse();
        assertConflict(() -> as(1, () -> sessions.start(3, intensity())));
        jdbc.update("UPDATE app_user SET enabled = true WHERE id = 3");
        var current = jdbc.queryForList("SELECT id FROM training_session WHERE athlete_id = 3", Long.class);
        long id = current.isEmpty() ? as(1, () -> sessions.start(3, intensity()).id()) : current.getFirst();
        as(1, () -> sessions.pause(id));
        assertThat(race(() -> { sessions.resume(id); return 200; }, () -> { athletes.deactivate(3); return 200; }))
                .contains(200).allMatch(status -> status == 200 || status == 409);
        assertThat(jdbc.queryForObject("SELECT enabled FROM app_user WHERE id = 3", Boolean.class)).isFalse();
        assertConflict(() -> as(1, () -> sessions.resume(id)));
        as(1, () -> sessions.complete(id));
    }

    List<Integer> race(Supplier<Integer> first, Supplier<Integer> second) throws Exception {
        try (var executor = Executors.newFixedThreadPool(2)) {
            var ready = new CountDownLatch(2);
            var go = new CountDownLatch(1);
            List<Future<Integer>> futures = new ArrayList<>();
            for (var action : List.of(first, second)) {
                futures.add(executor.submit(() -> {
                    ready.countDown();
                    if (!go.await(10, TimeUnit.SECONDS)) throw new IllegalStateException("Race start timed out");
                    try { return as(1, action); }
                    catch (ResponseStatusException exception) { return exception.getStatusCode().value(); }
                }));
            }
            assertThat(ready.await(10, TimeUnit.SECONDS)).isTrue();
            go.countDown();
            List<Integer> results = new ArrayList<>();
            for (var future : futures) results.add(future.get(20, TimeUnit.SECONDS));
            return results;
        }
    }
    void assertConflict(Runnable action) {
        assertThatThrownBy(action::run).isInstanceOf(ResponseStatusException.class)
                .extracting(e -> ((ResponseStatusException) e).getStatusCode().value()).isEqualTo(409);
    }
}
