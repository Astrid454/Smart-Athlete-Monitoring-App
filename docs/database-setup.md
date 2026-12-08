# Local database setup — SAM-03

## Prerequisites

- Java 21. Maven is provided by `backend/mvnw.cmd` (Windows) or `backend/mvnw`.
- Docker Desktop running Linux containers, with Docker Compose available.
- Internet access for the first dependency and image downloads.

Check `docker version` (both Client and Server), `docker compose version`, and `java -version`.

## Start PostgreSQL

From the repository root in PowerShell:

```powershell
Copy-Item .env.example .env
```

Edit the ignored `.env` file and fill in `DB_USERNAME` and `DB_PASSWORD` with your own local credentials.
Use a strong local password; do not commit it. If it contains `$`, wrap the value in single quotes in `.env`
to prevent Compose interpolation. `DB_NAME` defaults to `sam`, and the host `DB_PORT` to `5433`.
If port 5433 is occupied, change `DB_PORT` and use the matching port in the backend JDBC URL.

```powershell
docker compose up -d --wait db
docker compose ps
```

Compose runs PostgreSQL **17.9**, binds it only to localhost, and retains data in a named volume.
The local Compose user owns the database so Flyway can create tables. This setup is for local
development; application authorization still belongs in backend services.

## Run the backend and apply migrations

Compose reads `.env` automatically; Spring Boot does not. In IntelliJ's `BackendApplication` run
configuration, supply these environment variables using the same credentials as `.env`:

| Variable | Value |
| --- | --- |
| `DB_URL` | `jdbc:postgresql://localhost:5433/sam` (adapt port/name if changed) |
| `DB_USERNAME` | Your `.env` username |
| `DB_PASSWORD` | Your `.env` password |

Alternatively set those variables in your current PowerShell process, then run:

```powershell
cd backend
.\mvnw.cmd spring-boot:run
```

`DB_URL` defaults to the URL above. Username and password have no source-controlled defaults.
Flyway automatically applies `backend/src/main/resources/db/migration/V1__create_initial_schema.sql`
on the first startup. Logs should report migration to version 1. Subsequent startups validate the
checksum and report the schema is up to date.

Flyway is the only schema creation mechanism. Hibernate uses `ddl-auto=validate`, SQL script
initialization is disabled, Open Session in View is disabled, and Hibernate uses UTC for JDBC.
There are no JPA entities in SAM-03; Hibernate validation will become meaningful as mappings are
added in later issues. PostgreSQL integration tests verify the schema now.

The migration creates exactly the four domain tables specified in [data-model.md](data-model.md),
plus Flyway's own history table. It includes the prescribed checks, restrictive foreign keys,
unique constraints, and indexes. It does not create accounts or add seed credentials.
Cross-row role checks, command transitions, sample ordering/idempotency, threshold snapshots,
alert suppression, and authorization remain service responsibilities for later feature issues.

## Inspect the database

From the repository root:

```powershell
docker compose exec db sh -c 'psql -U "$POSTGRES_USER" -d "$POSTGRES_DB"'
```

Inside `psql`:

```sql
\dt
\d app_user
\d training_session
\d measurement
\d heart_rate_alert
SELECT version, description, success FROM flyway_schema_history ORDER BY installed_rank;
\q
```

Expect four domain tables and one successful V1 history entry. Restart the backend to verify
V1 is not reapplied. `docker compose restart db` preserves stored data; after the database is
healthy, reconnect and inspect the same history entry.

## Run database integration tests

Keep Docker running. No `.env`, manually started database, or local database credentials are
required for tests:

```powershell
cd backend
.\mvnw.cmd verify
```

Testcontainers creates disposable PostgreSQL 17.9 containers on dynamically allocated ports.
Spring Boot service connections direct both Flyway and the application datasource to them.
Tests never use the Compose database. Docker must be available: tests fail instead of silently
skipping database verification. Reports are in `backend/target/surefire-reports/`.

Tests cover context startup, migration validation/re-execution, table/index presence, defaults,
numeric precision, role-dependent null checks, case-insensitive email uniqueness, unfinished
session uniqueness, session timing and duration checks, finite/nonnegative measurements,
sample and alert uniqueness, foreign keys, and restrictive deletion.

## Stop and troubleshoot

`docker compose down` stops the local database and retains its volume. Avoid adding `-v` unless
you intentionally want to delete all local database data.

- Connection refused: check Docker, `docker compose ps`, and the configured host port.
- Authentication failure: compare backend variables with `.env`. PostgreSQL initialization
  credentials only take effect when the volume is first created; editing `.env` does not change
  existing database passwords. Use the original credentials or explicitly change them in PostgreSQL.
- Checksum mismatch: do not edit migrations already applied to a shared database. Add a new
  versioned migration instead. Flyway clean is disabled.
- Dependency download failure: check network access and rerun Maven. Versions are managed by
  the existing Spring Boot parent; SAM-03 does not change the Boot or Java version.
