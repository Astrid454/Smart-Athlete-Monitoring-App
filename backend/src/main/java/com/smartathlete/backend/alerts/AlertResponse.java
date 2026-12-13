package com.smartathlete.backend.alerts;

import java.time.Instant;

public record AlertResponse(long alertId, long athleteId, long sessionId, long measurementId,
                            int heartRateBpm, short thresholdBpm, Instant recordedAt, Instant createdAt) {}
