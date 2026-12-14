package com.smartathlete.backend.alerts;

import java.sql.Timestamp;
import java.time.Instant;
import java.util.List;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;

@Repository
public class AlertRepository {
    private final JdbcClient db;

    AlertRepository(JdbcClient db) {
        this.db = db;
    }

    public long insert(long measurementId, short threshold, Instant createdAt) {
        return db.sql("""
                insert into heart_rate_alert (measurement_id, threshold_bpm, created_at)
                values (?, ?, ?) returning id
                """).params(measurementId, threshold, Timestamp.from(createdAt)).query(Long.class).single();
    }

    List<AlertResponse> recent(long athleteId) {
        return alerts("s.athlete_id", athleteId, " limit 20");
    }

    public List<AlertResponse> forSession(long sessionId) {
        return alerts("m.session_id", sessionId, "");
    }

    private List<AlertResponse> alerts(String column, long id, String limit) {
        return db.sql("""
                select a.id, s.athlete_id, m.session_id, a.measurement_id, m.heart_rate_bpm,
                       a.threshold_bpm, m.recorded_at, a.created_at
                from heart_rate_alert a
                join measurement m on m.id = a.measurement_id
                join training_session s on s.id = m.session_id
                where %s = ?
                order by a.created_at desc, a.id desc%s
                """.formatted(column, limit)).param(id).query((rs, row) -> new AlertResponse(
                rs.getLong("id"), rs.getLong("athlete_id"), rs.getLong("session_id"),
                rs.getLong("measurement_id"), rs.getInt("heart_rate_bpm"), rs.getShort("threshold_bpm"),
                rs.getTimestamp("recorded_at").toInstant(), rs.getTimestamp("created_at").toInstant())).list();
    }
}
