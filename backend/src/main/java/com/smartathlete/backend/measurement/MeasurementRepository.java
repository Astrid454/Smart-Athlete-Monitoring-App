package com.smartathlete.backend.measurement;

import java.sql.Timestamp;
import java.time.Instant;
import java.util.*;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;
import static com.smartathlete.backend.measurement.MeasurementDtos.*;

@Repository
public class MeasurementRepository {
    record Stored(Reading reading, Receipt receipt) {}

    private final JdbcClient db;

    MeasurementRepository(JdbcClient db) {
        this.db = db;
    }

    private Optional<Stored> find(String condition, Object value) {
        return db.sql("select * from measurement where " + condition).param(value).query((rs, row) -> {
            var reading = new Reading(rs.getObject("sample_id", UUID.class), rs.getLong("session_id"),
                    rs.getTimestamp("recorded_at").toInstant(), rs.getInt("heart_rate_bpm"),
                    rs.getBigDecimal("speed_mps"), rs.getBigDecimal("distance_m"));
            return new Stored(reading, new Receipt(rs.getLong("id"), reading.sampleId(), reading.sessionId(),
                    rs.getTimestamp("received_at").toInstant()));
        }).optional();
    }

    public List<Sample> recent(long sessionId, long athleteId, int limit) {
        return db.sql("""
                select * from measurement where session_id = ?
                order by recorded_at desc, id desc limit ?
                """).params(sessionId, limit).query((rs, row) -> new Sample(
                rs.getLong("id"), rs.getObject("sample_id", UUID.class), sessionId, athleteId,
                rs.getTimestamp("recorded_at").toInstant(), rs.getTimestamp("received_at").toInstant(),
                rs.getInt("heart_rate_bpm"), rs.getBigDecimal("speed_mps"), rs.getBigDecimal("distance_m")))
                .list().reversed();
    }

    Optional<Stored> bySample(UUID id) {
        return find("sample_id = ?", id);
    }

    Optional<Stored> latest(long sessionId) {
        return find("session_id = ? order by recorded_at desc, id desc limit 1", sessionId);
    }

    Optional<Receipt> insert(Reading r, Instant receivedAt) {
        return db.sql("""
                insert into measurement
                    (sample_id, session_id, recorded_at, received_at, heart_rate_bpm, speed_mps, distance_m)
                values (?, ?, ?, ?, ?, ?, ?)
                on conflict (sample_id) do nothing returning id
                """).params(r.sampleId(), r.sessionId(), Timestamp.from(r.recordedAt()), Timestamp.from(receivedAt),
                        r.heartRateBpm(), r.speedMps(), r.distanceM())
                .query(Long.class).optional().map(id -> new Receipt(id, r.sampleId(), r.sessionId(), receivedAt));
    }
}
