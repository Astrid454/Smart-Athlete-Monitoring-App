package com.smartathlete.simulator;

import java.time.Instant;
import java.util.UUID;

public record SensorReading(UUID sampleId, long sessionId, Instant recordedAt,
                            int heartRateBpm, double speedMps, double distanceM) {
}
