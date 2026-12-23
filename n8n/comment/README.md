# Website link in the first comment

Asked for on 2026-12-02: when a design is posted (Post now) or scheduled, a link to the product on static-eg.com can be
posted as the first comment on the Facebook post. Instagram can get it too, but Instagram shows links in comments as
plain text (they cannot be clicked).

## App

- Post editor, box **First comment** (permission `schedule.comment` "Website link in the first comment", with Schedule;
  the owner, the built-in Admin and Member have it, saved roles must tick it). Shown for posters and for text, photo and
  video posts that go to Facebook, from the Planner stage on, also on posts already published.
- Tick "Post a website link as the first comment", paste the link (or pick it from **Product link**: the confirmed
  website links of the post's products in the price list, and the offer's own page from "Also add to the website";
  a single one fills the box by itself). Optional: "Also comment on Instagram".
- Save writes `firstComment`, `commentIg`, `commentState: 'asked'`, `commentDue: 0` (history `comment.set`). Emptying
  the link writes `commentState: 'remove'` (the comment is deleted) or `''` if it never went out (`comment.remove`).
- A new date/time or Post now on a post whose comment waits writes `commentDue: 0` too (firestoreBackend).
- The box shows where it stands: being prepared / goes out after the post is published / posted / not posted (+ note,
  Try again) / being removed.
- Rules: `firstComment` (string, max 500) / `commentIg` (bool) / `commentState` in asked, remove, '' need
  `schedule.comment`; `commentDue` only 0, with schedule or schedule.comment. `commentId`, `commentIgId`,
  `commentSent`, `commentIgSent`, `commentNote` are engine only.

## Text before and after the link, templates (2026-12-02, second step)

- The box also has **Text before the link** and **Text after the link** (`commentBefore`, `commentAfter`, max 1000 each,
  same permission). The comment is: before, link, after, one per line (shown as a preview). Changing either text after
  the comment went out edits the comment.
- **Template** drop-down: saved texts in `catalog/commentTemplates` `{ items: [{ name, before, after }] }` (max 50).
  Picking one fills both texts, which can still be changed for that post.
- **Save as a template** / **Delete this template**: permission `comment.templates` "Manage first comment templates"
  (owner, Admin, built-in Member). Activity line `settings` / `comment.templates`.

## n8n

**Static OS - First comment** `vZlttazRM6tjS7n5` (folder Static OS / Posters & Facebook, build.cjs, plan.js, calls.js,
save.js). Every 5 minutes (+ manual): runQuery posts where `commentDue <= now` (limit 10; one read when there are none)
-> `Plan` -> `Is the post out?` (GET /{fbPostId}?fields=is_published) -> `Calls` -> `Ask Facebook and Instagram` ->
`Save` -> `Save on the posts` (batchWrite: comment fields, commentDue, history `comment.posted` / `comment.error`).

- Post not out yet: `waiting`, looked at again 2 minutes after its minute (every 5 minutes for 2 hours after, then hourly;
  given up after 3 days). No reads while it waits.
- Public link (2026-12-23): a static-eg.com link is opened as a visitor first. An admin-only address (`?post_type=product&p=`)
  is replaced with the page's real one. A page visitors cannot open yet holds the comment (looked at every 2 minutes, for up to
  3 hours, then `failed` with a note), and an offer page that should be live is published ("Page still hidden?" -> "Make it public").
- Out: POST /{fbPostId}/comments {message: link} -> `commentId`. A changed link edits the comment (POST /{commentId}).
  Instagram: POST /{igMediaId}/comments once IG status has the media id (old one deleted first; Instagram comments
  cannot be edited). `remove`: DELETE both.
- A refusal for want of permission is tried again every hour for 3 days (a new token is picked up by itself).
- Meta token: needs `pages_manage_engagement` (Facebook) and `instagram_manage_comments` (Instagram), and must be the
  **Page** token (a User token answers "(#210) A page access token is required").
