# Live training events (SAM-14)

Spring Boot serves STOMP 1.2 over native WebSocket at `ws://localhost:8080/ws`. Use `wss://` outside local development. The in-memory Spring simple broker runs in one backend process. No SockJS, external broker or separate login is needed.

## Connection and permissions

1. Obtain the user access token through [REST login](authentication.md).
2. Open the WebSocket with the STOMP subprotocol `v12.stomp`. Browser origins must match the backend's configured allowed origins. The HTTP upgrade alone grants no subscription rights.
3. Put `Authorization: Bearer <access-token>` in the STOMP CONNECT headers. Do not put credentials in the URL or enable frame logging with real credentials. Wait for CONNECTED.
4. Subscribe using distinct STOMP subscription IDs. Use only the exact destinations below with positive decimal IDs. Client SEND frames, wildcards, invalid subscriptions and invalid credentials are rejected. Treat ERROR as a failed connection.

| Destination | Events | Access check |
| --- | --- | --- |
| `/topic/athletes/{athleteId}/sessions` | SESSION_STARTED, SESSION_PAUSED, SESSION_RESUMED, SESSION_COMPLETED, INTENSITY_CHANGED | The athlete or their assigned coach |
| `/topic/athletes/{athleteId}/alerts` | HEART_RATE_ALERT | The athlete or their assigned coach |
| `/topic/sessions/{sessionId}/measurements` | MEASUREMENT_RECORDED | The same rule using the persisted session's athlete |

The REST JWT decoder verifies the signature and claims at CONNECT. A valid enabled account is required. The simulator service key cannot authenticate STOMP. The server retains only the authenticated account and JWT expiry per connection for message checks. Spring manages subscriptions and disconnects.

On SUBSCRIBE and before handling each outgoing data message on Spring's outbound worker, the backend checks expiry, account status, role and current ownership. Missing identity or a failed check suppresses delivery. This adds database reads per recipient. The original JWT signature is not decoded again. A disabled athlete loses access while their enabled assigned coach can still monitor the session. A socket may stay open past expiration or deactivation. Messages already past the check cannot be recalled. Reconnect with a valid token after expiry. Disconnecting never changes training state.

## JSON contract

Session notifications reuse the [REST session response](training-session-core.md). A new session starts ACTIVE. Resume also sets ACTIVE. Stop emits SESSION_COMPLETED. Changing intensity while paused keeps PAUSED. Setting the current intensity again emits nothing.

```json
{
  "type": "SESSION_PAUSED",
  "session": {
    "id": 101, "athleteId": 2, "state": "PAUSED", "intensity": "RUNNING",
    "startedAt": "2026-12-13T10:00:00Z", "completedAt": null,
    "thresholdBpm": 170, "activeDurationMs": 30000, "asOf": "2026-12-13T10:00:30Z"
  }
}
```

Measurement events carry the normalized values stored by [sensor ingestion](sensor-ingestion.md). Times are UTC, speed is m/s and cumulative distance is in metres.

```json
{
  "type": "MEASUREMENT_RECORDED",
  "measurementId": 501, "sampleId": "19b505f3-f48b-447f-81b7-26cccf58af15",
  "sessionId": 101, "athleteId": 2,
  "recordedAt": "2026-12-13T10:00:22Z", "receivedAt": "2026-12-13T10:00:22.125Z",
  "heartRateBpm": 156, "speedMps": 3.889, "distanceM": 85.230
}
```

## Delivery and SAM-15

Keep training commands on REST. Subscribe to the athlete destination to discover starts, fetch the current session on entry or reconnect and subscribe to its measurements. After completion unsubscribe from that session's measurements. Compare session IDs and `asOf`, and use `sampleId` and `recordedAt` for readings. Asynchronous events can arrive out of order or race the REST response.

Spring transaction listeners publish only after commit. Rejected requests, rollbacks and identical HTTP retries emit no second event. Live delivery is best effort. A connection gap or broker error can lose notifications. PostgreSQL remains authoritative. The broker has no replay. Angular restores the recent chart window through the [SAM-15 REST endpoint](athlete-training-ui.md#recent-measurements).

## Local verification

With Docker running, from `backend/` run

```powershell
.\mvnw.cmd "-Dtest=WebSocket*Tests" test
.\mvnw.cmd clean verify
```

The integration test uses PostgreSQL Testcontainers, a random HTTP port and real Java STOMP clients. It submits a reading through the simulator HTTP API with a temporary service key, prints the events received by both clients and verifies rejection of other accounts. Search for `WS DEMO` in the output. See the [ingestion test instructions](sensor-ingestion.md) to include the optional simulator JAR test.

## Heart rate alerts (SAM-16)

Subscribe alongside the athlete session topic. The backend publishes after commit. Alert and measurement events can arrive in either order. Merge [recent alerts](heart-rate-alerts.md) by alertId on entry and reconnect.

```json
{
  "type": "HEART_RATE_ALERT",
  "alert": {
    "alertId": 15, "athleteId": 2, "sessionId": 101, "measurementId": 524,
    "heartRateBpm": 174, "thresholdBpm": 170,
    "recordedAt": "2026-12-13T10:15:32Z", "createdAt": "2026-12-13T10:15:32.125Z"
  }
}
```
