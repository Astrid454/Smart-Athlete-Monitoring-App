# Backend and simulator tests

Run these PowerShell commands from the repository root with JDK 21 on PATH and Docker running with Linux containers. Maven Wrapper downloads Maven and dependencies as needed. Docker needs access to the PostgreSQL 17.9 image on the first run.

The tests create disposable PostgreSQL databases with Testcontainers, run Flyway migrations and prepare their own accounts and sessions. The HTTP and WebSocket integration tests use random ports. No local database, running SAM services or manually configured credentials are required.

## Full suite including end-to-end testing

Build the simulator first so the backend launches the current JAR. Stop if either Maven build fails.

```powershell
Push-Location simulator
try {
    .\mvnw.cmd clean verify
    if ($LASTEXITCODE -ne 0) { throw "Simulator verification failed" }
} finally {
    Pop-Location
}

Push-Location backend
try {
    .\mvnw.cmd "-Dsimulator.jar=../simulator/target/simulator.jar" clean verify
    if ($LASTEXITCODE -ne 0) { throw "Backend verification failed" }
} finally {
    Pop-Location
}
```

The simulator suite uses a local JDK HTTP server to exercise retries and recovery. The backend suite covers authentication, ownership, account deactivation, concurrent training commands, ingestion, alerts, WebSocket delivery and training history.

The `simulator.jar` property enables `MeasurementIntegrationTests.twoAthletesWithRealSimulator`. The test starts a separate Java process with a temporary service key, sends commands through Spring Boot and checks the measurements stored for two athletes in PostgreSQL. It stops the simulator afterwards. See the [ingestion contract](sensor-ingestion.md) for retry and synchronization rules.

## Individual runs

Run the desired command inside the indicated directory. Each `clean` removes the previous reports for that module.

| Directory | Scope | PowerShell command |
| --- | --- | --- |
| `simulator` | Simulator tests and JAR | `.\mvnw.cmd clean verify` |
| `backend` | Backend with the simulator E2E test skipped | `.\mvnw.cmd clean verify` |
| `backend` | Only the E2E test after building the JAR | `.\mvnw.cmd "-Dtest=MeasurementIntegrationTests#twoAthletesWithRealSimulator" "-Dsimulator.jar=../simulator/target/simulator.jar" test` |

## Checking results

Check both Maven summaries for `BUILD SUCCESS`, zero failures and zero errors. The full run should have zero skipped tests. Surefire reports are in `simulator/target/surefire-reports/` and `backend/target/surefire-reports/`.

In the backend XML report for `MeasurementIntegrationTests`, check that the `twoAthletesWithRealSimulator` test case has no skipped, error or failure element. If it was skipped, check the Maven property. If it failed, check that `java -version` reports Java 21, the JAR exists and Docker is available. The simulator process writes to `backend/target/simulator-e2e.log`.
