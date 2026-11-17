package com.smartathlete.backend.training;

import java.time.Instant;
import org.junit.jupiter.api.Test;
import static org.assertj.core.api.Assertions.*;

class TrainingSessionTests {
    final Instant start = Instant.parse("2026-01-01T10:00:00Z");
    TrainingSession session() { return TrainingSession.start(1, (short) 170, Intensity.RESTING, start); }

    @Test void durationExcludesPausesAndRestingCountsAsActive() {
        var session = session();
        assertThat(session.activeDuration(start.plusSeconds(30))).isEqualTo(30000);
        session.pause(start.plusSeconds(30));
        assertThat(session.activeDuration(start.plusSeconds(50))).isEqualTo(30000);
        session.changeIntensity(Intensity.RUNNING, start.plusSeconds(45));
        session.resume(start.plusSeconds(50));
        session.changeIntensity(Intensity.WALKING, start.plusSeconds(55));
        session.complete(start.plusSeconds(65));
        assertThat(session.activeDuration(start.plusSeconds(100))).isEqualTo(45000);
        assertThat(session.getCompletedAt()).isEqualTo(start.plusSeconds(65));
    }

    @Test void completingPausedSessionPreservesDurationAndEachIntervalTruncatesToMillis() {
        var session = session();
        session.pause(start.plusNanos(1_900_000));
        session.resume(start.plusSeconds(10));
        session.pause(start.plusSeconds(10).plusNanos(1_900_000));
        session.complete(start.plusSeconds(20));
        assertThat(session.activeDuration(start.plusSeconds(30))).isEqualTo(2);
    }

    @Test void illegalAndRepeatedTransitionsDoNotChangeDuration() {
        var session = session();
        assertConflict(() -> session.resume(start));
        session.pause(start.plusSeconds(5));
        assertConflict(() -> session.pause(start.plusSeconds(6)));
        session.complete(start.plusSeconds(7));
        assertConflict(() -> session.pause(start.plusSeconds(8)));
        assertConflict(() -> session.resume(start.plusSeconds(8)));
        assertConflict(() -> session.complete(start.plusSeconds(8)));
        assertConflict(() -> session.changeIntensity(Intensity.RUNNING, start.plusSeconds(8)));
        assertThat(session.activeDuration(start.plusSeconds(20))).isEqualTo(5000);
    }

    @Test void backwardTimeRejectsCommandsBeforeMutatingState() {
        var session = session();
        assertConflict(() -> session.pause(start.minusNanos(1)));
        assertConflict(() -> session.complete(start.minusNanos(1)));
        assertConflict(() -> session.changeIntensity(Intensity.RUNNING, start.minusNanos(1)));
        assertThat(session.getState()).isEqualTo(SessionState.ACTIVE);
        assertThat(session.getIntensity()).isEqualTo(Intensity.RESTING);
        session.pause(start.plusSeconds(10));
        assertConflict(() -> session.resume(start.plusSeconds(5)));
        assertConflict(() -> session.complete(start.plusSeconds(5)));
        assertConflict(() -> session.changeIntensity(Intensity.RUNNING, start.plusSeconds(5)));
        assertThat(session.getState()).isEqualTo(SessionState.PAUSED);
    }

    @Test void allIntensitiesAndSameIntensityPreserveTimingAndThreshold() {
        var session = session();
        for (Intensity intensity : Intensity.values()) {
            session.changeIntensity(intensity, start.plusSeconds(5));
            session.changeIntensity(intensity, start.plusSeconds(5));
            assertThat(session.activeDuration(start.plusSeconds(5))).isEqualTo(5000);
            assertThat(session.getThresholdBpm()).isEqualTo((short) 170);
        }
    }

    void assertConflict(Runnable command) {
        assertThatThrownBy(command::run).isInstanceOf(org.springframework.web.server.ResponseStatusException.class)
                .extracting(e -> ((org.springframework.web.server.ResponseStatusException) e).getStatusCode().value()).isEqualTo(409);
    }
}
