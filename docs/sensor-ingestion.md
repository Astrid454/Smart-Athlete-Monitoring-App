# Sensor ingestion (SAM-13)

One trusted simulator polls all unfinished sessions and sends readings to Spring Boot. Coach and Athlete controls still use the [SAM-06 endpoints](training-session-core.md). Angular's metric cards still display browser demo data. Check simulator logs and PostgreSQL for real ingestion.

## Run locally

1. Use Java 21 and Docker. Follow [database setup](database-setup.md) and [authentication](authentication.md) for database variables, JWT and initial Coach provisioning. From the repository root run `docker compose up -d --wait db`.
2. Generate a **separate** random service key. Use the same value in the environment of both processes, never as a command argument or committed property. Spring Boot and Java do not load the Compose `.env` automatically. For example, in PowerShell with backend variables already set, start the backend in a second window inheriting the key.

```powershell
$bytes = New-Object byte[] 32
$rng = [Security.Cryptography.RandomNumberGenerator]::Create()
$rng.GetBytes($bytes)
$rng.Dispose()
$env:SIMULATOR_API_KEY = [Convert]::ToBase64String($bytes)
Start-Process powershell -WorkingDirectory (Resolve-Path backend) -ArgumentList '-NoExit','-Command','.\mvnw.cmd spring-boot:run'
```

3. Sign in as Coach and choose two assigned athletes. Substitute their actual athlete IDs below. Start the simulator from the original shell after the backend has started.

```powershell
$env:SIMULATOR_BASE_URL = 'http://localhost:8080'
Push-Location simulator
.\mvnw.cmd clean verify
java "-Dathlete.2.scenario=NORMAL" "-Dathlete.3.scenario=HIGH_HEART_RATE" -jar target/simulator.jar --connected
Pop-Location
```

4. Start both sessions at RUNNING from the existing training controls. After about 35 active seconds expect roughly 155 and 185 BPM. Pause one athlete, change intensity, resume, then complete each session. Use Ctrl+C to exit the simulator. The server retains session state independently.
5. Inspect the database in a SQL client connected to the configured PostgreSQL database.

```sql
SELECT s.id, s.athlete_id, s.state, count(m.id) AS samples,
       max(m.heart_rate_bpm) AS peak_bpm, max(m.distance_m) AS distance_m
FROM training_session s LEFT JOIN measurement m ON m.session_id = s.id
GROUP BY s.id ORDER BY s.id DESC;

SELECT session_id, sample_id, recorded_at, received_at, heart_rate_bpm, speed_mps, distance_m
FROM measurement ORDER BY recorded_at DESC LIMIT 20;
```

## REST contract

Use HTTPS outside localhost. Both routes require `Authorization: Bearer <SIMULATOR_API_KEY>`. The service key grants access to these operations only. Missing or short keys (under 32 characters) disable service access. User JWTs do not grant service access. Use a single simulator instance per backend and protect the key as it covers all athletes.

### GET /api/simulator/sessions

A successful response is a complete snapshot. Only ACTIVE and PAUSED sessions appear. A missing session in a successful snapshot means it has completed. Failed polls never imply completion.

```json
{
  "asOf": "2026-12-13T10:00:20Z",
  "sessions": [{
    "sessionId": 101, "athleteId": 2, "state": "ACTIVE", "intensity": "RUNNING",
    "activeDurationMs": 20000, "lastActiveStartedAt": "2026-12-13T10:00:00Z",
    "lastDistanceM": 77.452
  }]
}
```

The simulator waits 2000 ms between polls by default. Change `simulation.interval-ms` in the simulator configuration or via a Java system property. The initial snapshot seeds distance and active time without backfilling. Each subsequent update adds only the change in active duration, using the previous speed. A newly observed pause closes its active fraction without emitting a reading. Changes to `lastActiveStartedAt` invalidate queued samples even if pause and resume occurred between polls.

On poll failure no new readings are generated. After reconnect the next snapshot accounts for the confirmed active delta once at the last known speed. No intermediate readings are fabricated. An intensity change becomes visible on the next poll. Movement during an outage is an estimate. A process restart restores the last persisted distance, not unacknowledged progress or the exact random sequence.

### POST /api/simulator/measurements

Send one JSON object with `Content-Type: application/json`.

```json
{
  "sampleId": "19b505f3-f48b-447f-81b7-26cccf58af15",
  "sessionId": 101, "recordedAt": "2026-12-13T10:00:22Z",
  "heartRateBpm": 156, "speedMps": 3.889, "distanceM": 85.230
}
```

The backend resolves ownership through the session, locks its row and sets receipt time. New samples require ACTIVE state, a timestamp inside the current interval, strict time ordering, at most 5 seconds into the future and nondecreasing distance. RESTING is active. Limits are 40–220 BPM, 0–30 km/h converted to m/s and 0–999999999.999 metres. Heart-rate thresholds do not affect ingestion.

201 indicates a new row. Replaying the same UUID and payload returns 200 with the original receipt even after pause or completion. Comparisons use UTC microseconds and three decimal places for speed and distance. Conflicting reuse returns 409. The global unique constraint also covers concurrent requests.

```json
{
  "measurementId": 501, "sampleId": "19b505f3-f48b-447f-81b7-26cccf58af15",
  "sessionId": 101, "receivedAt": "2026-12-13T10:00:22.125Z"
}
```

Errors follow the backend status/message format. Invalid input returns 400, invalid credentials 401, denied access 403, missing session 404, state/order or UUID conflicts 409. Correct credentials and restart on authentication failure. Ordinary client errors are not retried. Polling refreshes state independently.

Connections time out after 2 seconds and requests after 3 seconds. I/O failures, 408, 429 and 5xx allow at most three POST attempts with identical bytes and waits of 500 and 1000 ms. Each session sends in order with up to 10 queued samples. Overflow drops the oldest waiting item. Failed attempts, overflow and accepted samples are logged without keys. No durable offline buffer exists. Pause, completion and interval changes cancel pending work. The server checks any request already in flight.

## Automated end-to-end check

With Docker running, from the repository root run

```powershell
Push-Location simulator
.\mvnw.cmd clean verify
Pop-Location
Push-Location backend
.\mvnw.cmd "-Dsimulator.jar=../simulator/target/simulator.jar" clean verify
Pop-Location
```

The optional `simulator.jar` property enables the two-athlete test. It starts an isolated PostgreSQL 17.9 container, a real HTTP server on a random port and the simulator JAR. It drives the training REST API, checks stored readings and prints a PostgreSQL summary. See `backend/target/simulator-e2e.log` for the process output. Without this property the backend tests still exercise the REST contract and database independently.
