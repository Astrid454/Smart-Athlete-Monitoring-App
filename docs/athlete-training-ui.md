# Training interface

Athletes control their own sessions from **My Training** (`/athlete/training`). Their dashboard shows the same session and active duration. Coaches open **Monitoring** from an assigned Athlete's profile to use the same controls. Spring Boot enforces ownership and lifecycle rules. An assigned Coach can still read, pause or stop a deactivated Athlete's unfinished session.

Choose an intensity and select **Start** to create an active session. **Pause** freezes the active duration. **Resume** continues the same session. **Stop** completes an active or paused session. The next **Start** creates a new session. Intensity can be changed while active or paused, subject to the backend's account rules. RESTING is an intensity and counts as active time while the session is ACTIVE. PostgreSQL persists session state and intensity. The [SAM-06 contract](training-session-core.md) defines the REST operations and duration calculation.

## Refresh, reopening and synchronization

The training screens read the current ACTIVE or PAUSED session from Spring Boot on entry and when the tab becomes visible again. Reloading the page recovers the session after authentication has been restored. Closing the browser leaves an active session running in PostgreSQL. Reopen the application and sign in again if required to continue controlling it.

Successful commands immediately apply the returned server snapshot. If the server reports a conflict or the browser cannot determine whether a command succeeded, the screen reloads session state without resending the command. If that read fails, the user must retry loading before issuing another command. The interface interpolates the displayed active duration from the latest backend snapshot while the session is ACTIVE. PAUSED and COMPLETED show the fixed duration returned by the backend. A completed session can appear in the summary immediately after Stop or when the screen detects that its previously displayed session has completed. A fresh page load fetches the unfinished session only.

Coach and Athlete tabs can temporarily show different snapshots. There is no continuous polling or WebSocket update. Return to the tab or reopen the training screen to load changes made by the other user. The backend can reject a command based on stale state and the screen will then reconcile.

## Demo measurements

Heart rate, speed and distance are generated locally for the displayed session. Graphs, metric cards and the summary identify the simulated readings. The demo samples are kept in browser memory and are never sent to Spring Boot. Reloading clears those samples while preserving the server session, intensity and authoritative active duration. The Coach dashboard's sample monitoring counters and sample alerts remain demo content.

See the [frontend guide](../frontend/README.md) for local setup and test commands.
