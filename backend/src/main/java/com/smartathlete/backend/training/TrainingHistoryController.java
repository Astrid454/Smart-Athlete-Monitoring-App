package com.smartathlete.backend.training;

import com.smartathlete.backend.alerts.*;
import com.smartathlete.backend.auth.AthleteAuthorization;
import com.smartathlete.backend.measurement.MeasurementDtos.Sample;
import com.smartathlete.backend.measurement.MeasurementRepository;
import com.smartathlete.backend.training.SessionDtos.SessionResponse;
import java.math.BigDecimal;
import java.time.*;
import java.util.List;
import java.util.stream.IntStream;
import org.springframework.data.domain.PageRequest;
import org.springframework.http.HttpStatus;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;

@RestController
@RequestMapping("/api/athletes/{athleteId}/sessions/history")
@Transactional(readOnly = true)
public class TrainingHistoryController {
    private static final int PAGE_SIZE = 10;
    private static final int POINT_LIMIT = 500;

    record HistoryPage(List<SessionResponse> sessions, boolean hasNext) {}
    record Details(SessionResponse session, BigDecimal distanceM, Double averageHr, Integer maximumHr,
                   Double averageSpeedMps, List<Sample> points, List<AlertResponse> alerts) {}

    private final AthleteAuthorization authorization;
    private final TrainingSessionRepository sessions;
    private final MeasurementRepository measurements;
    private final AlertRepository alerts;
    private final Clock clock;

    TrainingHistoryController(AthleteAuthorization authorization, TrainingSessionRepository sessions,
            MeasurementRepository measurements, AlertRepository alerts, Clock clock) {
        this.authorization = authorization;
        this.sessions = sessions;
        this.measurements = measurements;
        this.alerts = alerts;
        this.clock = clock;
    }

    @GetMapping
    public HistoryPage history(@PathVariable long athleteId, @RequestParam(required = false) LocalDate from,
            @RequestParam(required = false) LocalDate to, @RequestParam(defaultValue = "0") int page) {
        authorization.requireAccess(athleteId);
        LocalDate first = from == null ? LocalDate.of(1, 1, 1) : from;
        LocalDate last = to == null ? LocalDate.of(9999, 12, 31) : to;
        if (page < 0 || page > Integer.MAX_VALUE / PAGE_SIZE || first.isAfter(last)
                || first.getYear() < 1 || last.getYear() > 9999) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST);
        }
        var result = sessions.history(athleteId, first.atStartOfDay(ZoneOffset.UTC).toInstant(),
                last.plusDays(1).atStartOfDay(ZoneOffset.UTC).toInstant(), PageRequest.of(page, PAGE_SIZE));
        Instant now = clock.instant();
        return new HistoryPage(result.stream().map(s -> SessionResponse.from(s, now)).toList(), result.hasNext());
    }

    @GetMapping("/{id}")
    public Details details(@PathVariable long athleteId, @PathVariable long id) {
        authorization.requireAccess(athleteId);
        var session = sessions.findById(id)
                .filter(s -> s.getAthleteId() == athleteId && s.getState() == SessionState.COMPLETED)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND));
        var snapshot = SessionResponse.from(session, clock.instant());
        var samples = measurements.recent(id, athleteId, Integer.MAX_VALUE);
        var hr = samples.stream().mapToInt(Sample::heartRateBpm).summaryStatistics();
        var distance = samples.isEmpty() ? null : samples.getLast().distanceM();
        Double speed = distance == null || snapshot.activeDurationMs() == 0 ? null
                : distance.doubleValue() * 1000 / snapshot.activeDurationMs();
        return new Details(snapshot, distance, samples.isEmpty() ? null : hr.getAverage(),
                samples.isEmpty() ? null : hr.getMax(), speed, chartPoints(samples), alerts.forSession(id));
    }

    private List<Sample> chartPoints(List<Sample> samples) {
        if (samples.size() <= POINT_LIMIT) return samples;
        return IntStream.range(0, POINT_LIMIT)
                .mapToObj(i -> samples.get((int) ((long) i * (samples.size() - 1) / (POINT_LIMIT - 1))))
                .toList();
    }
}
