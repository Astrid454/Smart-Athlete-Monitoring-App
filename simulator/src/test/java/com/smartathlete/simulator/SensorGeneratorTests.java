package com.smartathlete.simulator;

import java.io.IOException;
import java.time.Instant;
import java.util.Properties;
import org.junit.jupiter.api.Test;

import static org.junit.jupiter.api.Assertions.*;

class SensorGeneratorTests {
    private final SimulationConfig config = new SimulationConfig(new Properties());
    private final SensorGenerator generator = new SensorGenerator(config);

    SensorGeneratorTests() throws IOException {}

    private SensorReading sample(SimulatedSession session, int second) {
        Instant now = Instant.EPOCH.plusSeconds(second);
        return generator.generate(session, now, session.advanceTo(now));
    }

    @Test
    void approachesEachTargetGraduallyAndDistanceNeverDecreases() {
        var session = new SimulatedSession(1, 1, Intensity.RUNNING, SimulationScenario.NORMAL, config, Instant.EPOCH);
        int time = 0;
        for (Intensity intensity : Intensity.values()) {
            session.changeIntensity(intensity, Instant.EPOCH.plusSeconds(time));
            for (int i = 0; i < 50; i++) {
                double oldBpm = session.heartRateBpm;
                double oldSpeed = session.speedKmh;
                double oldKm = session.distanceKm;
                time += 2;
                var reading = sample(session, time);
                assertTrue(Math.abs(oldBpm - session.heartRateBpm) <= 5);
                assertTrue(Math.abs(oldSpeed - session.speedKmh) <= 1.500001);
                assertTrue(reading.heartRateBpm() >= 40 && reading.heartRateBpm() <= 220);
                assertTrue(reading.speedMps() >= 0 && reading.speedMps() <= 30 / 3.6);
                assertTrue(session.distanceKm >= oldKm);
                assertEquals((oldKm + oldSpeed * 2 / 3600) * 1000, reading.distanceM(), 1e-8);
                assertEquals(session.speedKmh / 3.6, reading.speedMps());
            }
            assertEquals(config.heartRate(intensity), session.heartRateBpm, 2);
            assertEquals(config.speed(intensity), session.speedKmh, intensity == Intensity.RESTING ? 0 : 0.301);
        }
    }

    @Test
    void highScenarioUsesActiveSecondsAndDoesNotAffectSpeed() {
        var high = new SimulatedSession(102, 2, Intensity.RUNNING, SimulationScenario.HIGH_HEART_RATE, config, Instant.EPOCH);
        var normal = new SimulatedSession(102, 2, Intensity.RUNNING, SimulationScenario.NORMAL, config, Instant.EPOCH);
        high.pause(Instant.EPOCH);
        high.resume(Instant.EPOCH.plusSeconds(60));
        for (int t = 2; t <= 50; t += 2) {
            var a = sample(high, 60 + t);
            var b = sample(normal, t);
            assertEquals(b.speedMps(), a.speedMps());
            if (t < 20) assertEquals(b.heartRateBpm(), a.heartRateBpm());
            if (t >= 34) assertEquals(185, a.heartRateBpm(), 2);
        }
    }
}
