# Athlete training interface

Sign in with the Athlete demo option. **My dashboard** (`/athlete`) shows the signed-in profile and current performance. **My Training** (`/athlete/training`) controls the session and shows the latest measurements and completed summary.

Choose one of the four intensities and select **Start**. The session samples roughly every two seconds while active. Pause freezes active duration and the latest measurements. Resume continues the same session, including its accumulated distance. Stop completes an active or paused session. The next Start creates a new session. RESTING is an intensity and can be used in an active session.

Both routes read the same in-memory training session during the demo sign-in. Signing out or refreshing clears the demo session. The profile threshold is sample data. The Coach workspace has its own demo fixture.

`TRAINING_DATA` supplies the profile, commands and reactive session snapshot. `MockTrainingData` owns the lifecycle and uses the separate `mock-measurements.ts` generator. The snapshot uses UTC measurement timestamps, bpm, metres and m/s. Components convert distance and speed for display. Charts show the latest 60 samples, while the completed summary uses the full session. A future provider can hydrate the snapshot with the REST contract in [SAM-06](training-session-core.md) and update it from WebSocket events.

From `frontend/`, run `npm test -- --watch=false` and `npm run build -- --configuration production`. For browser verification, run `npm start` and check sign-in, session commands, navigation between both pages and keyboard controls at desktop and mobile widths.
