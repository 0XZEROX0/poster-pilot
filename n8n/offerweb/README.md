# Also add to the website (offers on static-eg.com)

Asked on 2026-11-23: when posting a design, an optional switch that also puts the offer on static-eg.com, the same way
the Static Friday bundle offers were added by hand (product 13040, Ultra 5 225F + Prime H810M-A).

## App

- Post editor, any offer past the offer stage (not text/photo/video posts): box **Website** with the checkbox
  **Also add to the website** (permission `schedule`). It is part of the editor's changes and goes out with Save or
  Approve. Off again = the website product is set back to draft (hidden), never deleted.
- `posts.webAdd`: the app writes `asked` (on, try again, or a change the product follows) or `remove` / `''` (off).
  The engine writes `working`, `waiting` (no approved poster or no date and time yet), `scheduled`, `live`, `failed`,
  `removed`, `soldout`, plus `webNote` (what happened, Cairo time), `webProductId`, `webLink`, `webAt` (Cairo go-live time) and
  its own `webLive`, `webPoster`, `webTry`, `webJob`.
- With it on, a change to Post date/time, Post now, prices, products, name or Feedback asks again (`webAskFor` in
  logic.ts, used by both backends), so the website product follows the post. This ask is allowed to anyone who may
  make that change (rules), the on/off switch only with `schedule`.
- Finishing an offer on the Offers page (2026-12-26) writes `remove` too, with `offerWeb: 'yes'`; Put back writes `asked` again only
  then. Since 2026-12-31
  a page that is public is not hidden: it stays and gets `stock_status: outofstock` (`soldout`); only a page that never went
  live is hidden. Put back sends the product again, in stock. Only the offer's own page changes: this workflow never touches the shop's normal product pages.
- The app knocks with `run=offerweb`. History lines: `website.add`, `website.remove` (app), `website.scheduled`,
  `website.live`, `website.hidden`, `website.soldout`, `website.error` (engine).
- RULES CHANGE: `webAdd` (publish firestore.rules).

## n8n: "Static OS - Offer to website" `VxHTLa1Rv6xqbgH8` (folder Posters & Facebook)

`When app asks` / hourly safety run (minute 7) / manual -> runQuery posts where webAdd in (asked, working, remove,
scheduled) -> `Plan` -> `Claim posts` (webAdd working, updateTime precondition) -> `Read brands` ->
`Read website categories` -> `Read accessory lists` -> `Build` ->
`Website call?` -> `Send to website` (POST /wc/v3/products or /products/{id}) -> `Keep answer` -> `Result` -> `Save result`.

- Product: simple, name = the product (versions-of-one posts: their title; a PC build or bundle: `posts.webName`, typed in the
  editor with permission `schedule.webname`, else its own price list name, else "Static PC Build | <CPU> + <motherboard> + <graphics card>"
  (those it has) or, for a bundle, "Static Bundle | <main product>" (laptop, else CPU, VGA, MB, monitor, else the first; 2026-12-30)), regular price = Price before,
  sale price = Price after (no sale when Price before is not higher), in stock, reviews off, the categories chosen in the app (`posts.webCats`, see ../webcats) or one of its own (below), brands from the post's companies and brand names found in the products, description = the name as a centred
  `<h4>`, and for a PC build or bundle every product under it, one per line (all of post.build.parts, "2x " in front when more than one), Rank Math focus keyword = name, primary category = the first of them, the poster as the only photo.
- Category (2026-12-22; it was always STATIC FRIDAY 797, which was since deleted on the website): a PC build (post.build,
  offerType build, or a price list build) -> Builds 665; more than one product, or a price list bundle -> Bundles 673;
  one product or versions of one -> its own category (table in ../webpage/web_category.js, put in front of build.js).
  Accessories are all "Acc" on an offer, so `Read accessory lists` finds the kind. A category made in the app is matched
  by name; an unknown one is left to the website.
- When: a post already published goes live at once. Otherwise the product is sent with `date_created_gmt` = the
  post's date and time; WordPress keeps it as status `future` (tested 2026-11-23, product 13042, trashed) and
  publishes it by itself at that minute. The hourly run re-publishes a `scheduled` one 1 minute after its time as a
  safety net and marks it `live`. Approved without date/time, or not approved yet: `waiting` (a product that is not
  live yet is put back to draft meanwhile).
- Photo: WooCommerce only takes a photo link ending in .jpg, so the same workflow serves the poster at
  `/webhook/d4c1dd09-58b2-4dce-8b84-26010d881e3b/offer-poster/<post id>-<last 8 of Drive id>-<name>.jpg`
  (`Poster link` -> `Read the post` -> `Is it that poster?` -> Drive download -> respond). It answers only while that
  post is `working` and only with that post's own poster; otherwise 404. A new photo is sent only for a new product or
  a new poster.
- `webLink` is always the page's public address (`/product/<slug>/`), also before it is live. A post nobody gave a first comment gets
  this page as its comment (2026-12-23).
- Firestore reads: one query per hour when nothing is waiting, plus one read per poster fetch.
- App engine `qRX3fplFZLoSmgir`: `What to run` accepts `offerweb`; `Run which` output 11 "Offers to website" ->
  `Start offers to website` (engine-ops.cjs prints the operations).

Tested 2026-11-23 on the real post v97VP7G8QafS8InDYvQZ (225F + H810M-A, already on the website by hand as 13040):
linked it (webProductId 13040) and ran the workflow; it updated 13040 with the same name, prices, category, brands and
a fresh copy of the poster fetched through the webhook, and the post now shows "On the website".
