# Training interface

Athletes control their own sessions from **My Training** (`/athlete/training`). Their dashboard shows the same session and active duration. Coaches open **Monitoring** from an assigned Athlete's profile to use the same controls. Spring Boot enforces ownership and lifecycle rules. An assigned Coach can still read, pause or stop a deactivated Athlete's unfinished session.

Choose an intensity and select **Start** to create an active session. **Pause** freezes the active duration. **Resume** continues the same session. **Stop** completes an active or paused session. The next **Start** creates a new session. Intensity can be changed while active or paused, subject to the backend's account rules. RESTING is an intensity and counts as active time while the session is ACTIVE. PostgreSQL persists session state and intensity. The [SAM-06 contract](training-session-core.md) defines the REST operations and duration calculation.

## Refresh, reopening and synchronization

The training screens read the current ACTIVE or PAUSED session from Spring Boot on entry and when the tab becomes visible again. Reloading the page recovers the session after authentication has been restored. Closing the browser leaves an active session running in PostgreSQL. Reopen the application and sign in again if required to continue controlling it.

Successful commands immediately apply the returned server snapshot. If the server reports a conflict or the browser cannot determine whether a command succeeded, the screen reloads session state without resending the command. If that read fails, the user must retry loading before issuing another command. The interface interpolates the displayed active duration from the latest backend snapshot while the session is ACTIVE. PAUSED and COMPLETED show the fixed duration returned by the backend. A completed session can appear in the summary immediately after Stop or when the screen detects that its previously displayed session has completed. A fresh page load fetches the unfinished session only.

## Live monitoring (SAM-15)

The Athlete dashboard, My Training and Coach Monitoring share the training panel. The Coach opens Monitoring from the assigned athlete list or profile. The Coach dashboard remains a preview. The [STOMP contract](websocket.md) supplies state, intensity and measurements. Commands still use REST.

The indicator shows Connected after STOMP CONNECTED, Reconnecting while the client retries closed connections every five seconds, or Disconnected when inactive or rejected. A rejected STOMP connection stops retries and triggers a REST access check. Reopen the page after resolving an access problem. Token expiry requires login again. Leaving the panel or signing out closes the socket without stopping training. A silent network failure may take time to detect. While offline the timer is an estimate based on the last known state.

On entry, reconnect and tab visibility, Angular reads the current session. It subscribes before reconciliation to capture concurrent updates. A known session that disappeared from current is fetched by ID to detect completion. The session ID and asOf prevent older snapshots from reverting the screen. The panel merges samples by sampleId, orders them by recordedAt and measurementId and retains the latest 60. On Stop the heart rate statistics cover only the displayed sample window. Distance is cumulative and comes from the last reading. Speed is multiplied by 3.6 for km/h and distance is divided by 1000 for km.

### Recent measurements

GET `/api/training-sessions/{sessionId}/measurements?limit=60` requires the same user JWT and ownership as reading the session. Limit defaults to 60 and accepts 1 through 100. The response is a chronological JSON array of the latest measurements with the fields of MEASUREMENT_RECORDED except type. An empty array indicates no readings. Invalid limits return 400, unauthenticated requests 401 and missing or inaccessible sessions 404. Recovery is limited to the live window.

### Two-browser demo

1. Start PostgreSQL, Spring Boot and the [connected simulator](sensor-ingestion.md), then run npm start in frontend. The development proxy forwards /api and the /ws upgrade to localhost:8080. Deployments must also proxy /ws with WebSocket upgrades enabled.
2. In separate browser profiles sign in as Coach and the assigned Athlete. Open Monitoring and My Training respectively.
3. Start as Coach, change intensity as Athlete, then pause and resume. Check both panels for matching status, frozen time on pause, metrics and plots.
4. Interrupt one connection while the other user changes state. Restore connectivity and check that the latest readings and session state return. Refresh the Athlete tab and confirm that the session continues.
5. Stop and compare both summaries. Switching athletes must clear the previous measurements.

## Heart rate alerts

The [heart rate warning](heart-rate-alerts.md) shows the latest value above the session threshold. It clears on a reading at or below the threshold or on Stop. Monitoring and My Training include an expandable Alert history with up to 20 entries across sessions. The Athlete dashboard shows only the current warning. Restored history does not trigger a new announcement.
