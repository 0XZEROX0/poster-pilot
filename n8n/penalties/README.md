# Static OS - Automatic penalties (n8n `E3TEC22S1gpTU13W`)

Every morning at 6:15 (Cairo) the workflow judges the days since the last run (yesterday, normally; at most the
last 7 days) for everyone with shifts, using the shop's penalty rules, and appends the penalties to each person's
month. HR controls it in the app: HR > Penalty rules > Automatic penalties (permission `hr.auto`), which writes
`hr/penalties.auto = { on, from, skip }`. While it is off the workflow reads 4 documents and stops.

What counts (only for rule lines that are switched on and have a clock trigger):
- absent on a shift day with no clock-in, no accepted day off, not excused, and no day-off request still waiting
- late past the grace minutes, not excused: the late line for those minutes
- left early by more than the grace minutes, without a reason sent to HR, not excused
- did not clock out (closed by itself at midnight)

Repeats count across months inside the rules' repeat window, including earlier days of the same run.

Documents:
- reads `hr/penalties`, `hr/settings`, `hr/shifts`, `hr/autopen`, pending `leaves`, and the attendance months the
  window touches (people x months; about 35 reads a day for 5 people and 180 days)
- writes `attendance/{uid}_{YYYY-MM}.pens` with appendMissingElements, `hr/autopen { last, at, added, people }`
  (each day is judged once, so a penalty HR takes back stays taken back), one `activity` line `hr.auto_penalties`

Accepting a day off in the app removes automatic absence penalties on those days (`hr.dropAutoAbsence`).

## Code

- `src/data/autopen.ts` is the judgement (tested in `tests/autopen.test.ts`).
- `bundle.mjs` bundles it (and what it uses from hr.ts / penalties.ts) into `planner.bundle.js`;
  `tests/autopen-n8n.test.ts` fails when the bundle is out of date and runs both code nodes.
- `which.js` (node "Which days", plain code) and `plan.js` (node "Plan penalties", bundle in front).
- `node n8n/penalties/bundle.mjs && node n8n/penalties/build.cjs` prints the Workflow SDK code.
  `TEST_FROM=2026-11-24 DRY=1` builds a test version: judged as if switched on from that day, nothing saved.

Settings node: `testFrom` (a date = test run, never saves), `dryRun`.
Error workflow: System health `XxYpVBwSu4KLRwCS`.
