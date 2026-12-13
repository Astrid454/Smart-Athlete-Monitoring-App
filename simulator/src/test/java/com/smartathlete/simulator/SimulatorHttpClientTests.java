package com.smartathlete.simulator;

import com.sun.net.httpserver.HttpServer;
import java.net.*;
import java.time.Instant;
import java.util.*;
import java.util.concurrent.*;
import java.util.concurrent.atomic.AtomicInteger;
import org.junit.jupiter.api.*;
import static org.junit.jupiter.api.Assertions.*;

class SimulatorHttpClientTests {
    private final String key = UUID.randomUUID().toString();
    private HttpServer server;
    private SimulatorHttpClient client;

    @BeforeEach void setup() throws Exception {
        server = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
        client = new SimulatorHttpClient("http://127.0.0.1:" + server.getAddress().getPort(), key);
    }

    @AfterEach void close() {
        server.stop(0);
        client.close();
    }

    @Test void invalidKeyIsRejectedWithoutIncludingItInTheError() {
        for (String suffix : List.of("\r\n", " ", ":", "\t")) {
            var error = assertThrows(IllegalArgumentException.class,
                    () -> new SimulatorHttpClient("http://localhost", key + suffix));
            assertFalse(error.getMessage().contains(key));
        }
    }

    @Test void authenticationFailurePausesPostsUntilSuccessfulPoll() throws Exception {
        var polls = new AtomicInteger();
        var posts = new AtomicInteger();
        server.createContext("/api/simulator/sessions", exchange -> {
            try (exchange) {
                int status = switch (polls.incrementAndGet()) {
                    case 1 -> 401;
                    case 2 -> 503;
                    case 4 -> 500;
                    default -> 200;
                };
                byte[] body = "{\"asOf\":\"2026-01-01T00:00:00Z\",\"sessions\":[]}".getBytes();
                exchange.sendResponseHeaders(status, body.length);
                exchange.getResponseBody().write(body);
            }
        });
        server.createContext("/api/simulator/measurements", exchange -> {
            try (exchange) {
                exchange.getRequestBody().readAllBytes();
                exchange.sendResponseHeaders(posts.incrementAndGet() == 1 ? 403 : 201, -1);
            }
        });
        server.start();
        var sample = new SensorReading(UUID.randomUUID(), 1, Instant.now(), 155, 3, 10);
        for (int i = 0; i < 2; i++) {
            assertThrows(java.io.IOException.class, client::sessions);
            assertEquals(30_000, client.pollDelayMs(2000));
            client.transmit(sample);
            assertEquals(0, posts.get());
        }
        client.sessions();
        assertEquals(2000, client.pollDelayMs(2000));
        client.transmit(sample);
        assertEquals(30_000, client.pollDelayMs(2000));
        assertThrows(java.io.IOException.class, client::sessions);
        client.transmit(sample);
        assertEquals(1, posts.get());
        client.sessions();
        client.transmit(sample);
        assertEquals(2, posts.get());
    }

    @Test void boundedRetriesPreservePayloadAndPermanentErrorsAreNotRetried() {
        var bodies = new CopyOnWriteArrayList<String>();
        var headers = new CopyOnWriteArrayList<String>();
        server.createContext("/api/simulator/measurements", exchange -> {
            try (exchange) {
                headers.add(exchange.getRequestHeaders().getFirst("Authorization"));
                bodies.add(new String(exchange.getRequestBody().readAllBytes(), java.nio.charset.StandardCharsets.UTF_8));
                exchange.sendResponseHeaders(bodies.size() <= 3 ? 503 : 400, -1);
            }
        });
        server.start();
        var sample = new SensorReading(UUID.randomUUID(), 1, Instant.now(), 155, 3, 10);
        client.transmit(sample);
        assertEquals(3, bodies.size());
        client.transmit(sample);
        assertEquals(4, bodies.size());
        assertEquals(1, new HashSet<>(bodies).size());
        assertTrue(bodies.getFirst().contains(sample.sampleId().toString()));
        assertTrue(headers.stream().allMatch(header -> header.equals("Bearer " + key)));
    }

    @Test void reconnectPreservesLocalStateAndUsesOnlyBackendDurationDelta() throws Exception {
        var polls = new AtomicInteger();
        server.createContext("/api/simulator/sessions", exchange -> {
            try (exchange) {
                int n = polls.incrementAndGet();
                if (n == 2) {
                    exchange.sendResponseHeaders(503, -1);
                    return;
                }
                byte[] body = """
                        {"asOf":"2026-01-01T00:00:0%dZ","sessions":[{"sessionId":1,"athleteId":2,
                        "state":"ACTIVE","intensity":"RUNNING","activeDurationMs":%d,
                        "lastActiveStartedAt":"2026-01-01T00:00:00Z","lastDistanceM":80}]}
                        """.formatted(n * 2, n * 2000).getBytes(java.nio.charset.StandardCharsets.UTF_8);
                exchange.sendResponseHeaders(200, body.length);
                exchange.getResponseBody().write(body);
            }
        });
        server.start();
        var readings = new LinkedBlockingQueue<SensorReading>();
        try (var sync = new SessionSynchronizer(new SimulationConfig(new Properties()), readings::add)) {
            sync.poll(client);
            sync.poll(client);
            assertTrue(readings.isEmpty());
            sync.poll(client);
            var sample = readings.poll(2, TimeUnit.SECONDS);
            assertNotNull(sample);
            assertEquals(80 + 14 / 3.6 * 4, sample.distanceM(), 1e-8);
        }
    }
}
