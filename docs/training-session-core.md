# Training session core — SAM-06

All endpoints use the existing JWT bearer authentication. An Athlete controls their own sessions;
a Coach controls only sessions belonging to assigned Athletes. Ownership is checked in services using
`AthleteAuthorization`; session-ID operations derive ownership from the persisted session.

## REST API

| Method | Path | Behavior |
| --- | --- | --- |
| POST | `/api/athletes/{athleteId}/sessions` | Start; 201 with session and Location |
| GET | `/api/athletes/{athleteId}/sessions/current` | Get ACTIVE/PAUSED session; 404 if absent |
| GET | `/api/training-sessions/{sessionId}` | Get one session, including a completed session |
| POST | `/api/training-sessions/{sessionId}/pause` | ACTIVE → PAUSED |
| POST | `/api/training-sessions/{sessionId}/resume` | PAUSED → ACTIVE |
| POST | `/api/training-sessions/{sessionId}/complete` | ACTIVE or PAUSED → COMPLETED |
| PUT | `/api/training-sessions/{sessionId}/intensity` | Set intensity while ACTIVE or PAUSED |

Start and intensity requests require JSON such as `{ "intensity": "WALKING" }`. Supported values
are RESTING, WALKING, JOGGING, and RUNNING. Start has no default intensity. Pause, resume, and complete
need no body. Successful commands other than start return 200 with the updated session.

Session responses contain `id`, `athleteId`, `state`, `intensity`, `startedAt`, `completedAt`,
`thresholdBpm`, `activeDurationMs`, and `asOf`. Timestamps use UTC; `completedAt` is null until completion.
`asOf` is the server instant used to calculate duration. Internal interval and alert suppression fields
are not exposed. Clients cannot supply state, timestamps, duration, or the threshold snapshot.

Repeated pause/resume/complete requests conflict with the current state and return 409. COMPLETED is
terminal. Setting the existing intensity again succeeds without resetting duration. RESTING is an
ACTIVE intensity, not a pause. A PAUSED session remains unfinished and blocks starting another session.
After completion, a new start creates a new session ID.

## Duration and threshold snapshot

Start stores zero accumulated duration and the same backend time for `started_at` and
`last_active_started_at`. Pause closes the active interval, adds its duration truncated to whole
milliseconds, and clears the open interval timestamp. Resume opens a new interval. Completing an
ACTIVE session closes its interval; completing a PAUSED session preserves accumulated duration.

For reads, ACTIVE duration is accumulated duration plus elapsed time in the current interval.
PAUSED and COMPLETED durations are fixed. Reads never persist elapsed time. There is no scheduler,
timer counter, or dependency on measurements. For example, 30 seconds active, 20 paused and 15 active
produces 45,000 ms active duration. ACTIVE time continues during connection loss and backend downtime;
persisted interval timestamps reconstruct it after restart.

The server uses an injectable UTC Clock and timestamps at PostgreSQL microsecond precision. It reads
command time after acquiring locks. Negative active intervals and times inconsistent with accumulated
duration are rejected with 409. Clock synchronization remains an operational assumption: the existing
schema does not retain every pause timestamp, so it cannot detect every clock rollback while paused.

Start snapshots the Athlete's stored threshold. Later profile edits or validation-range changes never
alter that snapshot. Intensity and lifecycle changes preserve alert suppression state. Alert processing
belongs to a later issue.

## Concurrency and disabled accounts

Each start locks the Athlete row, refreshes account state, checks enabled status and unfinished-session
existence, and inserts within one transaction. PostgreSQL's existing partial unique index remains the
final guarantee; a violation of `uq_training_session_unfinished` is translated to 409.

Existing-session commands lock the Athlete first, then refresh and lock the session row before checking
state and changing it. Athlete deactivation acquires the same Athlete lock, defining a serial order
against start/resume. Locks last until commit. Future ingestion code must use the same session-row lock
and avoid reversing the Athlete/session lock order. In-memory synchronization is not used.

A disabled Athlete cannot authenticate. Their assigned Coach can still read, pause, or complete existing
sessions, but cannot start, resume, or change intensity for them. Deactivation does not automatically
pause or complete a session. If start/resume commits before deactivation, the session may remain ACTIVE;
the Coach can explicitly pause or complete it. If deactivation wins the lock first, start/resume fails.

## Errors and verification

The existing JSON error shape is retained. Missing/invalid authentication returns 401; unsupported
roles return 403; missing or inaccessible Athlete/session resources return 404. Invalid JSON, missing
intensity and invalid enum/path values return 400. Invalid lifecycle transitions, disabled-target
restrictions, unfinished-session conflicts and inconsistent command times return 409.

Run `.\mvnw.cmd verify` from `backend` with Docker running. Unit tests exercise duration arithmetic,
transitions, precision, RESTING, intensity changes, and backward-time rejection. MockMvc/PostgreSQL
tests cover both roles, ownership, persistence, snapshots, deactivation, concurrent starts, duplicate
commands, conflicting lifecycle commands, and deactivation racing with start/resume. Existing security,
Athlete management and schema tests remain part of verification.

No migration or dependency is added. IoT simulation, measurement ingestion, WebSocket publication,
alerts, and paginated training history are outside SAM-06.
