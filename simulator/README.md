# Standalone IoT simulator (SAM-12)

Use JDK 21 and the included Maven wrapper. The first build may need internet access for Maven and test dependencies. From the repository root in PowerShell, run

```powershell
cd simulator
.\mvnw.cmd clean verify
java -jar target/simulator.jar
```

On Linux or macOS use `sh mvnw clean verify` for the build. No backend, database or browser is needed.

## Two-athlete demo

Enter both lines in the running simulator.

```text
start 101 1 RUNNING NORMAL
start 102 2 RUNNING HIGH_HEART_RATE
```

The arguments are session ID, athlete ID, intensity and scenario. Use positive IDs. Each athlete can have one unfinished session. Both sessions start at the selected intensity targets. Watch for about 35 seconds. S101 stays near 155 BPM while S102 begins moving toward 185 BPM after 20 active seconds. The simulator never evaluates thresholds or creates alerts.

Try these commands one at a time. Wait several seconds after pausing, resuming and changing intensity to see the effect.

```text
pause 101
list
resume 101
intensity 101 WALKING
stop 101
list
stop 102
exit
```

- `list` shows session and athlete IDs, state, intensity, scenario and distance at the last update.
- `RESTING`, `WALKING`, `JOGGING` and `RUNNING` are active intensities. RESTING gradually brings speed to zero.
- Pause freezes distance, sensor values and the scenario timer. An intensity change while paused takes effect on resume.
- Stop is final from ACTIVE or PAUSED. Start a new session with a new ID. Exit discards all in-memory state.

## Configuration and calculations

Edit [simulator.properties](src/main/resources/simulator.properties) and rebuild. The shared scheduler ticks every 2000 ms by default. The first tick after start or resume may come sooner. UTC timestamps determine actual elapsed time.

Each session has its own random generator seeded by `session.<id>.seed` or the session ID. With the same seed, commands and elapsed times, numeric readings repeat. Live timing, timestamps and sample UUIDs can vary. Override the high scenario per session with `session.<id>.high-heart-rate.delay-seconds` and `session.<id>.high-heart-rate.target-bpm`. Once active, the high target replaces the intensity's heart-rate target until stop.

- At each sample the target varies by up to 2 BPM and 0.3 km/h (zero speed target for RESTING). Values move toward it by at most 2.5 BPM and 0.75 km/h per active second.
- Before changing speed, add `speedKmh * elapsedSeconds / 3600` to distance in km. Pause, stop and intensity changes also account for partial active intervals. Resume resets the time reference.
- Each `SensorReading` contains a UUID, session ID, UTC instant, rounded BPM, `speedMps = speedKmh / 3.6` and `distanceM = distanceKm * 1000`. The console displays km/h and km.

The manager serializes commands and console publication under one lock. Keep the output consumer quick. Future HTTP delivery should queue readings outside the simulation work to avoid blocking other sessions.
