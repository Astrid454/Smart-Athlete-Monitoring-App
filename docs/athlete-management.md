# Athlete management — SAM-05

Coaches manage accounts assigned to themselves. Athletes have read-only access to their own profile.
All endpoints require the existing JWT bearer authentication described in [authentication.md](authentication.md).

| Method | Path | Role | Success |
| --- | --- | --- | --- |
| POST | `/api/athletes` | COACH | 201, profile and `Location` header |
| GET | `/api/athletes` | COACH | 200, paginated assigned Athletes |
| GET | `/api/athletes/{id}` | Assigned COACH | 200, profile |
| PUT | `/api/athletes/{id}` | Assigned COACH | 200, updated profile |
| DELETE | `/api/athletes/{id}` | Assigned COACH | 204, deactivated account |
| GET | `/api/athletes/me` | ATHLETE | 200, caller's profile |

## Create and update

POST accepts:

```json
{
  "email": "athlete@example.test",
  "password": "<initial password>",
  "fullName": "Example Athlete",
  "heartRateThresholdBpm": 170
}
```

The initial password must contain at least 12 characters and at most 72 UTF-8 bytes. Passwords are
never trimmed. Hashing reuses SAM-04's BCrypt encoder. The server sets role ATHLETE, the authenticated
Coach's ID, enabled=true, and the UTC creation time. Client-supplied security fields cannot override them.

PUT requires all editable fields: `email`, `fullName`, and `heartRateThresholdBpm`. Omitting any of them
is a 400 error. PUT does not change the password, role, Coach assignment, enabled state or creation time.
Email and full name are trimmed; email is stored lowercase. Email must be valid and at most 254
characters; full name must be nonblank and at most 150 characters. Duplicate email is checked globally,
including Coaches and disabled accounts. PostgreSQL's case-insensitive unique index also handles races.

Profiles contain `id`, `email`, `fullName`, `coachId`, `heartRateThresholdBpm`, `enabled`, and `createdAt`.
Passwords and hashes are never returned. `/api/auth/me` retains its existing general account contract;
`/api/athletes/me` adds Athlete-specific information such as the configured threshold.

## Threshold configuration

The inclusive validation range defaults to **40–220 BPM**. Supply `ATHLETE_THRESHOLD_MIN` and
`ATHLETE_THRESHOLD_MAX` to the backend process to override it. Equivalent Spring properties are
`sam.athletes.threshold.min` and `sam.athletes.threshold.max`. Restart after changing configuration.
Startup rejects ranges that do not satisfy `1 <= min <= max <= 32767` (the PostgreSQL SMALLINT limit).
The configured range applies to both POST and PUT; changing it does not rewrite existing accounts.

Send the threshold as a JSON integer. Profile edits apply to future sessions. An ongoing session keeps its [original alert threshold](heart-rate-alerts.md).

## Listing and deactivation

GET `/api/athletes?page=0&size=20` returns `content`, `page`, `size`, `totalElements`, and `totalPages`.
Pages are zero-based, size is 1–100, and ordering is ascending account ID. Both the content and total
count are scoped to the caller's Athletes in the database. All enabled states are included by default;
add `enabled=true` or `enabled=false` to filter.

DELETE only sets `enabled=false`. It never deletes the account or related history. Repeated DELETE
returns 204. The assigned Coach can still view and edit the disabled profile, but PUT cannot re-enable
it. Disabled accounts retain their email reservation. Login and subsequent authenticated requests with
previously issued JWTs are rejected through SAM-04's existing current-account checks.

No reactivation or password reset workflow is introduced. Training session behavior, session threshold
snapshots, and deactivation policy are documented in [SAM-06](training-session-core.md).

## Errors and tests

Errors retain the existing `{ "status": ..., "message": ... }` shape. Unauthenticated access is 401;
wrong roles are 403. For Coach detail/update/delete, nonexistent, foreign-owned, and non-Athlete IDs
are all 404. Invalid fields, threshold values, pagination or parameter types produce 400. Duplicate
email produces 409. Checks run at the service boundary as well as through REST.

Run `.\mvnw.cmd verify` from `backend` with Docker running. Tests use disposable PostgreSQL 17.9,
two Coaches and multiple Athletes, signed JWTs, and no developer database. Coverage includes creation
and login, profile updates, ownership, self access, listing/filtering, validation, duplicate emails,
deactivation/token rejection, protected fields, and configurable threshold bounds. SAM-04 and schema
regression tests remain in the suite. No additional dependency or migration is required.
