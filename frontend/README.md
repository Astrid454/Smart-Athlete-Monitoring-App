# SAM frontend

Angular 21 standalone application with SCSS, reactive forms, signal-based authentication state, and Vitest tests.

## Local development

1. Start PostgreSQL and Spring Boot using the [database setup](../docs/database-setup.md). Configure a signing key and provision a Coach using the [authentication guide](../docs/authentication.md).
2. Run `npm ci` and `npm start` from `frontend/`, then open http://localhost:4200. Angular proxies `/api` to Spring Boot at `http://localhost:8080`. Set the proxy target in `proxy.conf.json` if Spring Boot uses another address.
3. Sign in with the provisioned Coach and create an Athlete from **Athletes → Add athlete**. The Athlete can then sign in with the initial password.

For production, serve the SPA over HTTPS, route `/api` to Spring Boot on the same origin, and fall back to `index.html` for Angular routes. The application uses the production or development API base in `src/environments/`. If deploying to different origins, set the relevant API base to the full backend URL ending in `/api` and configure Spring's `CORS_ALLOWED_ORIGINS` with the exact frontend origin. API base URLs are public build configuration.

## Authentication and athlete data

Spring Boot returns a short-lived access token at sign-in. Angular stores the token and its expiry in `sessionStorage` and validates a stored session with `GET /api/auth/me` when the SPA opens. A workspace opens only after the backend confirms the identity. Reloading in the same tab can restore a valid session, and a temporary connection failure allows the user to retry. Expiry and a protected `401` clear the current session. Logout clears local state, and Spring Boot has no logout endpoint, refresh token, or per-token revocation. A copied token can remain usable until expiry while the account is enabled.

`sessionStorage` is readable by JavaScript running on the frontend origin, so an XSS vulnerability could expose the token. Use HTTPS in deployed environments and keep access tokens, passwords, and authorization headers out of logs, diagnostics, and source control. When browser storage is unavailable, the current page can use its in-memory session and a reload requires sign-in.

The Coach sees PostgreSQL-backed athlete counts and profiles. The list is paginated by the server, with case-insensitive name filtering on the displayed page. Deactivation keeps the profile visible to its Coach and blocks the Athlete's authentication and subsequent requests. The Athlete dashboard uses `GET /api/athletes/me`. See [the Athlete Management contract](../docs/athlete-management.md) for request fields and threshold configuration. **My Training** and the assigned Athlete's **Monitoring** page use Spring Boot for session controls and recovery. The [training guide](../docs/athlete-training-ui.md) describes refresh behavior, cross-user synchronization and live measurements over STOMP. The development proxy forwards /ws to Spring Boot.

## Verification

- From `frontend/`, run `npm test -- --watch=false` and `npm run build -- --configuration production`.
- From `backend/`, run `.\mvnw.cmd verify` on Windows with Docker running. Testcontainers provides disposable PostgreSQL.
- With a dedicated test database, verify both roles in a browser. Create, edit and deactivate an Athlete, reload a protected route with a valid session, verify the Athlete reads the updated profile, and check that deactivation prevents session restoration. Use a second Coach to confirm the first Coach's profiles are unavailable. Create more than 20 Athletes to verify the next page and its local filter.
