package com.smartathlete.backend.measurement;

import jakarta.validation.Valid;
import org.springframework.http.*;
import org.springframework.web.bind.annotation.*;
import static com.smartathlete.backend.measurement.MeasurementDtos.*;

@RestController
@RequestMapping("/api/simulator")
class SimulatorController {
    private final MeasurementService service;

    SimulatorController(MeasurementService service) {
        this.service = service;
    }

    @GetMapping("/sessions")
    Snapshot sessions() {
        return service.snapshot();
    }

    @PostMapping("/measurements")
    ResponseEntity<Receipt> ingest(@Valid @RequestBody Reading reading) {
        var result = service.ingest(reading);
        return ResponseEntity.status(result.created() ? HttpStatus.CREATED : HttpStatus.OK).body(result.receipt());
    }
}
