package com.smartathlete.simulator;

import java.io.IOException;
import java.time.*;
import java.util.*;
import java.util.concurrent.*;
import java.util.function.Consumer;
import static com.smartathlete.simulator.SimulatorHttpClient.*;

final class SessionSynchronizer implements AutoCloseable {
    private final SimulationConfig config;
    private final SensorGenerator generator;
    private final Consumer<SensorReading> sender;
    private final Map<Long, SimulatedSession> sessions = new HashMap<>();
    private final Map<Long, ThreadPoolExecutor> workers = new HashMap<>();
    private Instant lastSnapshot;

    SessionSynchronizer(SimulationConfig config, Consumer<SensorReading> sender) {
        this.config = config;
        this.sender = sender;
        generator = new SensorGenerator(config);
    }

    void poll(SimulatorHttpClient client) {
        try {
            apply(client.sessions());
        } catch (IOException | RuntimeException e) {
            System.err.println("Sync failed, waiting for next poll: " + e.getClass().getSimpleName());
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
        }
    }

    // Only the polling thread mutates sessions. Workers receive immutable readings.
    void apply(Snapshot snapshot) {
        Instant now = Objects.requireNonNull(snapshot.asOf());
        if (lastSnapshot != null && !now.isAfter(lastSnapshot)) return;
        var ids = new HashSet<Long>();
        for (Session remote : snapshot.sessions()) {
            if (remote.sessionId() <= 0 || remote.athleteId() <= 0 || remote.intensity() == null
                    || remote.state() == null || remote.activeDurationMs() < 0 || !ids.add(remote.sessionId())
                    || (remote.state() == SessionState.ACTIVE && remote.lastActiveStartedAt() == null)
                    || !Double.isFinite(remote.lastDistanceM()) || remote.lastDistanceM() < 0) {
                throw new IllegalArgumentException("Invalid session snapshot");
            }
        }
        lastSnapshot = now;
        for (long id : List.copyOf(sessions.keySet())) {
            if (!ids.contains(id)) finish(id);
        }
        for (Session remote : snapshot.sessions()) {
            try {
                update(remote, now);
            } catch (RuntimeException e) {
                System.err.printf("Sync S%d failed: %s%n", remote.sessionId(), e.getClass().getSimpleName());
            }
        }
    }

    private void update(Session remote, Instant now) {
        long id = remote.sessionId();
        if (remote.state() == SessionState.COMPLETED) {
            finish(id);
            return;
        }
        var session = sessions.get(id);
        if (session == null) {
            var scenario = config.scenario(id, remote.athleteId());
            session = new SimulatedSession(id, remote.athleteId(), remote.intensity(), scenario, config, now);
            session.activeDuration = Duration.ofMillis(remote.activeDurationMs());
            session.distanceKm = remote.lastDistanceM() / 1000;
            sessions.put(id, session);
            System.out.printf("Tracking S%d A%d %s%n", id, remote.athleteId(), scenario);
        }
        if (!Objects.equals(session.activeSince, remote.lastActiveStartedAt()) || remote.state() == SessionState.PAUSED) {
            cancel(id);
        }
        session.activeSince = remote.lastActiveStartedAt();
        session.state = remote.state();
        session.intensity = remote.intensity();
        // Close only the newly confirmed active part, including a partial interval before pause.
        Duration delta = Duration.ofMillis(remote.activeDurationMs()).minus(session.activeDuration);
        if (delta.isNegative()) throw new IllegalArgumentException("Active duration decreased");
        double seconds = session.accumulate(delta);
        System.out.printf("S%d %s %s active=%dms%n", id, session.state, session.intensity, remote.activeDurationMs());
        if (session.state != SessionState.ACTIVE || seconds == 0) return;

        var reading = generator.generate(session, now, seconds);
        SimulatorApplication.printReading(reading);
        var worker = workers.computeIfAbsent(id, ignored -> new ThreadPoolExecutor(1, 1, 0,
                TimeUnit.SECONDS, new ArrayBlockingQueue<>(10), Thread.ofVirtual().factory()));
        if (worker.getQueue().remainingCapacity() == 0 && worker.getQueue().poll() != null) {
            System.err.println("Queue full, dropped oldest pending reading for S" + id);
        }
        worker.execute(() -> sender.accept(reading));
    }

    private void cancel(long id) {
        var worker = workers.remove(id);
        if (worker != null) worker.shutdownNow();
    }

    private void finish(long id) {
        cancel(id);
        if (sessions.remove(id) != null) System.out.println("Completed S" + id);
    }

    public void close() {
        workers.values().forEach(ThreadPoolExecutor::shutdownNow);
    }
}
