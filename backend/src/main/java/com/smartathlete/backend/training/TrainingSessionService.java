package com.smartathlete.backend.training;

import com.smartathlete.backend.auth.*;
import com.smartathlete.backend.websocket.WebSocketEvents.*;
import org.springframework.context.ApplicationEventPublisher;
import jakarta.persistence.*;
import jakarta.validation.Valid;
import java.time.*;
import java.time.temporal.ChronoUnit;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.http.HttpStatus;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.validation.annotation.Validated;
import org.springframework.web.server.ResponseStatusException;
import static com.smartathlete.backend.training.SessionDtos.*;

@Service
@Validated
@PreAuthorize("hasAnyRole('COACH', 'ATHLETE')")
public class TrainingSessionService {
    private final TrainingSessionRepository sessions;
    private final AthleteAuthorization authorization;
    private final UserLock userLock;
    private final Clock clock;
    private final ApplicationEventPublisher events;
    @PersistenceContext private EntityManager entities;

    public TrainingSessionService(TrainingSessionRepository sessions, AthleteAuthorization authorization,
            UserLock userLock, Clock clock, ApplicationEventPublisher events) {
        this.events = events;
        this.sessions = sessions;
        this.authorization = authorization;
        this.userLock = userLock;
        this.clock = clock;
    }

    @Transactional
    public SessionResponse start(long athleteId, @Valid IntensityRequest request) {
        authorization.requireAccess(athleteId);
        AppUser athlete = userLock.acquire(athleteId);
        requireEnabled(athlete);
        if (sessions.findUnfinished(athleteId).isPresent()) throw TrainingSession.conflict();
        Instant now = now();
        TrainingSession session = TrainingSession.start(athleteId, athlete.getHeartRateThresholdBpm(), request.intensity(), now);
        try { sessions.saveAndFlush(session); }
        catch (DataIntegrityViolationException exception) {
            for (Throwable cause = exception; cause != null; cause = cause.getCause()) {
                if (cause instanceof org.hibernate.exception.ConstraintViolationException violation
                        && "uq_training_session_unfinished".equals(violation.getConstraintName())) throw TrainingSession.conflict();
            }
            throw exception;
        }
        var response = SessionResponse.from(session, now);
        events.publishEvent(new TrainingSessionEvent(EventType.SESSION_STARTED, response));
        return response;
    }

    @Transactional
    public SessionResponse current(long athleteId) {
        authorization.requireAccess(athleteId);
        var snapshot = snapshot(sessions.findUnfinished(athleteId).orElseThrow(this::notFound));
        if (snapshot.state() == SessionState.COMPLETED) throw notFound();
        return snapshot;
    }

    @Transactional
    public SessionResponse get(long id) {
        TrainingSession session = find(id);
        authorization.requireAccess(session.getAthleteId());
        return snapshot(session);
    }

    private SessionResponse snapshot(TrainingSession session) {
        // Reload under the shared lock before sampling the clock, even if a command was in flight.
        entities.refresh(session, LockModeType.PESSIMISTIC_READ);
        return SessionResponse.from(session, now());
    }

    @Transactional
    public SessionResponse pause(long id) { return command(id, Command.PAUSE, null); }
    @Transactional
    public SessionResponse resume(long id) { return command(id, Command.RESUME, null); }
    @Transactional
    public SessionResponse complete(long id) { return command(id, Command.COMPLETE, null); }
    @Transactional
    public SessionResponse intensity(long id, @Valid IntensityRequest request) { return command(id, Command.INTENSITY, request.intensity()); }

    private enum Command { PAUSE, RESUME, COMPLETE, INTENSITY }

    private SessionResponse command(long id, Command command, Intensity intensity) {
        TrainingSession session = find(id);
        authorization.requireAccess(session.getAthleteId());
        // Consistent order for every mutation: Athlete first, then session.
        AppUser athlete = userLock.acquire(session.getAthleteId());
        entities.refresh(session, LockModeType.PESSIMISTIC_WRITE);
        if (command == Command.RESUME || command == Command.INTENSITY) requireEnabled(athlete);
        Instant now = now();
        Intensity previous = session.getIntensity();
        switch (command) {
            case PAUSE -> session.pause(now);
            case RESUME -> session.resume(now);
            case COMPLETE -> session.complete(now);
            case INTENSITY -> session.changeIntensity(intensity, now);
        }
        var response = SessionResponse.from(session, now);
        if (command != Command.INTENSITY || previous != session.getIntensity()) {
            var type = switch (command) {
                case PAUSE -> EventType.SESSION_PAUSED;
                case RESUME -> EventType.SESSION_RESUMED;
                case COMPLETE -> EventType.SESSION_COMPLETED;
                case INTENSITY -> EventType.INTENSITY_CHANGED;
            };
            events.publishEvent(new TrainingSessionEvent(type, response));
        }
        return response;
    }

    private TrainingSession find(long id) { return sessions.findById(id).orElseThrow(this::notFound); }
    private void requireEnabled(AppUser athlete) { if (!athlete.isEnabled()) throw TrainingSession.conflict(); }
    private Instant now() { return clock.instant().truncatedTo(ChronoUnit.MICROS); }
    private ResponseStatusException notFound() { return new ResponseStatusException(HttpStatus.NOT_FOUND); }
}
