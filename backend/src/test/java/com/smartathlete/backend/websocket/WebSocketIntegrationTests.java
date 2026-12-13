package com.smartathlete.backend.websocket;

import com.smartathlete.backend.auth.AuthService;
import com.smartathlete.backend.training.*;
import java.lang.reflect.Type;
import java.net.URI;
import java.net.http.*;
import java.time.*;
import java.util.*;
import java.util.concurrent.*;
import org.junit.jupiter.api.*;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.boot.testcontainers.service.connection.ServiceConnection;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.messaging.converter.SimpleMessageConverter;
import org.springframework.messaging.simp.*;
import org.springframework.messaging.simp.broker.SimpleBrokerMessageHandler;
import org.springframework.messaging.simp.stomp.*;
import org.springframework.messaging.support.MessageBuilder;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.transaction.support.TransactionTemplate;
import org.springframework.web.socket.client.standard.StandardWebSocketClient;
import org.springframework.web.socket.messaging.WebSocketStompClient;
import org.testcontainers.junit.jupiter.*;
import org.testcontainers.postgresql.PostgreSQLContainer;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;
import static org.assertj.core.api.Assertions.*;
import static org.awaitility.Awaitility.await;
import static com.smartathlete.backend.websocket.WebSocketEvents.*;

@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
@Testcontainers
class WebSocketIntegrationTests {
    @Container @ServiceConnection
    static final PostgreSQLContainer postgres = new PostgreSQLContainer("postgres:17.9");
    static final String key = UUID.randomUUID().toString();
    static final String ALERTS = "/topic/athletes/2/alerts";
    static final String STATE = "/topic/athletes/2/sessions";
    static final String DATA = "/topic/sessions/1/measurements";
    static final String COMMAND = "/training-sessions/1/";
    static final String RUNNING = "{\"intensity\":\"RUNNING\"}";
    static final String WALKING = "{\"intensity\":\"WALKING\"}";

    @DynamicPropertySource
    static void properties(DynamicPropertyRegistry registry) {
        registry.add("SIMULATOR_API_KEY", () -> key);
    }

    @LocalServerPort int port;
    @Autowired JdbcTemplate db;
    @Autowired AuthService auth;
    @Autowired PasswordEncoder passwords;
    @Autowired SimpleBrokerMessageHandler broker;
    @Autowired TransactionTemplate tx;
    @Autowired ApplicationEventPublisher events;
    final JsonMapper json = JsonMapper.builder().build();
    final HttpClient http = HttpClient.newHttpClient();
    final WebSocketStompClient client = new WebSocketStompClient(new StandardWebSocketClient());
    final List<Subscriber> connections = new ArrayList<>();
    String coach;
    String athlete;

    @BeforeEach void setup() {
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
        db.update("""
                insert into app_user(email,password_hash,full_name,role,created_at)
                values ('other@example.test',?,'Other Coach','COACH',now())
                """, hash);
        coach = login("coach");
        athlete = login("a");
        client.setMessageConverter(new SimpleMessageConverter());
        client.start();
    }

    String login(String name) {
        return auth.login(name + "@example.test", "fixture-password").accessToken();
    }

    @AfterEach void close() {
        // Spring closes the transport after ERROR. Do not send DISCONNECT during that close.
        for (var subscriber : connections) {
            if (!subscriber.error.isDone() && subscriber.session.isConnected()) subscriber.session.disconnect();
        }
        client.stop();
        http.close();
    }

    class Subscriber extends StompSessionHandlerAdapter {
        final BlockingQueue<JsonNode> received = new LinkedBlockingQueue<>();
        final CompletableFuture<String> error = new CompletableFuture<>();
        StompSession session;

        Subscriber(String token) throws Exception {
            var headers = new StompHeaders();
            if (token != null) headers.set("Authorization", "Bearer " + token);
            var connected = client.connectAsync(URI.create("ws://localhost:" + port + "/ws"), null, headers, this);
            error.thenAccept(reason -> connected.completeExceptionally(new IllegalStateException(reason)));
            session = connected.get(5, TimeUnit.SECONDS);
            connections.add(this);
        }

        void subscribe(String destination) { session.subscribe(destination, this); }

        @Override public Type getPayloadType(StompHeaders headers) { return byte[].class; }
        @Override public void handleException(StompSession session, StompCommand command, StompHeaders headers,
                                              byte[] payload, Throwable exception) {
            error.completeExceptionally(exception);
            System.err.println("STOMP client failure: " + exception.getClass().getSimpleName());
        }
        @Override public void handleFrame(StompHeaders headers, Object payload) {
            if (headers.getDestination() == null) error.complete(headers.getFirst("message"));
            else received.add(json.readTree((byte[]) payload));
        }

        JsonNode next(String type) throws Exception {
            var event = received.poll(5, TimeUnit.SECONDS);
            assertThat(event).as(type).isNotNull();
            assertThat(event.path("type").asString()).isEqualTo(type);
            return event;
        }
    }

    void subscribed(String destination, int count) {
        var headers = SimpMessageHeaderAccessor.create(SimpMessageType.MESSAGE);
        headers.setDestination(destination);
        var probe = MessageBuilder.createMessage(new byte[0], headers.getMessageHeaders());
        await().atMost(Duration.ofSeconds(5)).until(() ->
                broker.getSubscriptionRegistry().findSubscriptions(probe).size() == count);
    }

    void call(String path, String token, String body, int expected) throws Exception {
        var request = HttpRequest.newBuilder(URI.create("http://localhost:" + port + "/api" + path))
                .header("Authorization", "Bearer " + token).header("Content-Type", "application/json")
                .timeout(Duration.ofSeconds(5)).method(path.endsWith("intensity") ? "PUT" : "POST",
                        HttpRequest.BodyPublishers.ofString(body)).build();
        assertThat(http.send(request, HttpResponse.BodyHandlers.discarding()).statusCode()).isEqualTo(expected);
    }

    JsonNode both(Subscriber first, Subscriber second, String type) throws Exception {
        var event = first.next(type);
        assertThat(second.next(type)).isEqualTo(event);
        System.out.println("WS DEMO Coach + Athlete: " + event);
        return event;
    }

    @Test void deliversCommittedChangesToCoachAndAthleteOnce() throws Exception {
        var c = new Subscriber(coach);
        var a = new Subscriber(athlete);
        c.subscribe(STATE);
        a.subscribe(STATE);
        subscribed(STATE, 2);
        call("/athletes/2/sessions", coach, RUNNING, 201);
        var started = both(c, a, "SESSION_STARTED").path("session");
        assertThat(started.path("id").asLong()).isEqualTo(1);
        c.subscribe(DATA);
        a.subscribe(DATA);
        subscribed(DATA, 2);
        String sample = """
                {"sampleId":"%s","sessionId":1,"recordedAt":"%s","heartRateBpm":155,
                 "speedMps":3.88888888888,"distanceM":12.3456}
                """.formatted(UUID.randomUUID(), Instant.now());
        call("/simulator/measurements", key, sample, 201);
        var reading = both(c, a, "MEASUREMENT_RECORDED");
        assertThat(reading.path("athleteId").asLong()).isEqualTo(2);
        assertThat(reading.path("distanceM").asDouble()).isEqualTo(12.346);
        call("/simulator/measurements", key, sample, 200);
        call(COMMAND + "pause", athlete, "", 200);
        both(c, a, "SESSION_PAUSED");
        call(COMMAND + "pause", athlete, "", 409);
        call(COMMAND + "intensity", coach, RUNNING, 200);
        call(COMMAND + "intensity", coach, WALKING, 200);
        assertThat(both(c, a, "INTENSITY_CHANGED").at("/session/intensity").asString()).isEqualTo("WALKING");
        call(COMMAND + "resume", coach, "", 200);
        both(c, a, "SESSION_RESUMED");
        call(COMMAND + "complete", athlete, "", 200);
        both(c, a, "SESSION_COMPLETED");
        assertThat(c.received.poll(300, TimeUnit.MILLISECONDS)).isNull();
        assertThat(a.received).isEmpty();
    }

    @Test void deliversOneCommittedAlertToBothSubscribers() throws Exception {
        var c = new Subscriber(coach);
        var a = new Subscriber(athlete);
        c.subscribe(ALERTS);
        a.subscribe(ALERTS);
        subscribed(ALERTS, 2);
        call("/athletes/2/sessions", coach, RUNNING, 201);
        String sample = """
                {"sampleId":"%s","sessionId":1,"recordedAt":"%s","heartRateBpm":175,"speedMps":2,"distanceM":1}
                """.formatted(UUID.randomUUID(), Instant.now());
        call("/simulator/measurements", key, sample, 201);
        var alert = both(c, a, "HEART_RATE_ALERT").path("alert");
        assertThat(alert.path("heartRateBpm").asInt()).isEqualTo(175);
        assertThat(alert.path("thresholdBpm").asInt()).isEqualTo(170);
        assertThat(alert.path("alertId").asLong()).isEqualTo(db.queryForObject("select id from heart_rate_alert", Long.class));
        call("/simulator/measurements", key, sample, 200);
        tx.executeWithoutResult(status -> {
            var rolledBack = new com.smartathlete.backend.alerts.AlertResponse(
                    99, 2, 1, 99, 180, (short) 170, Instant.now(), Instant.now());
            events.publishEvent(new AlertEvent(EventType.HEART_RATE_ALERT, rolledBack));
            status.setRollbackOnly();
        });
        assertThat(c.received.poll(300, TimeUnit.MILLISECONDS)).isNull();
        assertThat(a.received).isEmpty();
    }

    @Test void rejectsMissingInvalidAndSimulatorCredentials() {
        for (String token : new String[]{null, "invalid", key}) {
            assertThatThrownBy(() -> new Subscriber(token)).isInstanceOf(ExecutionException.class);
        }
    }

    @Test void rejectsUnauthorizedTopicsAndClientPublishing() throws Exception {
        call("/athletes/2/sessions", coach, RUNNING, 201);
        String loginB = login("b");
        for (String token : List.of(loginB, login("other"))) {
            for (String destination : List.of(STATE, DATA, ALERTS)) {
                var denied = new Subscriber(token);
                denied.subscribe(destination);
                assertThat(denied.error.get(5, TimeUnit.SECONDS)).isNotBlank().doesNotContain(token);
                assertThat(denied.received).isEmpty();
                System.out.println("WS DEMO Rejected " + (token.equals(loginB) ? "other athlete" : "unassigned coach") + " on " + destination);
            }
        }
        for (String destination : List.of("/topic/athletes/*/sessions", "/topic/unknown", "/topic/sessions/99/measurements")) {
            var invalid = new Subscriber(coach);
            invalid.subscribe(destination);
            assertThat(invalid.error.get(5, TimeUnit.SECONDS)).isNotBlank();
        }
        var sender = new Subscriber(coach);
        sender.session.send(STATE, new byte[]{1});
        assertThat(sender.error.get(5, TimeUnit.SECONDS)).isNotBlank();
    }

    @Test void existingCoachSubscriptionLosesAccessAfterReassignment() throws Exception {
        var c = new Subscriber(coach);
        var a = new Subscriber(athlete);
        c.subscribe(STATE);
        a.subscribe(STATE);
        subscribed(STATE, 2);
        call("/athletes/2/sessions", coach, RUNNING, 201);
        both(c, a, "SESSION_STARTED");
        db.update("update app_user set coach_id=4 where id=2");
        call(COMMAND + "pause", athlete, "", 200);
        a.next("SESSION_PAUSED");
        assertThat(c.received.poll(500, TimeUnit.MILLISECONDS)).isNull();
        c.session.disconnect();
        call(COMMAND + "resume", athlete, "", 200);
        a.next("SESSION_RESUMED");
    }

    @Test void rollbackAndRevokedAccessDoNotDeliver() throws Exception {
        var c = new Subscriber(coach);
        var a = new Subscriber(athlete);
        c.subscribe(STATE);
        a.subscribe(STATE);
        subscribed(STATE, 2);
        tx.executeWithoutResult(status -> {
            var snapshot = new SessionDtos.SessionResponse(99L, 2L, SessionState.ACTIVE,
                    Intensity.RUNNING, Instant.now(), null, (short) 170, 0, Instant.now());
            events.publishEvent(new TrainingSessionEvent(EventType.SESSION_STARTED, snapshot));
            status.setRollbackOnly();
        });
        assertThat(c.received.poll(300, TimeUnit.MILLISECONDS)).isNull();
        assertThat(a.received).isEmpty();
        call("/athletes/2/sessions", coach, RUNNING, 201);
        assertThat(both(c, a, "SESSION_STARTED").at("/session/id").asLong()).isEqualTo(1);
        db.update("update app_user set enabled=false where id=2");
        assertThatThrownBy(() -> new Subscriber(athlete)).isInstanceOf(ExecutionException.class);
        call(COMMAND + "pause", coach, "", 200);
        c.next("SESSION_PAUSED");
        assertThat(a.received.poll(500, TimeUnit.MILLISECONDS)).isNull();
        c.session.disconnect();
        call(COMMAND + "complete", coach, "", 200);
        assertThat(db.queryForObject("select state from training_session where id=1", String.class)).isEqualTo("COMPLETED");
    }
}
