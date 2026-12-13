# Delete from Facebook and Instagram

A published post can be taken off the Facebook Page and Instagram from Static OS. Asked for on 2026-11-17.
Deleting a post in the app (the old Delete) still only removes it from the app and never touches Facebook or Instagram.

## Can Instagram posts be deleted?

Yes, since Meta's December 2025 update ("IG Media Deleting API", Instagram API with Facebook Login):
`DELETE /{ig-media-id}` on graph.facebook.com, with the `instagram_manage_contents` permission on the token.
The scheduler's credential "Meta Page Token" (`mkgnFIzTWTgamXBY`) is a Facebook Login Page token. If it was made
without `instagram_manage_contents`, the Instagram part answers "(#10) ... permission" and the app shows
"Not fully removed" with that note; the token then needs that permission added and the delete pressed again.

## App

- Post editor, published posts only: **Delete from Facebook and Instagram** (permission `social.delete`, "Delete from
  Facebook and Instagram"; the owner and the built-in Admin have it, the built-in Member does not, saved roles must
  tick it). The confirm says it cannot be undone and the button only works after typing `DELETE` (or `حذف`).
- Pressing it writes `takeDown: 'asked'`, `takeDownAt` (ms), `takeDownBy` (name) and a history line
  `social.delete`, then knocks on the engine with `run=takedown`. These fields are not copied to `appEdits`, so the
  App engine's post changes part is not involved.
- The post stays in the app and goes back to the approved posts once Facebook has removed it. Chip while it runs: "Being removed", then "Removed from FB + IG" or "Not removed"; the editor shows
  the engine's note. A failed try can be pressed again. "Open on Facebook" is hidden once it is removed.
- Rules: `takeDown*` need `social.delete`, only `'asked'`, only when `fbStatus == 'Published'` and the post was not
  asked already (or failed). `takeDownNote` / `takeDownTry` are engine only. 12 new emulator checks.

## n8n

- New workflow **Static OS - Delete from Facebook and Instagram** `AeH2jEtA0kOCPrhK` (build.cjs, plan.js,
  one-each.js, result.js): `When app asks` / hourly safety run / manual -> runQuery posts where takeDown in
  (asked, working) -> `Plan` (stuck `working` > 30 min is tried again) -> `Claim posts` (takeDown working, updateTime
  precondition, so two runs never take the same post) -> `Delete Facebook post` (DELETE /{fbPostId}) ->
  `On Instagram?` (IG id from IG status "Posted/Published ... (id)") -> `Delete Instagram post` -> `Result` ->
  `Save result` (takeDown done/failed, takeDownNote, IG status, queues without ig/status/story, history lines
  `fb.removed`, `ig.removed`, `takedown.error`).
- "Already gone" answers count as removed.
- **Back to approved (2026-12-13):** once Facebook no longer has the post, it goes back to the approved posts with no
  time, so it can get a new time or be deleted: `takeDown` '' (the note in `takeDownNote` stays), `fbStatus`
  "Waiting for Post date and Post time" ('' for text/photo/video posts and albums), `fbPostId`, `scheduledFor`,
  `postDate`, `postTime`, `postNow` emptied, `feedback` Done, `zone` approved, queues worked out again, the scheduler's
  notes (`ex.key`, `ex.fbPhotoId`, `ex.scheduled*`, `ex.reschedule*`, `ex.igContainer`...) removed, and the first
  comment's ids forgotten (`commentState` waiting when the post has a first comment). History line `takedown.back`.
  If Instagram could not remove its post, IG status is kept (so the Instagram part never posts it twice) and the app
  shows "Taken off Facebook, still on Instagram". If Facebook could not remove it, nothing else changes
  (`takeDown` failed, it stays published and can be asked again). An album post (Post together) comes back the same
  way; its designs stay inside it.
- The hidden photo the Facebook post was made from is left alone (it was uploaded unpublished and is not visible).
- App engine `qRX3fplFZLoSmgir`: `What to run` accepts `takedown`; `Run which` output 10 "Remove from Facebook and
  Instagram" -> `Start removing posts` (engine-ops.cjs prints the operations).
- Firestore reads: one query per hour when nothing is asked.
