package com.smartathlete.backend.measurement;

import com.smartathlete.backend.alerts.*;
import com.smartathlete.backend.training.*;
import com.smartathlete.backend.websocket.WebSocketEvents.*;
import org.springframework.context.ApplicationEventPublisher;
import java.math.*;
import java.time.*;
import java.time.temporal.ChronoUnit;
import org.slf4j.*;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.*;
import org.springframework.web.server.ResponseStatusException;
import static com.smartathlete.backend.measurement.MeasurementDtos.*;

@Service
class MeasurementService {
    record Result(Receipt receipt, boolean created) {}

    private static final Logger log = LoggerFactory.getLogger(MeasurementService.class);
    private final TrainingSessionRepository sessions;
    private final MeasurementRepository measurements;
    private final AlertRepository alerts;
    private final Clock clock;
    private final ApplicationEventPublisher events;

    MeasurementService(TrainingSessionRepository sessions, MeasurementRepository measurements, Clock clock,
                       ApplicationEventPublisher events, AlertRepository alerts) {
        this.events = events;
        this.alerts = alerts;
        this.sessions = sessions;
        this.measurements = measurements;
        this.clock = clock;
    }

    @Transactional
    public Snapshot snapshot() {
        // Pause/resume also lock the session before reading the clock.
        var unfinished = sessions.lockUnfinishedForSnapshot();
        Instant now = now();
        return new Snapshot(now, unfinished.stream().map(s -> new Session(s.getId(), s.getAthleteId(),
                s.getState(), s.getIntensity(), s.activeDuration(now), s.getLastActiveStartedAt(),
                measurements.latest(s.getId()).map(m -> m.reading().distanceM()).orElse(BigDecimal.ZERO))).toList());
    }

    @Transactional
    public Result ingest(Reading input) {
        // Compare retries at the same precision PostgreSQL stores.
        var r = new Reading(input.sampleId(), input.sessionId(), input.recordedAt().truncatedTo(ChronoUnit.MICROS),
                input.heartRateBpm(), input.speedMps().setScale(3, RoundingMode.HALF_UP),
                input.distanceM().setScale(3, RoundingMode.HALF_UP));
        var session = sessions.lockById(r.sessionId())
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND));
        var existing = measurements.bySample(r.sampleId());
        if (existing.isPresent()) return replay(existing.get(), r);

        Instant received = now();
        if (session.getState() != SessionState.ACTIVE || r.recordedAt().isBefore(session.getLastActiveStartedAt())
                || r.recordedAt().isAfter(received.plusSeconds(5))) throw conflict();
        measurements.latest(r.sessionId()).ifPresent(last -> {
            if (!r.recordedAt().isAfter(last.reading().recordedAt())
                    || r.distanceM().compareTo(last.reading().distanceM()) < 0) throw conflict();
        });
        var inserted = measurements.insert(r, received);
        // Another session may have claimed this globally unique UUID concurrently.
        if (inserted.isEmpty()) return replay(measurements.bySample(r.sampleId()).orElseThrow(), r);
        long measurementId = inserted.get().measurementId();
        if (session.evaluateHeartRate(r.heartRateBpm())) {
            short threshold = session.getThresholdBpm();
            long alertId = alerts.insert(measurementId, threshold, received);
            var alert = new AlertResponse(alertId, session.getAthleteId(), r.sessionId(), measurementId,
                    r.heartRateBpm(), threshold, r.recordedAt(), received);
            events.publishEvent(new AlertEvent(EventType.HEART_RATE_ALERT, alert));
        }
        events.publishEvent(new MeasurementEvent(EventType.MEASUREMENT_RECORDED,
                measurementId, r.sampleId(), r.sessionId(), session.getAthleteId(),
                r.recordedAt(), received, r.heartRateBpm(), r.speedMps(), r.distanceM()));
        log.info("Accepted sample {} for session {}", r.sampleId(), r.sessionId());
        return new Result(inserted.get(), true);
    }

    private Result replay(MeasurementRepository.Stored stored, Reading requested) {
        if (!stored.reading().equals(requested)) throw conflict();
        log.debug("Duplicate sample {}", requested.sampleId());
        return new Result(stored.receipt(), false);
    }

    private Instant now() {
        return clock.instant().truncatedTo(ChronoUnit.MICROS);
    }

    private ResponseStatusException conflict() {
        return new ResponseStatusException(HttpStatus.CONFLICT);
    }
}
