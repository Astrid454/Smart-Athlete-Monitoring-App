package com.smartathlete.simulator;

import java.io.IOException;
import java.util.Properties;
import org.junit.jupiter.api.Test;

import static org.junit.jupiter.api.Assertions.*;

class SimulationConfigTests {
    @Test
    void loadsTestFixture() throws IOException {
        var config = new SimulationConfig(new Properties());
        assertEquals(1000, config.intervalMs);
        assertEquals(4, config.speed(Intensity.WALKING));
    }

    @Test
    void appliesOverridesOnlyToSelectedSession() throws IOException {
        var settings = new Properties();
        settings.setProperty("simulation.interval-ms", "500");
        settings.setProperty("session.102.high-heart-rate.delay-seconds", "6");
        settings.setProperty("session.102.high-heart-rate.target-bpm", "192");
        var config = new SimulationConfig(settings);
        assertEquals(500, config.intervalMs);
        assertEquals(6, config.delaySeconds(102, 2));
        assertEquals(192, config.highTarget(102, 2));
        assertEquals(20, config.delaySeconds(101, 1));
        assertEquals(185, config.highTarget(101, 1));
        assertEquals(1001, config.seed(101, 1));
        assertEquals(42, config.seed(42, 1));
    }

    @Test
    void rejectsInvalidSettings() {
        for (String key : new String[]{"simulation.interval-ms", "running.speed-kmh",
                "session.102.high-heart-rate.delay-seconds", "high-heart-rate.target-bpm"}) {
            var settings = new Properties();
            settings.setProperty(key, "-1");
            assertThrows(IllegalArgumentException.class, () -> new SimulationConfig(settings), key);
        }
    }
}
