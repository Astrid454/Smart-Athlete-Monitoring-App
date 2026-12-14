package com.smartathlete.backend.measurement;

import com.smartathlete.backend.auth.AuthService;
import java.net.URI;
import java.net.http.*;
import java.time.*;
import java.util.UUID;
import java.util.concurrent.*;
import org.junit.jupiter.api.*;
import org.junit.jupiter.api.condition.EnabledIfSystemProperty;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.boot.testcontainers.service.connection.ServiceConnection;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.testcontainers.junit.jupiter.*;
import org.testcontainers.postgresql.PostgreSQLContainer;
import static org.assertj.core.api.Assertions.*;
import static org.awaitility.Awaitility.await;

@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
@Testcontainers
class MeasurementIntegrationTests {
    @Container @ServiceConnection
    static final PostgreSQLContainer postgres = new PostgreSQLContainer("postgres:17.9");
    static final String key = UUID.randomUUID().toString();
    static final String POST = "/simulator/measurements";
    static final String GET = "/simulator/sessions";
    static final String SESSION = "/training-sessions/1/";
    @DynamicPropertySource
    static void properties(DynamicPropertyRegistry registry) {
        registry.add("SIMULATOR_API_KEY", () -> key);
    }

    @LocalServerPort int port;
    @Autowired JdbcTemplate db;
    @Autowired AuthService auth;
    @Autowired MeasurementService measurements;
    @Autowired org.springframework.transaction.support.TransactionTemplate transactions;
    @Autowired PasswordEncoder passwords;
    final HttpClient http = HttpClient.newHttpClient();
    String jwt;

    @BeforeEach void setup() throws Exception {
        db.execute("truncate heart_rate_alert, measurement, training_session, app_user restart identity");
        String hash = passwords.encode("fixture-password");
        db.update("""
                insert into app_user(email,password_hash,full_name,role,created_at)
                values ('coach@example.test',?,'Coach','COACH',now())
                """, hash);
        db.update("""
                insert into app_user(email,password_hash,full_name,role,coach_id,heart_rate_threshold_bpm,created_at)
                values ('a@example.test',?,'First','ATHLETE',1,170,now()),
                       ('b@example.test',?,'Second','ATHLETE',1,170,now())
                """, hash, hash);
        jwt = auth.login("coach@example.test", "fixture-password").accessToken();
        for (int id : new int[]{2, 3}) {
            call("/athletes/" + id + "/sessions", jwt, "{\"intensity\":\"RUNNING\"}", 201);
        }
    }

    HttpResponse<String> send(String path, String token, String body) throws Exception {
        var request = HttpRequest.newBuilder(URI.create("http://localhost:" + port + "/api" + path))
                .timeout(Duration.ofSeconds(10)).header("Content-Type", "application/json");
        if (token != null) request.header("Authorization", "Bearer " + token);
        if (body != null) request.method(path.endsWith("intensity") ? "PUT" : "POST",
                HttpRequest.BodyPublishers.ofString(body));
        return http.send(request.build(), HttpResponse.BodyHandlers.ofString());
    }

    String call(String path, String token, String body, int expected) throws Exception {
        var response = send(path, token, body);
        assertThat(response.statusCode()).as(path + " " + response.body()).isEqualTo(expected);
        return response.body();
    }

    String reading(Instant time) {
        return """
                {"sampleId":"%s","sessionId":1,"recordedAt":"%s","heartRateBpm":185,
                 "speedMps":3.88888888888,"distanceM":12.3456}
                """.formatted(UUID.randomUUID(), time);
    }

    int count(int session) {
        return db.queryForObject("select count(*) from measurement where session_id=?", Integer.class, session);
    }

    @Test void authenticationAndValidation() throws Exception {
        call(GET, null, null, 401);
        call(GET, jwt, null, 401);
        call(POST, "wrong", "{}", 401);
        call(SESSION + "pause", key, "", 401);
        call(POST, key, "{}", 400);
        String valid = reading(Instant.now());
        call(POST, key, valid.replace("185,", "230,"), 400);
        call(POST, key, valid.replace("3.88888888888", "-1"), 400);
        call(POST, key, valid.replace("12.3456", "-1"), 400);
        call(POST, key, valid.replace("sessionId\":1", "sessionId\":999"), 404);
        call(POST, key, reading(Instant.now().plusSeconds(60)), 409);
        assertThat(count(1)).isZero();
    }

    @Test void measurementBoundsAreEnforcedBeforePersistence() throws Exception {
        Instant now = Instant.now();
        String valid = reading(now);
        call(POST, key, valid.replace(":185,", ":39,"), 400);
        call(POST, key, valid.replace("3.88888888888", "8.334"), 400);
        call(POST, key, valid.replace("12.3456", "1000000000"), 400);
        call(POST, key, valid.replace("\"sessionId\":1", "\"sessionId\":0"), 400);
        call(POST, key, reading(Instant.EPOCH), 409);
        assertThat(count(1)).isZero();
        assertThat(alerts()).isZero();

        call(POST, key, valid.replace(":185,", ":40,").replace("3.88888888888", "0"), 201);
        call(POST, key, reading(now.plusMillis(1)).replace(":185,", ":220,")
                .replace("3.88888888888", "8.333333333333334").replace("12.3456", "999999999.999"), 201);
        assertThat(count(1)).isEqualTo(2);
        assertThat(alerts()).isOne();
    }

    @Test void deactivationPreservesCompletedSessionMeasurementsAndAlerts() throws Exception {
        String athlete = auth.login("a@example.test", "fixture-password").accessToken();
        Instant now = Instant.now();
        call(POST, key, reading(now).replace(":185,", ":145,").replace("12.3456", "5"), 201);
        call(POST, key, reading(now.plusMillis(1)), 201);
        call(SESSION + "complete", jwt, "", 200);
        String history = "/athletes/2/sessions/history";
        var json = tools.jackson.databind.json.JsonMapper.builder().build();
        var before = json.readTree(call(history + "/1", athlete, null, 200));
        assertThat(before.path("points").size()).isEqualTo(2);
        assertThat(before.path("alerts").size()).isOne();
        assertThat(before.path("averageHr").asDouble()).isEqualTo(165);
        assertThat(before.path("maximumHr").asInt()).isEqualTo(185);
        assertThat(before.path("distanceM").asDouble()).isEqualTo(12.346);

        var deactivate = HttpRequest.newBuilder(URI.create("http://localhost:" + port + "/api/athletes/2"))
                .timeout(Duration.ofSeconds(10)).header("Authorization", "Bearer " + jwt).DELETE().build();
        assertThat(http.send(deactivate, HttpResponse.BodyHandlers.discarding()).statusCode()).isEqualTo(204);
        call(history + "/1", athlete, null, 401);
        assertThat(json.readTree(call(history, jwt, null, 200)).at("/sessions/0/id").asInt()).isOne();
        var after = json.readTree(call(history + "/1", jwt, null, 200));
        for (String field : new String[]{"points", "alerts", "averageHr", "maximumHr", "distanceM", "averageSpeedMps"}) {
            assertThat(after.path(field)).as(field).isEqualTo(before.path(field));
        }
        assertThat(after.at("/session/activeDurationMs")).isEqualTo(before.at("/session/activeDurationMs"));
    }

    @Test void rejectsFractionalSessionIdAndBpmBeforePersistence() throws Exception {
        String valid = reading(Instant.now());
        call(POST, key, valid.replace("\"sessionId\":1", "\"sessionId\":1.5"), 400);
        call(POST, key, valid.replace("\"heartRateBpm\":185", "\"heartRateBpm\":185.5"), 400);
        assertThat(count(1)).isZero();
        call(POST, key, valid, 201);
    }

    @Test void pauseAndResumeWaitForSnapshotBeforeChangingActiveDuration() throws Exception {
        try (var pool = Executors.newSingleThreadExecutor()) {
            for (String command : new String[]{"pause", "resume"}) {
                // Keep the snapshot transaction open until PostgreSQL confirms the command is waiting.
                var pending = transactions.execute(tx -> {
                    var snapshot = measurements.snapshot();
                    int reader = db.queryForObject("select pg_backend_pid()", Integer.class);
                    var change = pool.submit(() -> call(SESSION + command, jwt, "", 200));
                    await().atMost(Duration.ofSeconds(5)).until(() -> db.queryForObject("""
                            select exists(select from pg_stat_activity
                            where ? = any(pg_blocking_pids(pid)))
                            """, Boolean.class, reader));
                    var session = snapshot.sessions().stream().filter(s -> s.sessionId() == 1).findFirst().orElseThrow();
                    assertThat(session.state().name()).isEqualTo(command.equals("pause") ? "ACTIVE" : "PAUSED");
                    return change;
                });
                pending.get(5, TimeUnit.SECONDS);
            }
        }
    }

    @Test void orderedAndIdempotentAcrossPauseAndStop() throws Exception {
        Instant now = Instant.now();
        String body = reading(now);
        String receipt = call(POST, key, body, 201);
        call(POST, key, reading(now), 409);
        call(POST, key, reading(Instant.now()).replace("12.3456", "5"), 409);
        call(POST, key, body.replace("12.3456", "14"), 409);
        call(POST, key, body.replace("sessionId\":1", "sessionId\":2"), 409);
        String old = reading(Instant.now());
        call(SESSION + "pause", jwt, "", 200);
        assertThat(call(GET, key, null, 200)).contains("PAUSED", "12.346");
        assertThat(call(POST, key, body, 200)).isEqualTo(receipt);
        call(POST, key, old, 409);
        call(SESSION + "resume", jwt, "", 200);
        call(POST, key, old, 409);
        call(SESSION + "complete", jwt, "", 200);
        assertThat(call(POST, key, body, 200)).isEqualTo(receipt);
        call(POST, key, reading(Instant.now()), 409);
        assertThat(count(1)).isOne();
        assertThat(count(2)).isZero();
    }

    int alerts() {
        return db.queryForObject("select count(*) from heart_rate_alert", Integer.class);
    }

    @Test void detectsOnlyNewViolationsUsingTheSessionSnapshot() throws Exception {
        db.update("update app_user set heart_rate_threshold_bpm=190 where id=2");
        Instant time = Instant.now();
        call(POST, key, reading(time).replace(":185", ":170"), 201);
        assertThat(alerts()).isZero();
        String first = reading(time.plusMillis(1));
        call(POST, key, first, 201);
        call(POST, key, reading(time.plusMillis(2)), 201);
        call(POST, key, reading(time).replace(":185", ":145"), 409);
        call(SESSION + "pause", jwt, "", 200);
        call(POST, key, first, 200);
        call(SESSION + "resume", jwt, "", 200);
        Instant resumed = Instant.now().plusMillis(5);
        call(POST, key, reading(resumed), 201);
        assertThat(alerts()).isOne();
        call(POST, key, reading(resumed.plusMillis(1)).replace(":185", ":170"), 201);
        call(POST, key, first, 200);
        call(POST, key, reading(resumed.plusMillis(2)), 201);
        assertThat(alerts()).isEqualTo(2);
        assertThat(db.queryForObject("select state from training_session where id=1", String.class)).isEqualTo("ACTIVE");
        call(SESSION + "complete", jwt, "", 200);
        call(POST, key, first, 200);
        String path = "/athletes/2/alerts";
        String history = call(path, jwt, null, 200);
        assertThat(history).contains("\"thresholdBpm\":170", "\"heartRateBpm\":185", "\"sessionId\":1", "\"athleteId\":2");
        assertThat(call(path, auth.login("a@example.test", "fixture-password").accessToken(), null, 200)).isEqualTo(history);
        assertThat(call("/athletes/3/alerts", jwt, null, 200)).isEqualTo("[]");
        call(path, null, null, 401);
        call(path, auth.login("b@example.test", "fixture-password").accessToken(), null, 404);
        assertThat(alerts()).isEqualTo(2);
    }

    @Test void historyReturnsNewestTwentyAcrossSessions() throws Exception {
        Instant time = Instant.now();
        for (int i = 0; i < 21; i++) {
            call(POST, key, reading(time.plusMillis(2 * i)), 201);
            call(POST, key, reading(time.plusMillis(2 * i + 1)).replace(":185", ":155"), 201);
        }
        call(SESSION + "complete", jwt, "", 200);
        call("/athletes/2/sessions", jwt, "{\"intensity\":\"RUNNING\"}", 201);
        call(POST, key, reading(Instant.now()).replace("sessionId\":1", "sessionId\":3"), 201);
        var history = tools.jackson.databind.json.JsonMapper.builder().build()
                .readTree(call("/athletes/2/alerts", jwt, null, 200));
        assertThat(history.size()).isEqualTo(20);
        assertThat(history.at("/0/sessionId").asLong()).isEqualTo(3);
        assertThat(history.at("/19/alertId").asLong()).isEqualTo(3);
    }

    @Test void simultaneousRetriesStoreOnlyOneRow() throws Exception {
        String body = reading(Instant.now());
        try (var pool = Executors.newVirtualThreadPerTaskExecutor()) {
            Callable<Integer> send = () -> send(POST, key, body).statusCode();
            var a = pool.submit(send);
            var b = pool.submit(send);
            assertThat(java.util.List.of(a.get(), b.get())).containsExactlyInAnyOrder(200, 201);
        }
        assertThat(count(1)).isOne();
        assertThat(alerts()).isOne();
    }

    @Test void concurrentPauseOrCompletionOrdersWritesAgainstSessionLock() throws Exception {
        try (var pool = Executors.newVirtualThreadPerTaskExecutor()) {
            for (String command : new String[]{"pause", "complete"}) {
                var gate = new CyclicBarrier(2);
                String sample = reading(Instant.now());
                int before = count(1);
                var write = pool.submit(() -> {
                    gate.await(5, TimeUnit.SECONDS);
                    return send(POST, key, sample).statusCode();
                });
                gate.await(5, TimeUnit.SECONDS);
                call(SESSION + command, jwt, "", 200);
                int status = write.get();
                assertThat(status).isIn(201, 409);
                assertThat(count(1)).isEqualTo(before + (status == 201 ? 1 : 0));
                call(POST, key, reading(Instant.now()), 409);
                if (command.equals("pause")) call(SESSION + "resume", jwt, "", 200);
            }
        }
    }

    @Test @EnabledIfSystemProperty(named = "simulator.jar", matches = ".+")
    void twoAthletesWithRealSimulator() throws Exception {
        var builder = new ProcessBuilder("java", "-Dathlete.3.scenario=HIGH_HEART_RATE",
                "-jar", System.getProperty("simulator.jar"), "--connected")
                .redirectErrorStream(true).redirectOutput(new java.io.File("target/simulator-e2e.log"));
        builder.environment().put("SIMULATOR_API_KEY", key);
        builder.environment().put("SIMULATOR_BASE_URL", "http://localhost:" + port);
        Process process = builder.start();
        try {
            await().atMost(Duration.ofSeconds(20)).until(() -> count(1) >= 2 && count(2) >= 2);
            call(SESSION + "pause", jwt, "", 200);
            int paused = count(1);
            int other = count(2);
            await().atMost(Duration.ofSeconds(10)).until(() -> count(2) >= other + 2);
            assertThat(count(1)).isEqualTo(paused);
            call(SESSION + "intensity", jwt, "{\"intensity\":\"WALKING\"}", 200);
            call(SESSION + "resume", jwt, "", 200);
            await().atMost(Duration.ofSeconds(16)).until(() -> db.queryForObject(
                    "select min(speed_mps) from measurement where session_id=1", Double.class) < 3);
            call(SESSION + "complete", jwt, "", 200);
            int stopped = count(1);
            await().atMost(Duration.ofSeconds(45)).until(() -> db.queryForObject(
                    "select max(heart_rate_bpm) from measurement where session_id=2", Integer.class) >= 183);
            assertThat(count(1)).isEqualTo(stopped);
            call("/training-sessions/2/complete", jwt, "", 200);
            assertThat(call(GET, key, null, 200)).contains("\"sessions\":[]");
            assertThat(db.queryForObject("""
                    select count(*) from (select distance_m, lag(distance_m) over
                    (partition by session_id order by recorded_at) prev from measurement) m where distance_m < prev
                    """, Integer.class)).isZero();
            assertThat(db.queryForObject("select max(heart_rate_bpm) from measurement where session_id=1",
                    Integer.class)).isLessThan(170);
            System.out.println("PostgreSQL demo " + db.queryForList("""
                    select s.id, s.athlete_id, s.state, count(*) samples, max(m.heart_rate_bpm) peak_bpm,
                    max(m.distance_m) distance_m from measurement m join training_session s on s.id=m.session_id
                    group by s.id order by s.id
                    """));
        } finally {
            process.destroy();
            if (!process.waitFor(5, TimeUnit.SECONDS)) process.destroyForcibly();
        }
    }
}
