# Frontend verification

Use PowerShell from the repository root with Node.js 24, npm, JDK 21 on PATH and Docker running Linux containers. Maven Wrapper builds both Java applications. No SAM services or manually created accounts are needed.

## Prepare the applications

```powershell
Push-Location frontend
try {
    npm.cmd ci
    if ($LASTEXITCODE) { throw "npm ci failed" }
    npx.cmd playwright install chromium
    if ($LASTEXITCODE) { throw "Chromium installation failed" }
} finally { Pop-Location }

foreach ($module in 'backend', 'simulator') {
    Push-Location $module
    try {
        .\mvnw.cmd -DskipTests package
        if ($LASTEXITCODE) { throw "Build failed for $module" }
    } finally { Pop-Location }
}
```

Rebuild the JARs after Java changes. The commands above prepare the E2E environment. See [Backend and simulator tests](testing.md) for running the separate JUnit suites.

## Run Angular checks

```powershell
Push-Location frontend
try {
    .\node_modules\.bin\tsc.cmd -p tsconfig.e2e.json
    if ($LASTEXITCODE) { throw "E2E type check failed" }
    npm.cmd test -- --watch=false
    if ($LASTEXITCODE) { throw "Vitest failed" }
    npm.cmd run build -- --configuration production
    if ($LASTEXITCODE) { throw "Production build failed" }
} finally { Pop-Location }
```

## Run Playwright

```powershell
.\scripts\run-frontend-e2e.ps1
```

For a visible browser or just the live IoT scenario, use either command below.

```powershell
.\scripts\run-frontend-e2e.ps1 -Headed
.\scripts\run-frontend-e2e.ps1 -Spec live-monitoring.spec.ts
```

Use the script for every run. It provisions a fresh PostgreSQL 17.9 container on a random loopback port and starts the backend JAR on 127.0.0.1:8081 with Flyway and a temporary Coach. Playwright starts Angular on 127.0.0.1:4201 using `proxy.e2e.conf.json` for REST and STOMP. Keep both ports free. The development proxy, database and volumes are separate.

Tests use unique athlete accounts, isolated browser contexts, one Chromium worker and no automatic retries. Each run uses generated credentials. The live test starts the real simulator with a fixed seed and a high heart-rate scenario for its athlete, then stops that process. Playwright manages its own Angular server. The script stops the backend it launched and its own auto-removing container on exit, including test failures.

| File under `frontend/e2e/` | Checks |
| --- | --- |
| `accounts.spec.ts` | Both roles, protected pages, login, reload, logout, creation, editing and deactivation |
| `training.spec.ts` | Athlete lifecycle, Coach commands, two-browser synchronization and recovery after closing the Athlete WebSocket |
| `live-monitoring.spec.ts` | Real measurements, charts, warnings, completed statistics and historical UTC times |
| `history.spec.ts` | Eleven sessions created through REST, Load more, filters, empty results, details, keyboard and layout checks |

The console lists the individual results. Failure screenshots and Playwright diagnostics are local to `frontend/test-results/` and may contain account data. Keep them out of source control. For startup failures check `java -version`, `docker info`, the JAR paths and ports. If the machine or shell is forcibly terminated, inspect the running processes and containers before removing any abandoned resources.

## Demo checks

At desktop, tablet and mobile widths, inspect the navigation, forms, session controls and charts. On the Coach dashboard, verify that Assigned athletes counts both active and deactivated accounts. Under Quick Actions, check that View athletes opens the list and Add athlete opens the creation form. Check keyboard focus, Escape in the deactivation dialog and the mobile menu, and error messages on invalid input. In Session Details compare the UTC chart and alert times with the session start. Live monitoring continues to use local time.
