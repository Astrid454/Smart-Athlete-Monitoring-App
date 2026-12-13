# Heart rate alerts (SAM-16)

The simulator provides training data for a university demonstration. Alerts are not a clinical monitoring system.

## Detection

The assigned Coach sets a whole-number BPM threshold in the [athlete form](athlete-management.md#threshold-configuration). Start copies this value into the training session. The panel displays this snapshot even if someone edits the profile later.

Spring Boot evaluates each newly inserted measurement while holding the existing session write lock. Above the threshold, the first reading sets threshold_violation_active and creates one alert. A reading at or below the threshold clears the flag. At a threshold of 170, the readings 170, 172, 185, 170, 175 generate alerts at 172 and 175. Pause, Resume, intensity changes and backend restarts preserve the flag. A new session starts with the flag cleared. Alerts never change training state.

The triggering measurement, flag and alert commit together. The simulator API checks sampleId before evaluation. Rejected readings and identical retries produce no alert. PostgreSQL also enforces a unique measurement_id on heart_rate_alert.

## Alert history

GET `/api/athletes/{athleteId}/alerts` uses the user JWT. Only the Athlete and their assigned Coach can read the history. Missing credentials return 401. An unknown or inaccessible athlete returns 404 for an authenticated Coach or Athlete.

The result is a JSON array of up to 20 alert objects across sessions, ordered by createdAt descending, then alertId descending. An empty history returns []. The [STOMP event](websocket.md) carries the same object in its alert field. recordedAt is the triggering measurement time, createdAt is the backend timestamp. The alert retains its original threshold.

## Demo

1. Start the backend and Angular as described in the [training guide](athlete-training-ui.md). Set the athlete threshold to 170 before starting a session.
2. Follow the [connected simulator setup](sensor-ingestion.md). From simulator/ run `java "-Dathlete.2.scenario=HIGH_HEART_RATE" -jar target/simulator.jar --connected`, replacing 2 with the athlete ID.
3. Open Monitoring as Coach and My Training as Athlete in separate browser profiles. Start RUNNING and expand Alert history. After the configured delay the simulated target rises toward 185 BPM.
4. Verify one entry per continuous crossing in both panels. Pause and resume while still above the threshold, then refresh. The same entry should remain. Stop removes the current warning and keeps the entry.
5. The integration tests use controlled readings to check recovery and another crossing. The HIGH_HEART_RATE scenario itself stays high.
