package com.smartathlete.backend.training;

import jakarta.validation.constraints.NotNull;
import java.time.Instant;

public final class SessionDtos {
    private SessionDtos() {}
    public record IntensityRequest(@NotNull Intensity intensity) {}
    public record SessionResponse(Long id, Long athleteId, SessionState state, Intensity intensity,
                                  Instant startedAt, Instant completedAt, short thresholdBpm,
                                  long activeDurationMs, Instant asOf) {
        static SessionResponse from(TrainingSession session, Instant now) {
            return new SessionResponse(session.getId(), session.getAthleteId(), session.getState(), session.getIntensity(),
                    session.getStartedAt(), session.getCompletedAt(), session.getThresholdBpm(), session.activeDuration(now), now);
        }
    }
}
