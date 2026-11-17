package com.smartathlete.backend.athletes;

import jakarta.validation.Valid;
import java.net.URI;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;
import static com.smartathlete.backend.athletes.AthleteDtos.*;

@RestController
@RequestMapping("/api/athletes")
public class AthleteController {
    private final AthleteService athletes;
    public AthleteController(AthleteService athletes) { this.athletes = athletes; }

    @PostMapping
    public ResponseEntity<Profile> create(@Valid @RequestBody CreateRequest request) {
        Profile profile = athletes.create(request);
        return ResponseEntity.created(URI.create("/api/athletes/" + profile.id())).body(profile);
    }

    @GetMapping
    public AthletePage list(@RequestParam(defaultValue = "0") int page,
                            @RequestParam(defaultValue = "20") int size,
                            @RequestParam(required = false) Boolean enabled) {
        return athletes.list(page, size, enabled);
    }

    @GetMapping("/me")
    public Profile self() { return athletes.self(); }

    @GetMapping("/{id}")
    public Profile get(@PathVariable long id) { return athletes.get(id); }

    @PutMapping("/{id}")
    public Profile update(@PathVariable long id, @Valid @RequestBody UpdateRequest request) { return athletes.update(id, request); }

    @DeleteMapping("/{id}")
    public ResponseEntity<Void> deactivate(@PathVariable long id) {
        athletes.deactivate(id);
        return ResponseEntity.noContent().build();
    }
}
