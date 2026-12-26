# Website pages for new products

- **Static OS - New product pages** (`PCwQXXQJogeYuUTL`, folder Website sync): built by `node n8n/webpage/build.cjs`
  (gate.js + ../website/match.js + plan.js). Every 2 minutes, only when `prices/_meta` version moved (or every 30 min
  while pages are asked / being made / waiting to be published). Handles `items.<pid>.webPage.state == 'asked'`:
  onsite / maybe / working (+ starts the maker), working > 45 min -> failed, done + published -> live.
- **Static OS - Make product pages** (`xaWdLQQXxzGR2ZB1`, folder of Yousef's copies): input cat, pid, name, brand, type,
  specs. Code nodes kept here: products_to_make.js, test_product.js, done_for_app.js, nospecs_for_app.js. Every end
  moves the price list version so the next waiting product starts.
- App side: `webPage` in src/data/prices.ts, Website page box + chips in PricesView, perm `prices.webpage`.

## SEO for Rank Math (2026-12-15)
Node "SEO for Rank Math" (seo_for_rank_math.js) sits between Attach Images and Create Product in
"Static OS - Make product pages". It adds slug, Rank Math title, meta description and an internal/external
links paragraph; Create Product sends rank_math_focus_keyword / _title / _description / _primary_product_cat.
First page (X870 AORUS INFINITY) scored 78 without these.
Assemble Product (assemble_product.js) splits long paragraphs only at real sentence ends, so "M.2" and
"PCIe 5.0" no longer cut a sentence in half.

## Asks by itself (2026-12-15)
"What to do" also asks for a page for any product added to the price list since 2026-12-15 06:30 UTC (newAt, last
3 days) that has no webPage, no website link and is not marked "Not on the website". So a new product gets its page
even when the app that added it did not ask (an old app left open, or a role without "Make website pages").
A close website product only stops the page ("maybe") when the product lines agree: ROG Strix vs TUF, Ventus vs
Gaming Trio and the like are other products. An empty brand falls back to the first word of the name.

## Make the page from a link (2026-12-15)
When the specs were not found (or it failed / a close product stopped it), a person with "Make a page from a link"
(perm `prices.webpage.link`) pastes the product's page link in the product window. The app asks with
`webPage.link` (+ force). "What to do" passes `link` to "Make product pages", where "Has a link?" (after Detect Brand)
skips the brand workflows: "Link Page" (Serper page reader) -> "Link HTML" (plain GET of the page) -> "Link Render" (Cloudflare
Browser Rendering /content, only when the site blocks the plain GET, e.g. arktekco.com 520) -> "Link Data"
(link_data.js: page text = specs; photos = the page's gallery (data-large_image / zoom links, WordPress -300x300
copies made full size) + og:image, because Serper's markdown leaves out gallery photos) -> Brand Data.
Photo check ("AI Photo Check") runs on Claude since 2026-12-15 (the Gemini key failed); ASUS keeps up to 18 photos so
its card-with-box photo (last in the gallery) can be the main image.

Combos (case + power supply): the brand workflows decide "combo or single" from the name. Static OS sends its category
("Case") as `type`, so since 2026-12-15 only "Single" (not "case"/"cooler") forces single in the Xigmatek and GAMEMAX
Split Combo nodes (Xigmatek Blast II + Valkyrie 750W was made as the case alone). A combo's main image places the PSU's
official photo beside the case (Compose Main Photo, `comboPhotos`).

Draft / public, both ways (2026-12-15): "Read page status" (after "Read website catalog") asks static-eg.com for the
status of every page made here (webPage.state done/live): publish -> 'live'; draft / pending / private -> 'done' with
`vis` (Static OS shows "Website draft" or "Private on the website"). "Make it public on the website" in Static OS
(perm `prices.webpage.publish`) writes webPage.publish; the engine marks it live and "Publish pages" (after "Save to
the app") publishes it through the WooCommerce batch API. The engine looks again every 15 minutes while any page is
done or live (gate.js), and at once when the price list version moves.

## Combo main photo (case + power supply)

"Compose Main Photo" in "Static OS - Make product pages" (xaWdLQQXxzGR2ZB1) lives only in n8n. For a combo it now
downloads the power supply photo itself and puts it into the page as a data URL, because Cloudflare's browser cannot load
xigmatek.com photos. xigmatek.com hangs up on browser User-Agents and only answers `User-Agent: n8n` (the same rule as
"Download Main Photo"), so the download uses that header for xigmatek.com.

## Fix website page (2026-12-21)

"Static OS - Website page edit" (`x0OOEzSrhrOEfCtK`, webhook `static-os-webpage-edit`, built by `edit-hook.cjs`) lets
the app change a product page on static-eg.com without making it again. The app posts form data (`token` = Firebase
ID token, `action`, `id` = WooCommerce product id, fields). The engine checks the member's role, reads the product and
answers the page as it is now (`edit_answer.js`). Each saved change also gets a line in the activity log under the person's name (`edit_log.js`).

| action  | permission              | what it does (`edit_plan.js`)                                    |
|---------|-------------------------|------------------------------------------------------------------|
| read    | any of the three below  | nothing, only reads                                              |
| photos  | `prices.webpage.photos` | keeps `order` (comma ids, first = main photo), drops the rest   |
| upload  | `prices.webpage.photos` | uploads `file` (data URL) to the media library, adds it (`main=1` = first) |
| linkread | `prices.webpage.photos` | reads a pasted page (`link`; Link HTML, or Link Render in a browser) and answers `found` = its product photos (`link_photos.js`) |
| linkadd | `prices.webpage.photos` | adds the ticked photo links (`urls`, one per line, max 20); n8n downloads each one (browser User-Agent + Referer; some maker hosts refuse WordPress) and uploads it to the media library (`main=1` = first, `replace=1` = only these, old photos leave the page) |
| seo     | `prices.webpage.seo`    | name, slug, Rank Math focus / title / description, h4 heading   |
| rewrite | `prices.webpage.text`   | Claude writes the description again from `note` in the MSI MAG 276QE27 page layout (centered h2 name, plain overview, photo, h2 Why Choose, links, photo, h2 Specifications with h3 groups and `<li><strong>Name:</strong> value`, never h1; Plan adds two gallery photos when the text has none), brand spelled officially (Asus -> ASUS, product name follows); kept only if every photo and every spec value with a number stays; adds the category/brand links paragraph and fills empty Rank Math focus/title/meta |

Every change also needs `prices.edit`; the owner may do everything (`edit_check.js`).

Website category (2026-12-22): web_category.js goes in front of assemble_product.js in the "Assemble Product" node (and of
../offerweb/build.js in the "Build" node). The product's price list category decides where its page goes; the AI's choice
is used only when the price list does not say (other accessories, categories made in the app).

Link photos on the Static background (linkadd, `onStatic` not `0`, 2026-12-23): "Reflection ask" (`edit_reflect_ask.js`)
sends each photo (under 3.7 MB) to Claude ("Reflection check"), which answers where a shiny-floor reflection starts;
"Photos and reflections" joins each photo with its answer. "Static photo pages" (`edit_static_pages.js`) builds one page
per 3 photos: background, white cut, everything below Claude's floor line cleared (only after a check in 40 strips: under the line there must be faint, half see-through or much lighter pixels, not solid product; more than a quarter failing = wrong line, nothing cut, 2026-12-26 H610M-K D4 ARGB box), combo power supply beside the case.
"Render Static Photo" sends each page to Cloudflare Browser Rendering `/content` (one page every 12 s, the free plan
refuses more), and the page comes back with each finished JPEG in `<pre id="r<n>">`. "Static photos to redo"
(`edit_static_again.js`) keeps the photos that came back; the rest go again after 30 s ("Redo left?", up to 4 passes).
"Static photos ready" (`edit_static_ready.js`) uses them, or the photo as it came. 7 photos take about 2.5 minutes.
