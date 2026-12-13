package com.smartathlete.simulator;

import java.io.IOException;
import java.net.URI;
import java.net.http.*;
import java.time.*;
import java.util.List;
import tools.jackson.databind.json.JsonMapper;

final class SimulatorHttpClient implements AutoCloseable {
    record Session(long sessionId, long athleteId, SessionState state, Intensity intensity,
                   long activeDurationMs, Instant lastActiveStartedAt, double lastDistanceM) {}
    record Snapshot(Instant asOf, List<Session> sessions) {}

    private final HttpClient http;
    private final JsonMapper json = JsonMapper.builder().build();
    private final URI base;
    private final String key;
    private volatile boolean unauthorized;

    SimulatorHttpClient(String url, String key) {
        base = URI.create(url);
        if (!"https".equals(base.getScheme()) && !("http".equals(base.getScheme())
                && List.of("localhost", "127.0.0.1", "[::1]").contains(base.getHost()))) {
            throw new IllegalArgumentException("Use HTTPS except on localhost");
        }
        if (key == null || key.length() < 32 || !key.matches("[A-Za-z0-9._~+/-]+=*")) {
            throw new IllegalArgumentException("Invalid SIMULATOR_API_KEY. Use a Bearer token of at least 32 characters.");
        }
        this.key = key;
        http = HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(2)).build();
    }

    private HttpRequest.Builder request(String path) {
        return HttpRequest.newBuilder(base.resolve("/api/simulator/" + path))
                .header("Authorization", "Bearer " + key).timeout(Duration.ofSeconds(3));
    }

    long pollDelayMs(long intervalMs) {
        return unauthorized ? Math.max(intervalMs, 30_000L) : intervalMs;
    }

    private void authenticationFailed() {
        unauthorized = true;
        System.err.println("Simulator authentication rejected. Check SIMULATOR_API_KEY.");
    }

    Snapshot sessions() throws IOException, InterruptedException {
        boolean checkingAccess = unauthorized;
        var response = http.send(request("sessions").GET().build(), HttpResponse.BodyHandlers.ofString());
        int status = response.statusCode();
        if (status == 401 || status == 403) authenticationFailed();
        if (status != 200) throw new IOException("Session polling HTTP " + status);
        var snapshot = json.readValue(response.body(), Snapshot.class);
        if (snapshot == null || snapshot.asOf() == null || snapshot.sessions() == null) {
            throw new IOException("Invalid simulator snapshot");
        }
        // A poll already in flight when a POST failed cannot clear that failure.
        if (checkingAccess) unauthorized = false;
        return snapshot;
    }

    void transmit(SensorReading reading) {
        var request = request("measurements").header("Content-Type", "application/json")
                .POST(HttpRequest.BodyPublishers.ofString(json.writeValueAsString(reading))).build();
        for (int attempt = 1; attempt <= 3 && !unauthorized; attempt++) {
            try {
                if (attempt > 1) Thread.sleep(500L * (attempt - 1));
                if (unauthorized) return;
                int status = http.send(request, HttpResponse.BodyHandlers.discarding()).statusCode();
                System.out.printf("S%d sample %s attempt %d HTTP %d%n",
                        reading.sessionId(), reading.sampleId(), attempt, status);
                if (status == 401 || status == 403) authenticationFailed();
                if (status < 500 && status != 429 && status != 408) return;
            } catch (IOException e) {
                System.err.printf("S%d sample %s attempt %d: %s%n", reading.sessionId(), reading.sampleId(),
                        attempt, e.getClass().getSimpleName());
            } catch (InterruptedException e) {
                Thread.currentThread().interrupt();
                return;
            }
        }
        System.err.println("Undelivered sample " + reading.sampleId());
    }

    public void close() {
        http.close();
    }
}
