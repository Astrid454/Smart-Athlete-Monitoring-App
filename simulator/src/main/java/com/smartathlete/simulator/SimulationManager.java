package com.smartathlete.simulator;

import java.time.Clock;
import java.util.LinkedHashMap;
import java.util.Locale;
import java.util.Map;
import java.util.function.Consumer;

final class SimulationManager {
    private final Map<Long, SimulatedSession> sessions = new LinkedHashMap<>();
    private final SimulationConfig config;
    private final Clock clock;
    private final SensorGenerator generator;
    private final Consumer<SensorReading> output;

    SimulationManager(SimulationConfig config, Clock clock, Consumer<SensorReading> output) {
        this.config = config;
        this.clock = clock;
        this.output = output;
        generator = new SensorGenerator(config);
    }

    synchronized void start(long id, long athleteId, Intensity intensity, SimulationScenario scenario) {
        if (id <= 0 || athleteId <= 0) throw new IllegalArgumentException("IDs must be positive");
        if (sessions.containsKey(id)) throw new IllegalArgumentException("Session ID already used");
        for (var session : sessions.values()) {
            if (session.athleteId == athleteId && session.state != SessionState.COMPLETED) {
                throw new IllegalStateException("Athlete already has an unfinished session");
            }
        }
        sessions.put(id, new SimulatedSession(id, athleteId, intensity, scenario, config, clock.instant()));
    }

    private SimulatedSession session(long id) {
        var session = sessions.get(id);
        if (session == null) throw new IllegalArgumentException("Unknown session " + id);
        return session;
    }

    synchronized void pause(long id) {
        session(id).pause(clock.instant());
    }

    synchronized void resume(long id) {
        session(id).resume(clock.instant());
    }

    synchronized void stop(long id) {
        session(id).stop(clock.instant());
    }

    synchronized void intensity(long id, Intensity next) {
        session(id).changeIntensity(next, clock.instant());
    }

    // Publish under the same lock so no pending reading can follow a pause or stop.
    synchronized void tick() {
        var now = clock.instant();
        for (var session : sessions.values()) {
            try {
                double seconds = session.advanceTo(now);
                if (seconds > 0) output.accept(generator.generate(session, now, seconds));
            } catch (RuntimeException error) {
                System.err.printf("Reading failed for session %d: %s%n", session.id, error);
            }
        }
    }

    synchronized void list() {
        if (sessions.isEmpty()) System.out.println("No sessions");
        for (var s : sessions.values()) {
            System.out.printf(Locale.ROOT, "S%d A%d %s %s %s %.6f km%n",
                    s.id, s.athleteId, s.state, s.intensity, s.scenario, s.distanceKm);
        }
    }
}
