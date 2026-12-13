package com.smartathlete.simulator;

import org.junit.jupiter.api.Test;
import java.io.IOException;
import java.time.Instant;
import java.util.Properties;

import static org.junit.jupiter.api.Assertions.*;

class SimulatedSessionTests {
    private final Instant start = Instant.EPOCH;
    private final SimulatedSession session = new SimulatedSession(1, 1, Intensity.RUNNING,
            SimulationScenario.NORMAL, new SimulationConfig(new Properties()), start);

    SimulatedSessionTests() throws IOException {}

    @Test
    void countsPartialIntervalsAndExcludesPause() {
        session.advanceTo(start.plusSeconds(4));
        session.pause(start.plusMillis(5300));
        assertEquals(14 * 5.3 / 3600, session.distanceKm, 1e-10);
        assertEquals(0, session.advanceTo(start.plusSeconds(50)));
        session.changeIntensity(Intensity.WALKING, start.plusSeconds(51));
        session.resume(start.plusSeconds(60));
        session.stop(start.plusSeconds(62));
        assertEquals(7300, session.activeDuration.toMillis());
        assertEquals(14 * 7.3 / 3600, session.distanceKm, 1e-10);
        assertEquals(Intensity.WALKING, session.intensity);
        assertEquals(0, session.advanceTo(start.plusSeconds(70)));
    }

    @Test
    void stopFromPauseIsTerminal() {
        assertThrows(IllegalStateException.class, () -> session.resume(start));
        session.pause(start);
        assertThrows(IllegalStateException.class, () -> session.pause(start));
        session.stop(start.plusSeconds(50));
        assertEquals(0, session.distanceKm);
        assertThrows(IllegalStateException.class, () -> session.stop(start));
        assertThrows(IllegalStateException.class, () -> session.resume(start));
        assertThrows(IllegalStateException.class, () -> session.changeIntensity(Intensity.RUNNING, start));
    }
}
