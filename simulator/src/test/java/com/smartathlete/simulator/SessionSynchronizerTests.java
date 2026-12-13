package com.smartathlete.simulator;

import java.time.Instant;
import java.util.*;
import java.util.concurrent.*;
import org.junit.jupiter.api.Test;
import static org.junit.jupiter.api.Assertions.*;
import static com.smartathlete.simulator.SimulatorHttpClient.*;

class SessionSynchronizerTests {
    private final Instant t = Instant.parse("2026-01-01T10:00:00Z");
    private final BlockingQueue<SensorReading> readings = new LinkedBlockingQueue<>();

    private Session active(long id, long duration, Instant since) {
        return new Session(id, id, SessionState.ACTIVE, Intensity.RUNNING, duration, since, 50);
    }

    private Snapshot at(int second, Session... sessions) {
        return new Snapshot(t.plusSeconds(second), List.of(sessions));
    }

    @Test void pauseAndResumeBetweenPollsUseOnlyConfirmedActiveTime() throws Exception {
        var config = new SimulationConfig(new Properties());
        try (var sync = new SessionSynchronizer(config, readings::add)) {
            sync.apply(at(10, active(1, 10000, t)));
            // Paused from second 11 to second 19, both polls saw ACTIVE.
            var snapshot = at(20, active(1, 12000, t.plusSeconds(19)));
            sync.apply(snapshot);
            sync.apply(snapshot);
            var first = readings.poll(2, TimeUnit.SECONDS);
            assertNotNull(first);
            assertEquals(50 + 14 / 3.6 * 2, first.distanceM(), 1e-8);
            sync.apply(at(21, new Session(1, 1, SessionState.PAUSED, Intensity.WALKING, 12500, null, 57)));
            sync.apply(at(40, active(1, 13500, t.plusSeconds(39))));
            var next = readings.poll(2, TimeUnit.SECONDS);
            assertNotNull(next);
            assertEquals(first.distanceM() + first.speedMps() * 1.5, next.distanceM(), 1e-8);
            assertTrue(readings.isEmpty());
            sync.apply(at(42));
        }
    }

    @Test void blockedSenderDoesNotBlockAnotherAthlete() throws Exception {
        var latch = new CountDownLatch(1);
        try (var sync = new SessionSynchronizer(new SimulationConfig(new Properties()), reading -> {
            if (reading.sessionId() == 1) {
                try { latch.await(); }
                catch (InterruptedException e) { Thread.currentThread().interrupt(); }
            } else readings.add(reading);
        })) {
            sync.apply(at(0, active(1, 0, t), active(2, 0, t)));
            sync.apply(at(2, active(1, 2000, t), active(2, 2000, t)));
            assertEquals(2, readings.poll(2, TimeUnit.SECONDS).sessionId());
        } finally {
            latch.countDown();
        }
    }
}
