package com.smartathlete.backend.training;

import jakarta.validation.Valid;
import java.net.URI;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;
import static com.smartathlete.backend.training.SessionDtos.*;

@RestController
public class TrainingSessionController {
    private final TrainingSessionService sessions;
    public TrainingSessionController(TrainingSessionService sessions) { this.sessions = sessions; }

    @PostMapping("/api/athletes/{athleteId}/sessions")
    public ResponseEntity<SessionResponse> start(@PathVariable long athleteId, @Valid @RequestBody IntensityRequest request) {
        SessionResponse response = sessions.start(athleteId, request);
        return ResponseEntity.created(URI.create("/api/training-sessions/" + response.id())).body(response);
    }
    @GetMapping("/api/athletes/{athleteId}/sessions/current")
    public SessionResponse current(@PathVariable long athleteId) { return sessions.current(athleteId); }
    @GetMapping("/api/training-sessions/{id}")
    public SessionResponse get(@PathVariable long id) { return sessions.get(id); }
    @PostMapping("/api/training-sessions/{id}/pause")
    public SessionResponse pause(@PathVariable long id) { return sessions.pause(id); }
    @PostMapping("/api/training-sessions/{id}/resume")
    public SessionResponse resume(@PathVariable long id) { return sessions.resume(id); }
    @PostMapping("/api/training-sessions/{id}/complete")
    public SessionResponse complete(@PathVariable long id) { return sessions.complete(id); }
    @PutMapping("/api/training-sessions/{id}/intensity")
    public SessionResponse intensity(@PathVariable long id, @Valid @RequestBody IntensityRequest request) { return sessions.intensity(id, request); }
}
