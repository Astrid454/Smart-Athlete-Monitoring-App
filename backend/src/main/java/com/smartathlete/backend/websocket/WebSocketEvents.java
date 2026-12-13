package com.smartathlete.backend.websocket;

import com.smartathlete.backend.training.SessionDtos.SessionResponse;
import com.smartathlete.backend.alerts.AlertResponse;
import java.math.BigDecimal;
import java.time.Instant;
import java.util.UUID;

public final class WebSocketEvents {
    private WebSocketEvents() {}

    public enum EventType {
        SESSION_STARTED, SESSION_PAUSED, SESSION_RESUMED, SESSION_COMPLETED,
        INTENSITY_CHANGED, MEASUREMENT_RECORDED, HEART_RATE_ALERT
    }

    public record TrainingSessionEvent(EventType type, SessionResponse session) {}

    public record AlertEvent(EventType type, AlertResponse alert) {}

    public record MeasurementEvent(EventType type, long measurementId, UUID sampleId,
                                   long sessionId, long athleteId, Instant recordedAt, Instant receivedAt,
                                   int heartRateBpm, BigDecimal speedMps, BigDecimal distanceM) {}
}
