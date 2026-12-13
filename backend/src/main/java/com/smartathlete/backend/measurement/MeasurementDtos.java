package com.smartathlete.backend.measurement;

import com.smartathlete.backend.training.*;
import com.fasterxml.jackson.annotation.JsonCreator;
import com.fasterxml.jackson.annotation.JsonProperty;
import tools.jackson.databind.JsonNode;
import jakarta.validation.constraints.*;
import java.math.BigDecimal;
import java.time.Instant;
import java.util.*;

public final class MeasurementDtos {
    public record Reading(@NotNull UUID sampleId, @NotNull @Positive Long sessionId,
                          @NotNull Instant recordedAt, @NotNull @Min(40) @Max(220) Integer heartRateBpm,
                          @NotNull @PositiveOrZero @DecimalMax("8.333333333333334") BigDecimal speedMps,
                          @NotNull @PositiveOrZero @DecimalMax("999999999.999") BigDecimal distanceM) {
        // Check the JSON number type before Jackson can truncate a fractional ID or BPM.
        @JsonCreator
        static Reading fromJson(@JsonProperty("sampleId") UUID sampleId,
                                @JsonProperty("sessionId") JsonNode sessionId,
                                @JsonProperty("recordedAt") Instant recordedAt,
                                @JsonProperty("heartRateBpm") JsonNode bpm,
                                @JsonProperty("speedMps") BigDecimal speed,
                                @JsonProperty("distanceM") BigDecimal distance) {
            if (sessionId == null || !sessionId.isIntegralNumber() || !sessionId.canConvertToLong()
                    || bpm == null || !bpm.isIntegralNumber() || !bpm.canConvertToInt()) {
                throw new IllegalArgumentException("Expected integer sessionId and heartRateBpm");
            }
            return new Reading(sampleId, sessionId.longValue(), recordedAt, bpm.intValue(), speed, distance);
        }
    }

    public record Sample(long measurementId, UUID sampleId, long sessionId, long athleteId,
                         Instant recordedAt, Instant receivedAt, int heartRateBpm,
                         BigDecimal speedMps, BigDecimal distanceM) {}
    public record Receipt(long measurementId, UUID sampleId, long sessionId, Instant receivedAt) {}
    public record Snapshot(Instant asOf, List<Session> sessions) {}
    public record Session(long sessionId, long athleteId, SessionState state, Intensity intensity,
                          long activeDurationMs, Instant lastActiveStartedAt, BigDecimal lastDistanceM) {}
}
