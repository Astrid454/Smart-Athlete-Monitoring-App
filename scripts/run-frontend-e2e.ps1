param([switch]$Headed, [string]$Spec)
$ErrorActionPreference = 'Stop'
$root = Split-Path $PSScriptRoot
$jar = Join-Path $root 'backend\target\backend-0.0.1-SNAPSHOT.jar'
foreach ($file in @($jar, "$root\simulator\target\simulator.jar", "$root\frontend\node_modules\.bin\playwright.cmd")) {
    if (!(Test-Path -LiteralPath $file)) { throw "Missing $file. Follow docs/frontend-testing.md first." }
}
foreach ($port in 8081, 4201) {
    if ([Net.NetworkInformation.IPGlobalProperties]::GetIPGlobalProperties().GetActiveTcpListeners().Port -contains $port) {
        throw "E2E port $port is already occupied."
    }
}

$container = $null
$backend = $null
$oldPassword = $env:SAM_E2E_PASSWORD
$oldKey = $env:SAM_E2E_KEY
Push-Location "$root\frontend"
try {
    $dbPassword = [guid]::NewGuid().ToString('N')
    $id = docker run --rm -d -p 127.0.0.1::5432 -e POSTGRES_DB=sam_e2e -e "POSTGRES_PASSWORD=$dbPassword" postgres:17.9
    if ($LASTEXITCODE -ne 0 -or $id -notmatch '^[a-f0-9]{64}$') { throw 'PostgreSQL container failed to start.' }
    $container = $id
    $binding = docker port $container 5432/tcp
    if ($binding -notmatch '^127\.0\.0\.1:(\d+)$') { throw 'Expected an isolated PostgreSQL port.' }
    $dbPort = $Matches[1]
    $deadline = (Get-Date).AddSeconds(60)
    do {
        docker exec $container pg_isready -h 127.0.0.1 -U postgres -d sam_e2e | Out-Null
        if ($LASTEXITCODE -eq 0) { break }
        if ((Get-Date) -gt $deadline) { throw 'PostgreSQL did not become ready.' }
        Start-Sleep -Milliseconds 500
    } while ($true)

    $env:SAM_E2E_PASSWORD = [guid]::NewGuid().ToString('N')
    $env:SAM_E2E_KEY = [guid]::NewGuid().ToString('N')
    $start = New-Object System.Diagnostics.ProcessStartInfo
    $start.FileName = 'java'
    $start.UseShellExecute = $false
    $start.CreateNoWindow = $true
    $start.Arguments = "-jar ""$jar"" --server.address=127.0.0.1 --server.port=8081 --spring.config.location=classpath:/application.properties --spring.datasource.url=jdbc:postgresql://127.0.0.1:$dbPort/sam_e2e"
    $vars = $start.EnvironmentVariables
    foreach ($name in @($vars.Keys)) {
        if ($name -match '^(SPRING_|DB_|SAM_|JWT_|ATHLETE_THRESHOLD_|JAVA_TOOL_OPTIONS|JDK_JAVA_OPTIONS|_JAVA_OPTIONS)') {
            $vars.Remove($name)
        }
    }
    $vars['DB_USERNAME'] = 'postgres'
    $vars['DB_PASSWORD'] = $dbPassword
    $vars['JWT_SECRET'] = [Convert]::ToBase64String([guid]::NewGuid().ToByteArray() + [guid]::NewGuid().ToByteArray())
    $vars['SAM_SECURITY_BOOTSTRAP_ENABLED'] = 'true'
    $vars['COACH_EMAIL'] = 'coach@sam.example.test'
    $vars['COACH_FULL_NAME'] = 'Demo Coach'
    $vars['COACH_PASSWORD'] = $env:SAM_E2E_PASSWORD
    $vars['SIMULATOR_API_KEY'] = $env:SAM_E2E_KEY
    $vars['CORS_ALLOWED_ORIGINS'] = 'http://127.0.0.1:4201'
    $backend = [Diagnostics.Process]::Start($start)

    $credentials = @{email=$vars['COACH_EMAIL']; password=$env:SAM_E2E_PASSWORD} | ConvertTo-Json
    $deadline = (Get-Date).AddSeconds(90)
    do {
        if ($backend.HasExited) { throw 'E2E backend exited during startup.' }
        try {
            $login = Invoke-RestMethod -Uri 'http://127.0.0.1:8081/api/auth/login' -Method Post -ContentType 'application/json' -Body $credentials -TimeoutSec 5
            if ($login.accessToken) { break }
        } catch { Write-Verbose 'Waiting for the isolated Coach account.' }
        if ((Get-Date) -gt $deadline) { throw 'E2E coach login failed.' }
        Start-Sleep -Milliseconds 500
    } while ($true)

    $options = @('test')
    if ($Headed) { $options += '--headed' }
    if ($Spec) { $options += $Spec }
    # Windows PowerShell can turn redirected native stderr warnings into terminating errors.
    $ErrorActionPreference = 'Continue'
    & .\node_modules\.bin\playwright.cmd @options
    $ErrorActionPreference = 'Stop'
    if ($LASTEXITCODE -ne 0) { throw 'Playwright failed.' }
} finally {
    $env:SAM_E2E_PASSWORD = $oldPassword
    $env:SAM_E2E_KEY = $oldKey
    Pop-Location
    try {
        if ($backend -and !$backend.HasExited) { $backend.Kill(); $backend.WaitForExit() }
    } finally {
        if ($container) {
            docker stop -t 5 $container | Out-Null
            if ($LASTEXITCODE) { throw "Could not stop E2E container $container" }
        }
    }
}
