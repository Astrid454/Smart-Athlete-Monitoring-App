package com.smartathlete.simulator;

import java.time.Duration;
import java.time.Instant;
import java.util.Random;

final class SimulatedSession {
    final long id;
    final long athleteId;
    final SimulationScenario scenario;
    final Random random;
    final long delaySeconds;
    final int highTarget;
    SessionState state = SessionState.ACTIVE;
    Intensity intensity;
    double heartRateBpm;
    double speedKmh;
    double distanceKm;
    Duration activeDuration = Duration.ZERO;
    Instant activeSince;
    private Instant lastUpdatedAt;

    SimulatedSession(long id, long athleteId, Intensity intensity, SimulationScenario scenario,
                     SimulationConfig config, Instant now) {
        this.id = id;
        this.athleteId = athleteId;
        this.intensity = intensity;
        this.scenario = scenario;
        random = new Random(config.seed(id, athleteId));
        delaySeconds = config.delaySeconds(id, athleteId);
        highTarget = config.highTarget(id, athleteId);
        heartRateBpm = config.heartRate(intensity);
        speedKmh = config.speed(intensity);
        lastUpdatedAt = now;
    }

    // Close the active interval at the speed held since the previous update.
    double advanceTo(Instant now) {
        if (state != SessionState.ACTIVE || !now.isAfter(lastUpdatedAt)) return 0;
        Duration elapsed = Duration.between(lastUpdatedAt, now);
        lastUpdatedAt = now;
        return accumulate(elapsed);
    }

    double accumulate(Duration elapsed) {
        double seconds = elapsed.toSeconds() + elapsed.getNano() / 1e9;
        distanceKm += speedKmh * seconds / 3600.0;
        activeDuration = activeDuration.plus(elapsed);
        return seconds;
    }

    void pause(Instant now) {
        if (state != SessionState.ACTIVE) throw new IllegalStateException("Expected ACTIVE session");
        advanceTo(now);
        state = SessionState.PAUSED;
    }

    void resume(Instant now) {
        if (state != SessionState.PAUSED) throw new IllegalStateException("Expected PAUSED session");
        if (now.isAfter(lastUpdatedAt)) lastUpdatedAt = now;
        state = SessionState.ACTIVE;
    }

    void stop(Instant now) {
        requireUnfinished();
        advanceTo(now);
        state = SessionState.COMPLETED;
    }

    void changeIntensity(Intensity next, Instant now) {
        requireUnfinished();
        if (next == intensity) return;
        advanceTo(now);
        intensity = next;
    }

    private void requireUnfinished() {
        if (state == SessionState.COMPLETED) throw new IllegalStateException("Session already completed");
    }
}
