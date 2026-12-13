# System Architecture — SAM-01

## Overview

Use one Spring Boot backend, an Angular frontend, a standalone Java simulator, and PostgreSQL. This keeps responsibilities clear without introducing microservices or a message broker for a two-student project.

```mermaid
flowchart LR
    UI[Angular frontend] -->|REST: authentication, queries, training commands| API[Spring Boot backend]
    API -->|WebSocket: live updates and alerts| UI
    SIM[Java IoT simulator] -->|REST: measurements| API
    SIM -->|REST: poll session state and intensity| API
    API --> DB[(PostgreSQL)]
```

## Component responsibilities

| Component | Responsibilities |
| --- | --- |
| Frontend — Angular 21, TypeScript, SCSS | Role-appropriate screens, athlete management, training controls, live monitoring, alerts, and training history. Use the Graphite & Neon Lime design system. |
| Backend — Java 21, Spring Boot | Authentication through Spring Security and JWT, authorization, athlete ownership, session transitions, measurement validation, threshold evaluation, and live event publication. |
| Persistence — PostgreSQL, Spring Data JPA, Flyway | Store application data, enforce integrity, and version schema changes. |
| Simulator — standalone Java application | Observe backend session state and intensity; generate and submit simulated heart rate, speed, cumulative distance, and timestamps approximately every 2 seconds for ACTIVE sessions. |

The repository currently contains frontend and backend scaffolds. Security, persistence, simulator behavior, and domain features described here are the target architecture, to be implemented in later issues.

## Backend organization

Organize the backend by feature: authentication, athletes, training sessions, measurements, and alerts. Keep controllers focused on transport, services on business rules and transactions, and repositories on persistence. Use request and response DTOs rather than exposing persistence entities directly.

The backend is the source of truth for session state, intensity, ownership, thresholds, and accepted measurements. The simulator does not independently start or complete sessions.

## Communication and main flows

1. **Account access:** Predefined Coaches authenticate; Coaches create Athlete accounts assigned to themselves. Human users authenticate through Spring Security and JWT.
2. **Training control:** The frontend sends REST commands. The backend checks ownership and the current state, persists the transition, and publishes an update. States are ACTIVE, PAUSED, and COMPLETED; both ACTIVE and PAUSED count as unfinished.
3. **Simulation:** The simulator polls authorized session state and intensity over REST. It generates measurements approximately every 2 seconds while ACTIVE, suspends generation while PAUSED, and stops for COMPLETED sessions. Polling introduces a short delay before commands affect generation.
4. **Ingestion and alerts:** The backend validates incoming measurements against the session's current state, persists accepted data, and evaluates the Coach-configured threshold. It emits one alert per continuous violation and permits another after recovery. Alerts do not complete or pause sessions.
5. **Monitoring and history:** The frontend receives live measurements, state changes, and alerts through WebSockets. REST supplies initial state, recovery after reconnecting, and persisted training history.

Publish live events only after the corresponding database transaction commits. Preserve the single unfinished session rule under concurrent requests through transactional checks and a database constraint; detailed schema design follows later.

## Security and failure handling

- Enforce role and Athlete ownership checks in the backend for REST access and WebSocket subscriptions; frontend visibility alone is insufficient.
- Authenticate simulator requests with a restricted service credential, separate from human accounts. This does not introduce a third user role. Specify the credential mechanism in the later security/API issue.
- Hash user passwords and supply secrets through external configuration. Do not commit credentials or JWT signing secrets.
- Reject invalid measurements and invalid session transitions consistently. A simulator's stale view of session state cannot override the backend's current state.
- A lost frontend or simulator connection does not automatically complete a session. Display connection loss, refresh authoritative state on reconnect, and retain previously persisted data.
- Live events are notifications, not the durable record. Detailed retry, duplicate-ingestion, and reconnect contracts belong to later API issues.

## Deferred design

The [WebSocket contract](websocket.md) defines live training notifications after commit. Angular restores [live monitoring](athlete-training-ui.md) and [recent heart rate alerts](heart-rate-alerts.md) on reconnect. Detailed training history remains separate. See [requirements.md](requirements.md) for product scope.
