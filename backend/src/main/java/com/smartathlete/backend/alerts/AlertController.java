package com.smartathlete.backend.alerts;

import com.smartathlete.backend.auth.AthleteAuthorization;
import java.util.List;
import org.springframework.web.bind.annotation.*;

@RestController
class AlertController {
    private final AthleteAuthorization authorization;
    private final AlertRepository alerts;

    AlertController(AthleteAuthorization authorization, AlertRepository alerts) {
        this.authorization = authorization;
        this.alerts = alerts;
    }

    @GetMapping("/api/athletes/{athleteId}/alerts")
    List<AlertResponse> recent(@PathVariable long athleteId) {
        authorization.requireAccess(athleteId);
        return alerts.recent(athleteId);
    }
}
