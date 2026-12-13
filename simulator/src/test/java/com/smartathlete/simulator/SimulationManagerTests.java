package com.smartathlete.simulator;

import org.junit.jupiter.api.Test;

import java.io.IOException;
import java.time.*;
import java.util.ArrayList;
import java.util.Properties;
import java.util.concurrent.*;
import java.util.concurrent.atomic.AtomicInteger;

import static org.junit.jupiter.api.Assertions.*;

class SimulationManagerTests {
    private final SimulationConfig config = new SimulationConfig(new Properties());
    private Instant now = Instant.EPOCH;
    private final Clock clock = new Clock() {
        public ZoneId getZone() { return ZoneOffset.UTC; }
        public Clock withZone(ZoneId zone) { return Clock.fixed(now, zone); }
        public Instant instant() { return now; }
    };
    private final ArrayList<SensorReading> readings = new ArrayList<>();
    private final SimulationManager manager = new SimulationManager(config, clock, readings::add);

    SimulationManagerTests() throws IOException {}

    @Test
    void sessionsAreIndependentAndSeeded() {
        var control = new ArrayList<SensorReading>();
        var single = new SimulationManager(config, clock, control::add);
        single.start(102, 2, Intensity.RUNNING, SimulationScenario.HIGH_HEART_RATE);
        manager.start(101, 1, Intensity.WALKING, SimulationScenario.NORMAL);
        manager.start(102, 2, Intensity.RUNNING, SimulationScenario.HIGH_HEART_RATE);
        for (int t = 2; t <= 40; t += 2) {
            now = Instant.EPOCH.plusSeconds(t);
            readings.clear();
            manager.tick();
            single.tick();
            var actual = readings.getLast();
            assertEquals(now, actual.recordedAt());
            assertEquals(102, actual.sessionId());
            assertNotEquals(control.getLast().sampleId(), actual.sampleId());
            assertEquals(control.getLast().heartRateBpm(), actual.heartRateBpm());
            assertEquals(control.getLast().speedMps(), actual.speedMps());
            assertEquals(control.getLast().distanceM(), actual.distanceM());
            assertEquals(t == 2 || t == 10 ? 2 : 1, readings.size());
            if (t == 2) manager.pause(101);
            if (t == 8) manager.resume(101);
            if (t == 10) manager.stop(101);
        }
    }

    @Test
    void publicationFailureDoesNotInterruptOtherSessionsOrFutureTicks() {
        var attempts = new AtomicInteger();
        var simulation = new SimulationManager(config, clock, reading -> {
            if (reading.sessionId() == 101 && attempts.incrementAndGet() == 1) {
                throw new IllegalStateException("Simulated output failure");
            }
            readings.add(reading);
        });
        simulation.start(101, 1, Intensity.RUNNING, SimulationScenario.NORMAL);
        simulation.start(102, 2, Intensity.RUNNING, SimulationScenario.HIGH_HEART_RATE);

        now = now.plusSeconds(2);
        simulation.tick();
        assertEquals(1, attempts.get());
        assertEquals(1, readings.size());
        assertEquals(102, readings.getFirst().sessionId());

        now = now.plusSeconds(2);
        simulation.tick();
        assertEquals(3, readings.size());
        assertEquals(101, readings.get(1).sessionId());
        assertEquals(102, readings.get(2).sessionId());
    }

    @Test
    void preventsDuplicateAndUnfinishedSessions() {
        manager.start(1, 1, Intensity.RESTING, SimulationScenario.NORMAL);
        manager.pause(1);
        assertThrows(IllegalStateException.class, () -> manager.start(2, 1, Intensity.RUNNING, SimulationScenario.NORMAL));
        manager.stop(1);
        assertThrows(IllegalArgumentException.class, () -> manager.start(1, 2, Intensity.RUNNING, SimulationScenario.NORMAL));
        manager.start(2, 1, Intensity.RUNNING, SimulationScenario.NORMAL);
    }

    @Test
    void concurrentCommandsWaitForPublication() throws Exception {
        for (boolean pause : new boolean[]{true, false}) {
            var publishing = new CountDownLatch(1);
            var release = new CountDownLatch(1);
            var count = new AtomicInteger();
            var simulation = new SimulationManager(config, clock, reading -> {
                publishing.countDown();
                try {
                    assertTrue(release.await(5, TimeUnit.SECONDS));
                } catch (InterruptedException e) {
                    throw new AssertionError(e);
                }
                count.incrementAndGet();
            });
            simulation.start(1, 1, Intensity.RESTING, SimulationScenario.NORMAL);
            now = now.plusSeconds(2);
            try (var pool = Executors.newFixedThreadPool(2)) {
                var tick = pool.submit(simulation::tick);
                assertTrue(publishing.await(5, TimeUnit.SECONDS));
                var started = new CountDownLatch(1);
                var command = pool.submit(() -> {
                    started.countDown();
                    if (pause) simulation.pause(1);
                    else simulation.stop(1);
                    return count.get();
                });
                assertTrue(started.await(5, TimeUnit.SECONDS));
                release.countDown();
                tick.get();
                assertEquals(1, command.get());
                now = now.plusSeconds(2);
                simulation.tick();
                assertEquals(1, count.get());
            }
        }
    }
}
