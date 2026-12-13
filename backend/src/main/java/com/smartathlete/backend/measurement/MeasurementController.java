package com.smartathlete.backend.measurement;

import com.smartathlete.backend.training.TrainingSessionService;
import java.util.List;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;

@RestController
class MeasurementController {
    private final TrainingSessionService sessions;
    private final MeasurementRepository measurements;

    MeasurementController(TrainingSessionService sessions, MeasurementRepository measurements) {
        this.sessions = sessions;
        this.measurements = measurements;
    }

    @GetMapping("/api/training-sessions/{sessionId}/measurements")
    List<MeasurementDtos.Sample> recent(@PathVariable long sessionId, @RequestParam(defaultValue = "60") int limit) {
        if (limit < 1 || limit > 100) throw new ResponseStatusException(HttpStatus.BAD_REQUEST);
        var session = sessions.get(sessionId); // Same ownership check as GET /training-sessions/{id}.
        return measurements.recent(session.id(), session.athleteId(), limit);
    }
}
