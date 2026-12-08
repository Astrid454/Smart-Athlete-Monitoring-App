# Athlete training interface

Sign in with an Athlete account. **My dashboard** (`/athlete`) reads the signed-in profile and heart-rate threshold from Spring Boot. Its training performance and **My Training** (`/athlete/training`) use an in-memory simulation.

Choose one of the four intensities and select **Start**. The session samples roughly every two seconds while active. Pause freezes active duration and the latest measurements. Resume continues the same session, including its accumulated distance. Stop completes an active or paused session. The next Start creates a new session. RESTING is an intensity and can be used in an active session.

Both routes read the same in-memory training session during sign-in. Signing out or refreshing clears the simulated training session. The Coach monitoring preview uses a standalone sample athlete, independent of PostgreSQL accounts.

`TRAINING_DATA` supplies commands and the reactive session snapshot. `MockTrainingData` owns the lifecycle and uses the separate `mock-measurements.ts` generator. The snapshot uses UTC measurement timestamps, bpm, metres, and m/s. Components convert distance and speed for display. Charts show the latest 60 samples, while the completed summary uses the full session. A future provider can hydrate the snapshot with the REST contract in [SAM-06](training-session-core.md) and update it from WebSocket events.

See the [frontend guide](../frontend/README.md) for local setup and test commands.
