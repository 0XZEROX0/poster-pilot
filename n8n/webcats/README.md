# Website categories

Asked on 2026-12-23: choose one or more website categories for an offer added to the website.

- n8n **Static OS - Website categories** `OD9EuhHblWbfIvcv` (folder Posters & Facebook), every hour at minute 23 and by hand:
  `Read website categories` (GET /wc/v3/products/categories, all pages) -> `List` (list.js) -> `Save the list` (PATCH the
  Firestore document `web/categories` `{ at, items: [{ id, name, parent }] }`, one write an hour).
- App: `src/data/webCats.ts` reads that one document when a drop-down opens; `src/components/WebCatsPick.tsx` is the drop-down
  (several can be ticked, the first ticked is the main one, "Automatic" = Static OS chooses). Permission `web.cats`.
- Offers: `posts.webCats` (list of ids, max 10), used by ../offerweb/build.js. Ids the website no longer has are left out.
- Planner only (from the user, 2026-12-23): pages made from Prices keep their one automatic category.
