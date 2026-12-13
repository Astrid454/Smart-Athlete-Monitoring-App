package com.smartathlete.simulator;

import java.time.Instant;
import java.util.UUID;

final class SensorGenerator {
    private final SimulationConfig config;

    SensorGenerator(SimulationConfig config) {
        this.config = config;
    }

    SensorReading generate(SimulatedSession session, Instant now, double seconds) {
        int targetBpm = config.heartRate(session.intensity);
        if (session.scenario == SimulationScenario.HIGH_HEART_RATE
                && session.activeDuration.toSeconds() >= session.delaySeconds) {
            targetBpm = session.highTarget;
        }
        int bpm = Math.clamp(targetBpm + session.random.nextInt(-2, 3), 40, 220);
        double speed = session.intensity == Intensity.RESTING ? 0
                : Math.clamp(config.speed(session.intensity) + session.random.nextDouble(-0.3, 0.3), 0, 30);

        // At two seconds per sample the maximum steps are 5 BPM and 1.5 km/h.
        session.heartRateBpm = moveTowards(session.heartRateBpm, bpm, 2.5 * seconds);
        session.speedKmh = moveTowards(session.speedKmh, speed, 0.75 * seconds);

        return new SensorReading(UUID.randomUUID(), session.id, now, (int) Math.round(session.heartRateBpm),
                session.speedKmh / 3.6, session.distanceKm * 1000);
    }

    private static double moveTowards(double current, double target, double step) {
        return current + Math.clamp(target - current, -step, step);
    }
}
