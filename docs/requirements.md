# Product Requirements — SAM-01

## Purpose and scope

Smart Athlete Monitoring is a two-student university IoT project for monitoring simulated athlete training sessions. The MVP includes account access, athlete management, training controls, live monitoring, heart-rate alerts, and training history.

Real wearable integration, advanced analytics, and production-scale infrastructure are outside the MVP.

## Users and permissions

- **COACH:** Uses a predefined account, creates Athlete accounts, manages assigned Athletes and their heart-rate thresholds, controls their sessions, and views their live data and history.
- **ATHLETE:** Views their own information, live data, alerts, and training history, and controls their own sessions.
- Each Athlete belongs to exactly one Coach. Coaches cannot access another Coach's Athletes, and Athletes cannot access another Athlete's information.
- The backend enforces these permissions for REST operations and WebSocket subscriptions.

## Functional requirements

| ID | Requirement |
| --- | --- |
| FR-01 | Authenticate users through Spring Security and JWT. Coach accounts are predefined; Coaches create Athlete accounts assigned to themselves. |
| FR-02 | Allow Coaches to manage only their assigned Athletes and configure each Athlete's heart-rate threshold. |
| FR-03 | Allow an Athlete or their assigned Coach to start, pause, resume, and complete a training session. |
| FR-04 | Use session states ACTIVE, PAUSED, and COMPLETED. An Athlete can have at most one unfinished session, including a paused session. |
| FR-05 | Support RESTING, WALKING, JOGGING, and RUNNING intensities. Intensity is separate from session state; RESTING is an active training intensity. |
| FR-06 | Generate simulated measurements approximately every 2 seconds during ACTIVE sessions, adapting to the selected intensity. Measurements contain heart rate, speed, cumulative session distance, and a timestamp. |
| FR-07 | Show authorized users live measurements, session state, intensity, and heart-rate alerts. |
| FR-08 | Generate one alert per continuous heart-rate threshold violation. Further measurements above the threshold do not create another alert until the heart rate returns to or below the threshold and exceeds it again. Alerts never automatically stop a session. |
| FR-09 | Persist sessions, accepted measurements, and alerts. Allow authorized users to review completed sessions and their recorded data. |

## Session behavior

- Starting a session creates it in ACTIVE state.
- ACTIVE sessions can be paused or completed; PAUSED sessions can be resumed or completed.
- COMPLETED is terminal. Starting another session creates a new session.
- Pausing stops measurement generation and distance accumulation. Resuming continues the same session and cumulative distance.
- The backend validates every transition and rejects conflicting commands, including concurrent attempts to start a second unfinished session.

## Quality requirements

- Validate incoming data and return consistent, understandable errors.
- Protect credentials and JWT secrets; keep secrets out of source control.
- Treat persisted backend data as authoritative. Show connection loss and refresh current state after reconnecting.
- Use UTC timestamps and consistent measurement units: heart rate in bpm, speed in m/s, and distance in metres.
- Follow the Graphite & Neon Lime palette in `AGENTS.md`, with responsive layouts, keyboard-accessible controls, and readable status indicators.
- Keep setup and operation manageable on student development machines. The approximate 2-second sampling interval is a simulation target, not a hard real-time guarantee.

## MVP acceptance checks

1. A predefined Coach can sign in and create an Athlete assigned to that Coach; the Athlete can sign in.
2. Requests and subscriptions for another user's Athlete data are denied.
3. Either authorized role can start, pause, resume, change intensity, and complete a session. A second unfinished session is prevented.
4. An ACTIVE session receives simulated measurements approximately every 2 seconds. Pausing stops generation; resuming preserves the session and distance.
5. A continuous threshold violation produces one alert. Recovery followed by another violation produces a new alert, without automatically stopping training.
6. Completed sessions and their recorded measurements remain available in authorized training history.

Detailed database design, API contracts, and threshold-change edge cases will be specified in later implementation issues.
