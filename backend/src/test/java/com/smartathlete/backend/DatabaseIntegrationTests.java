package com.smartathlete.backend;

import java.util.UUID;

import org.flywaydb.core.Flyway;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.testcontainers.service.connection.ServiceConnection;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.jdbc.core.JdbcTemplate;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;
import org.testcontainers.postgresql.PostgreSQLContainer;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

@SpringBootTest
@Testcontainers
class DatabaseIntegrationTests {

    @Container
    @ServiceConnection
    static final PostgreSQLContainer postgres = new PostgreSQLContainer("postgres:17.9");

    @Autowired
    JdbcTemplate jdbc;

    @Autowired
    Flyway flyway;

    private long coachId;
    private long athleteId;

    @BeforeEach
    void createUsers() {
        // Reset only this test class's disposable database, never the developer's database.
        jdbc.execute("TRUNCATE heart_rate_alert, measurement, training_session, app_user RESTART IDENTITY");
        coachId = jdbc.queryForObject("""
                INSERT INTO app_user (email, password_hash, full_name, role, created_at)
                VALUES ('coach@example.test', 'test-only-hash', 'Coach', 'COACH', now()) RETURNING id
                """, Long.class);
        athleteId = jdbc.queryForObject("""
                INSERT INTO app_user (email, password_hash, full_name, role, coach_id, heart_rate_threshold_bpm, created_at)
                VALUES ('athlete@example.test', 'test-only-hash', 'Athlete', 'ATHLETE', ?, 170, now()) RETURNING id
                """, Long.class, coachId);
    }

    @Test
    void migrationCreatesExactlyTheApprovedTablesAndIsNotReapplied() {
        assertThat(jdbc.queryForList("""
                SELECT table_name FROM information_schema.tables
                WHERE table_schema = 'public' AND table_type = 'BASE TABLE'
                """, String.class)).containsExactlyInAnyOrder(
                "app_user", "training_session", "measurement", "heart_rate_alert", "flyway_schema_history");
        flyway.validate();
        assertThat(flyway.migrate().migrationsExecuted).isZero();
        assertThat(jdbc.queryForObject("SELECT count(*) FROM flyway_schema_history WHERE success", Long.class)).isEqualTo(1);
        assertThat(jdbc.queryForObject("SELECT count(*) FROM app_user", Long.class)).isEqualTo(2);
        assertThat(jdbc.queryForList("""
                SELECT indexname FROM pg_indexes WHERE schemaname = 'public'
                """, String.class)).contains("uq_app_user_email_lower", "ix_app_user_coach",
                "uq_training_session_unfinished", "ix_training_session_history", "uq_measurement_sample",
                "ix_measurement_history", "uq_heart_rate_alert_measurement");
    }

    @Test
    void defaultsAndMeasurementPrecisionArePreserved() {
        long session = activeSession();
        assertThat(jdbc.queryForObject("SELECT enabled FROM app_user WHERE id = ?", Boolean.class, athleteId)).isTrue();
        assertThat(jdbc.queryForObject("SELECT threshold_violation_active FROM training_session WHERE id = ?", Boolean.class, session)).isFalse();
        assertThat(jdbc.queryForObject("SELECT accumulated_active_duration_ms FROM training_session WHERE id = ?", Long.class, session)).isZero();
        long measurement = measurement(session, UUID.randomUUID());
        assertThat(jdbc.queryForObject("SELECT speed_mps FROM measurement WHERE id = ?", java.math.BigDecimal.class, measurement))
                .isEqualByComparingTo("3.125");
    }

    @ParameterizedTest
    @ValueSource(strings = {
            "email = 'COACH@example.test'", "email = ' '", "email = E'\\t\\n'", "full_name = ' '",
            "role = 'ADMIN'", "coach_id = NULL", "heart_rate_threshold_bpm = NULL",
            "heart_rate_threshold_bpm = 0", "heart_rate_threshold_bpm = -1", "coach_id = id",
            "coach_id = 9223372036854775807", "created_at = NULL", "password_hash = NULL"
    })
    void rejectsInvalidAthletes(String assignment) {
        rejected("UPDATE app_user SET " + assignment + " WHERE id = ?", athleteId);
    }

    @Test
    void coachesCannotHaveAthleteFields() {
        rejected("UPDATE app_user SET heart_rate_threshold_bpm = 170 WHERE id = ?", coachId);
        rejected("UPDATE app_user SET coach_id = ? WHERE id = ?", athleteId, coachId);
        rejected("DELETE FROM app_user WHERE id = ?", coachId);
    }

    @ParameterizedTest
    @ValueSource(strings = {
            "state = 'UNKNOWN'", "intensity = 'SPRINTING'", "threshold_bpm = 0",
            "last_active_started_at = NULL", "last_active_started_at = started_at - interval '1 second'",
            "completed_at = started_at", "accumulated_active_duration_ms = -1",
            "athlete_id = 9223372036854775807", "started_at = NULL"
    })
    void rejectsInvalidActiveSessions(String assignment) {
        long session = activeSession();
        rejected("UPDATE training_session SET " + assignment + " WHERE id = ?", session);
    }

    @Test
    void unfinishedUniquenessIncludesPausedSessionsAndReleasesAfterCompletion() {
        long session = activeSession();
        assertThatThrownBy(this::activeSession).isInstanceOf(DataIntegrityViolationException.class);
        jdbc.update("UPDATE training_session SET state = 'PAUSED', last_active_started_at = NULL WHERE id = ?", session);
        assertThatThrownBy(this::activeSession).isInstanceOf(DataIntegrityViolationException.class);
        rejected("UPDATE training_session SET last_active_started_at = started_at WHERE id = ?", session);
        jdbc.update("""
                UPDATE training_session SET state = 'COMPLETED', completed_at = started_at + interval '65 seconds',
                accumulated_active_duration_ms = 45000 WHERE id = ?
                """, session);
        assertThat(activeSession()).isGreaterThan(session);
    }

    @Test
    void completionRequiresConsistentTimestampsAndElapsedDuration() {
        long session = activeSession();
        rejected("UPDATE training_session SET state = 'COMPLETED', last_active_started_at = NULL WHERE id = ?", session);
        rejected("""
                UPDATE training_session SET state = 'COMPLETED', last_active_started_at = NULL,
                completed_at = started_at - interval '1 second' WHERE id = ?
                """, session);
        rejected("""
                UPDATE training_session SET state = 'COMPLETED', last_active_started_at = NULL,
                completed_at = started_at + interval '1 second', accumulated_active_duration_ms = 1001 WHERE id = ?
                """, session);
        jdbc.update("""
                UPDATE training_session SET state = 'COMPLETED', last_active_started_at = NULL,
                completed_at = started_at + interval '1 second', accumulated_active_duration_ms = 1000 WHERE id = ?
                """, session);
        rejected("UPDATE training_session SET completed_at = NULL WHERE id = ?", session);
        rejected("UPDATE training_session SET last_active_started_at = started_at WHERE id = ?", session);
    }

    @ParameterizedTest
    @ValueSource(strings = {
            "heart_rate_bpm = 0", "heart_rate_bpm = -1", "speed_mps = -0.001", "distance_m = -0.001",
            "speed_mps = 'NaN'", "distance_m = 'NaN'", "speed_mps = 'Infinity'", "distance_m = 'Infinity'",
            "speed_mps = '-Infinity'", "distance_m = '-Infinity'", "session_id = 9223372036854775807",
            "sample_id = NULL", "recorded_at = NULL", "received_at = NULL"
    })
    void rejectsInvalidMeasurements(String assignment) {
        long measurement = measurement(activeSession(), UUID.randomUUID());
        rejected("UPDATE measurement SET " + assignment + " WHERE id = ?", measurement);
    }

    @Test
    void sampleIdentifiersAreGloballyUniqueAndZeroMeasurementsAreAllowed() {
        long session = activeSession();
        UUID sampleId = UUID.randomUUID();
        long measurement = measurement(session, sampleId);
        assertThatThrownBy(() -> measurement(session, sampleId)).isInstanceOf(DataIntegrityViolationException.class);
        jdbc.update("UPDATE measurement SET speed_mps = 0, distance_m = 0 WHERE id = ?", measurement);
        rejected("DELETE FROM training_session WHERE id = ?", session);
        rejected("DELETE FROM app_user WHERE id = ?", athleteId);
    }

    @Test
    void alertsAreUniqueHavePositiveThresholdsAndPreserveHistory() {
        long session = activeSession();
        long measurement = measurement(session, UUID.randomUUID());
        jdbc.update("INSERT INTO heart_rate_alert (measurement_id, threshold_bpm, created_at) VALUES (?, 170, now())", measurement);
        rejected("INSERT INTO heart_rate_alert (measurement_id, threshold_bpm, created_at) VALUES (?, 170, now())", measurement);
        rejected("UPDATE heart_rate_alert SET threshold_bpm = 0");
        rejected("UPDATE heart_rate_alert SET measurement_id = 9223372036854775807");
        rejected("UPDATE heart_rate_alert SET created_at = NULL");
        rejected("DELETE FROM measurement WHERE id = ?", measurement);
        assertThat(jdbc.queryForObject("SELECT state FROM training_session WHERE id = ?", String.class, session)).isEqualTo("ACTIVE");
    }

    private long activeSession() {
        return jdbc.queryForObject("""
                INSERT INTO training_session (athlete_id, state, intensity, started_at, threshold_bpm, last_active_started_at)
                VALUES (?, 'ACTIVE', 'RESTING', '2026-01-01T10:00:00Z', 170, '2026-01-01T10:00:00Z') RETURNING id
                """, Long.class, athleteId);
    }

    private long measurement(long session, UUID sampleId) {
        return jdbc.queryForObject("""
                INSERT INTO measurement (session_id, sample_id, recorded_at, received_at, heart_rate_bpm, speed_mps, distance_m)
                VALUES (?, ?, '2026-01-01T10:00:01Z', '2026-01-01T10:00:02Z', 180, 3.125, 12.500) RETURNING id
                """, Long.class, session, sampleId);
    }

    private void rejected(String sql, Object... parameters) {
        // No wrapping transaction: each expected failure must leave subsequent assertions usable.
        assertThatThrownBy(() -> jdbc.update(sql, parameters)).isInstanceOf(DataIntegrityViolationException.class);
    }
}
