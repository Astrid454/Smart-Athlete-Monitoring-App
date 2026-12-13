# Authentication and authorization — SAM-04

The backend authenticates predefined Coaches and existing Athletes with short-lived JWT access
tokens. Athlete creation and management are documented in [SAM-05](athlete-management.md).
There is no public registration API.

## Configuration

The [WebSocket endpoint](websocket.md) accepts the same user JWT in STOMP CONNECT. The simulator key is restricted to REST ingestion and polling.

For simulator-only credentials and the separate bearer token filter chain see [sensor ingestion](sensor-ingestion.md).

Keep the existing database environment variables described in [database-setup.md](database-setup.md).
Supply these additional variables to the backend process; Spring Boot does not automatically read `.env`.

| Variable | Meaning | Default |
| --- | --- | --- |
| `JWT_SECRET` | Base64-encoded random signing key, at least 32 decoded bytes | Required |
| `JWT_ISSUER` | Expected token issuer | `sam-backend` |
| `JWT_AUDIENCE` | Expected API audience | `sam-api` |
| `JWT_EXPIRATION` | Positive duration, such as `15m` or `PT15M` (at least one second) | `15m` |
| `CORS_ALLOWED_ORIGINS` | Comma-separated exact frontend origins | `http://localhost:4200` |

Generate a signing key locally in PowerShell and set it for the current process:

```powershell
$env:JWT_SECRET = [Convert]::ToBase64String([Security.Cryptography.RandomNumberGenerator]::GetBytes(32))
```

Keep the key stable across restarts if existing tokens should remain valid. Changing it invalidates
all previously issued tokens. Never commit keys, passwords, or bearer tokens. HS256 is pinned;
tokens validate issuer, audience, subject, issuance and expiry, with 30 seconds of clock tolerance.
Use HTTPS outside local development.

## Predefined Coach provisioning

For an explicit initial provisioning run, set `SAM_SECURITY_BOOTSTRAP_ENABLED=true`, `COACH_EMAIL`,
`COACH_FULL_NAME`, and `COACH_PASSWORD` in the backend process environment. The password must have at
least 12 characters and at most 72 UTF-8 bytes. The bootstrap stores a salted BCrypt hash with cost 12.
Disable provisioning and remove the provisioning password from configuration after use.
Provisioning an existing Coach email does not reset its password or enable a disabled account;
an existing Athlete email causes provisioning to fail. No credentials are seeded by Flyway.

## REST contract

`POST /api/auth/login` accepts JSON with `email` and `password`. Email lookup is case insensitive
and trims surrounding whitespace; passwords are never trimmed. Passwords over 72 UTF-8 bytes are
rejected rather than truncated. A successful response contains:

```json
{
  "accessToken": "<signed access token>",
  "tokenType": "Bearer",
  "expiresIn": 900,
  "user": { "id": 1, "email": "<account email>", "fullName": "<name>", "role": "COACH" }
}
```

`expiresIn` is in seconds and follows `JWT_EXPIRATION`. Login responses use `Cache-Control: no-store`.
Send `Authorization: Bearer <accessToken>` on protected requests. `GET /api/auth/me` returns the
same safe user representation. Passwords and hashes are never returned.

Authentication uses no HTTP session, cookie, form login, or HTTP Basic fallback. CSRF is disabled
because credentials are supplied exclusively in the Authorization header. CORS allows only configured
origins. Unknown credentials, wrong passwords, and disabled accounts produce the same generic 401.
Malformed JSON and invalid request fields produce 400. Error bodies contain `status` and `message`.

Tokens contain an account ID subject and no role or ownership claims. Each authenticated request
reloads the account and uses its current role; deleted or disabled accounts receive 401. Logout is
client-side token disposal. There are no refresh tokens or per-token revocation; otherwise access
ends at expiry. Login throttling, password recovery, and password-change workflows are deferred.

## Ownership boundary for subsequent features

Inject `AthleteAuthorization` and invoke its public methods through the Spring-managed bean before
accessing protected data. `requireAccess(athleteId)` allows the Athlete themselves or their assigned
Coach. `requireCoachAccess(athleteId)` additionally requires COACH. Method security guards direct
service invocations. Inaccessible, nonexistent, and non-Athlete targets all produce 404; an incorrect
role produces 403. Role and Coach reassignment are outside the MVP.

Future session, measurement, and alert services must resolve the Athlete from persisted relationships
and call this boundary before reads or mutations. Filter list queries by ownership before pagination.
These domain endpoints, WebSocket subscription security, and restricted simulator credentials are
not implemented in SAM-04; they must apply authorization when introduced. Do not authorize by
request-supplied ownership fields or frontend visibility.

## Verification

Run `.\mvnw.cmd verify` from `backend` (or `./mvnw verify` on Unix). Docker must be running.
Tests use a disposable PostgreSQL 17.9 database and a test-only signing key, never the local database.
MockMvc tests exercise the real bearer filter and signed JWTs; database integration tests verify login,
deactivation and ownership using persisted Coach/Athlete fixtures. Additional tests cover bad claims,
signatures, algorithms, configuration, password hashing, role denials, validation and CORS. Existing
schema tests remain in place. Athlete management tests are documented in [SAM-05](athlete-management.md).
