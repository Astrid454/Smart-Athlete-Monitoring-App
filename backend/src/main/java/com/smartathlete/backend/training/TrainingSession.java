package com.smartathlete.backend.training;

import jakarta.persistence.*;
import java.time.*;
import org.springframework.http.HttpStatus;
import org.springframework.web.server.ResponseStatusException;

@Entity
@Table(name = "training_session")
@org.hibernate.annotations.DynamicUpdate
public class TrainingSession {
    @Id @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;
    @Column(name = "athlete_id", nullable = false, updatable = false)
    private Long athleteId;
    @Enumerated(EnumType.STRING) @Column(nullable = false, length = 10)
    private SessionState state;
    @Enumerated(EnumType.STRING) @Column(nullable = false, length = 10)
    private Intensity intensity;
    @Column(name = "started_at", nullable = false, updatable = false)
    private Instant startedAt;
    @Column(name = "completed_at")
    private Instant completedAt;
    @Column(name = "threshold_bpm", nullable = false, updatable = false)
    private short thresholdBpm;
    @Column(name = "threshold_violation_active", nullable = false)
    private boolean thresholdViolationActive;
    @Column(name = "accumulated_active_duration_ms", nullable = false)
    private long accumulatedActiveDurationMs;
    @Column(name = "last_active_started_at")
    private Instant lastActiveStartedAt;

    protected TrainingSession() {}

    static TrainingSession start(long athleteId, short threshold, Intensity intensity, Instant now) {
        TrainingSession session = new TrainingSession();
        session.athleteId = athleteId;
        session.thresholdBpm = threshold;
        session.intensity = intensity;
        session.state = SessionState.ACTIVE;
        session.startedAt = now;
        session.lastActiveStartedAt = now;
        return session;
    }

    /** Returns true only for the first accepted reading above the session threshold. */
    public boolean evaluateHeartRate(int bpm) {
        boolean above = bpm > thresholdBpm;
        boolean started = above && !thresholdViolationActive;
        thresholdViolationActive = above;
        return started;
    }

    void pause(Instant now) {
        requireState(SessionState.ACTIVE);
        long duration = activeDuration(now);
        accumulatedActiveDurationMs = duration;
        lastActiveStartedAt = null;
        state = SessionState.PAUSED;
    }

    void resume(Instant now) {
        requireState(SessionState.PAUSED);
        validateTime(now);
        lastActiveStartedAt = now;
        state = SessionState.ACTIVE;
    }

    void complete(Instant now) {
        requireUnfinished();
        validateTime(now);
        long duration = activeDuration(now);
        if (duration > Duration.between(startedAt, now).toMillis()) throw conflict();
        accumulatedActiveDurationMs = duration;
        lastActiveStartedAt = null;
        completedAt = now;
        state = SessionState.COMPLETED;
    }

    void changeIntensity(Intensity intensity, Instant now) {
        requireUnfinished();
        validateTime(now);
        activeDuration(now); // Validate time without closing or resetting an active interval.
        this.intensity = intensity;
    }

    public long activeDuration(Instant now) {
        if (state != SessionState.ACTIVE) return accumulatedActiveDurationMs;
        if (now.isBefore(lastActiveStartedAt)) throw conflict();
        return Math.addExact(accumulatedActiveDurationMs, Duration.between(lastActiveStartedAt, now).toMillis());
    }

    private void validateTime(Instant now) {
        if (now.isBefore(startedAt) || Duration.between(startedAt, now).toMillis() < accumulatedActiveDurationMs) throw conflict();
    }
    private void requireState(SessionState expected) { if (state != expected) throw conflict(); }
    private void requireUnfinished() { if (state == SessionState.COMPLETED) throw conflict(); }
    static ResponseStatusException conflict() { return new ResponseStatusException(HttpStatus.CONFLICT); }

    public Long getId() { return id; }
    public Long getAthleteId() { return athleteId; }
    public SessionState getState() { return state; }
    public Intensity getIntensity() { return intensity; }
    public Instant getStartedAt() { return startedAt; }
    public Instant getLastActiveStartedAt() { return lastActiveStartedAt; }
    public Instant getCompletedAt() { return completedAt; }
    public short getThresholdBpm() { return thresholdBpm; }
}
