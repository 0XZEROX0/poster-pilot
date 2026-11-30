# Attendance device (face/fingerprint machine) → HR

n8n workflow `O9rcS07rALS9zGZW` "Static OS - Attendance device" (error workflow: Static OS - Health).
Build it with `node n8n/attendance/build.cjs` (the server has no Node; run it inside the n8n container:
`tar c n8n/attendance | docker exec -i n8n sh -c 'cd /tmp && tar x && node n8n/attendance/build.cjs'`).

**Every 2 minutes**
1. `Read the device`: `GET http://127.0.0.1:8370/sync?since=…` on the bridge (`server/zk-bridge/`), the device's users and
   punches of the last 40 days (not before `backfillFrom`). Read-only: nothing is ever cleared or changed on the machine.
2. `What changed` (`plan.js`): groups punches by device user and work day (a day starts at 05:00 Cairo, for night
   shifts) and compares them with what was saved last time (workflow static data). Nothing new: the run stops here with
   **no Firestore reads**. Otherwise, and at least every 15 minutes, it goes on.
3. `Read matches and shifts`: `hr/device` and `hr/shifts` (2 reads). `Read members (once a day)`: the app's members for
   name matching (only once a day; otherwise 1 read of hr/device).
4. `Match and pick documents` (`match.js`): `hr/device.map` says which employee each device user is (set in the app,
   HR > Attendance device). A device user with no match is matched by name (marked `auto` until someone checks it):
   only a sure match, the busiest device user first; two device users with one employee's exact full name both go to them.
5. `Read attendance months`: the `attendance/{uid}_{YYYY-MM}` documents the new punches touch.
6. `Plan the writes` (`writes.js`): first punch of the day = clock-in, last (10+ minutes later) = clock-out, with
   `inP/outP.dev = 'face-device'`. A phone clock-in that is earlier (or a clock-out that is later) wins. A day HR fixed
   by hand (`fixBy`) is never touched. Also writes `hr/device` { users, sync, new auto matches } (only those keys).
7. `Save` (batchWrite) and `Remember` (static data, only after the writes worked).

The bridge or the device not answering: `hr/device.sync.ok = false` with the error, at most once an hour.
Settings: `bridge`, `backfillFrom` (2026-11-01), `dayStartsAt` (5), `devName`, `dryRun` (plans but does not save).
