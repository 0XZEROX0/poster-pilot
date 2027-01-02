# Poster builder (n8n "Static OS - Build Posters", fxLNBzuRpZjweUgr)

`multi-item-layout.js` is the code of the "Multi Item Layout" Code node: it places 2-4 products on one poster.
Posts with versions of one product (`post.variants`, up to 4 items) show the shared name once, a smaller line with
the versions, and for 4 items a grid / staggered stack. The Posts store gives each row read-only columns
`Title`, `Options` and `Variants` (see `n8n/direct/lib.js`, `variantsOf`).

## Names typed in the app (user, 2026-12-24)

In the post editor each product has a **Name on the poster** box (perm `posters.names`) that starts with the automatic name.
A changed name is saved in `posts/{id}.posterNames = [{ for: <the item's name>, name }]` and the poster is made again. The
Posts store gives it as the read-only column `Poster names` (`n8n/direct/store-out.js`). `Apply Fixed Layout` puts
it on the poster (one product or several, on every background); a typed name is never cut. The app works out the
automatic name with a copy of `shorten` (`src/data/posterNames.ts`); `tests/poster-names.test.ts` checks they match.

## Monitor names (user, 2026-12-26)

A monitor is written as its model with the specs in a smaller line under it, always in the same order: screen size, resolution,
panel, Hz, ms (`Lenovo Legion 25-1P` / `25" FHD IPS 320Hz 0.5ms`). `Apply Fixed Layout` does it (`monSplit`, `monLine`) for every
item with a Monitor category (not arms and stands), alone or with other products, on every background. A typed name is split
the same way. The spec icons on the podium stay. The page also gets the two functions, so `hand-text.js` shows typed names
the same in Edit by hand. The app's copy is `monitorName` in `src/data/posterNames.ts`.

## Long graphics card names (user, 2026-12-22)

Names are kept to 7 words. A graphics card name that is longer keeps its memory size: GDDR6 / GDDR7 is dropped first, then
"Graphics Card" and "Edition", then words from the end, never the chip (RTX 5060 Ti, RX 9060 XT). Tests: `tests/card-names.test.ts`.

## Designs for waiting offers (2026-11-28)

`Build Prompt Per Item` makes a poster for an offer that is still waiting for approval, not only for an approved one;
only a sent-back offer (`Offer approval` = Rejected) is skipped. `queuesOf` in `n8n/direct/lib.js` (engine
"Plan app changes" and Posts store "Apply") puts waiting offers in the `poster` queue the same way, so a new offer gets
its design at once and the person approving it sees the design on the offer card. After approval it goes to Review.

## PC build posters (2026-12-01)

A PC build sent from Prices ("Send PC builds to Designer", perm `prices.builds.send`) is a post whose only item is the
build, with `build: { parts: [{ slot, name, qty }], hero: '' | 'case' | 'mb' | 'gpu' }`. The Posts store adds two
read-only columns from it (`Build parts` as JSON, `Build hero`; see `n8n/direct/store-out.js`).

- `build-prompt-per-item.js` ("Build Prompt Per Item"): one photo job per part kind that goes on the poster (case,
  motherboard, graphics card, CPU, cooler, RAM, SSD, PSU; the first part of each kind). Monitors, keyboards and the like
  are only in the spec list. A part without a photo marks the post `MISSING - NO PHOTO FOR <part>`.
- `multi-item-layout.js`: the hero part (case, else motherboard, else graphics card, or the one picked) stands in the
  middle; every other part has a set place and depth around it (table `BT` in the page script), learned from shop build
  posters: the motherboard and graphics card behind it and higher, the cooler at the side, the PSU / RAM / SSD / CPU box
  in front and low. Other parts are kept between 30% and 92% of the hero's size; a graphics card hero is shown 1.45x.
  The group may be up to 920 px wide. The name block becomes the build name plus the spec list (two short parts per
  line, words with a digit in the accent colour), which "Place Text Smartly" moves to a free spot. The price keeps its badge.

### Layout v5 (user, 2026-12-01)

- Every part stands on the podium (bottom line); nothing floats. Parts are packed close on both sides of the hero,
  each tucking a little behind / in front of its neighbour (side lists `BT`: part, overlap, depth, turn).
- The graphics card always stands in front where it is clearly seen. Next to a case or motherboard hero a long flat
  card is turned upright ('v'), which fills the empty space beside the hero.
- `window.__BUILD_FIX` (AI check, second render only) may also turn a part (`r`) besides moving / scaling it.
- RAM: `ram-keep-whole-photo.js` ("RAM: Keep Whole Photo", after "Clean Cut Out") passes the whole RAM photo on uncut,
  because the AI cut-out bit into silver / white heat spreaders. The page cuts it by its background colour and keeps
  every pixel that lies inside the stick across its row and down its column.
- The AI check prompt (`ai-check-prepare.js`) also asks for a clearly seen graphics card, nothing floating, no big gaps,
  and broken cut-outs.

## Redo with instructions (2026-12-04)

On a sent-back design, someone with **Redo with instructions** (`designs.redonote`) types what is wrong. The app writes
`posts/{id}.redoAsk = { note, at, by, byName }`, sets `offer: ''` and `feedback: 'Redo'`. The Posts store adds the
read-only columns `Redo ask` and `Poster tweaks` (`n8n/direct/store-out.js`).

At the start of each run (after `List Background Files`):

1. `Redo note: Prepare` (`redo-note-prepare.js`) picks rows with a note that was not read yet (`tweaks.askAt != redoAsk.at`).
2. `Redo note: Get poster` downloads the current poster; `Redo note: Build request` (`redo-note-request.js`) asks Claude
   (`claude-opus-5-5`, Anthropic API credential, structured JSON) to turn the note and the poster into settings per product
   or build part: size, move, front/back, turn, photo cut (whole / normal) and next photo.
3. `Redo note: Read answer` (`redo-note-answer.js`) checks and merges them into `posts/{id}.tweaks` (saved by
   `Redo note: Save on post`, with a `design.tweaked` history line). The tweaks stay for every later rebuild.
4. `Build Prompt Per Item` puts `tweaks`, `tweak_keys`, `cut_mode`, `cut_at` on each job. `Match Items Folder Photo` skips a
   cached cut-out older than `cut_at`; `RAM: Keep Whole Photo` keeps the whole photo when `cut_mode` is `whole`.
5. `Redo note: Apply to layout` (`redo-note-layout.js`, after `Multi Item Layout`) applies size / move / layer to the page;
   for PC builds it merges with the AI check's fixes. Missing anchors are listed in `redo_layout_note`.
6. `AI Check: Prepare` tells the checker about the note so it does not undo it.
7. Photo cut `main` (2026-12-05): "remove the power supply from the case photo". The whole photo is used (`RAM: Keep Whole
   Photo`) and the page's cut keeps only the biggest object of that product's photo (`onlyBig` in `Redo note: Apply to layout`).
   Works when the other thing stands apart from the product in the photo on a plain background.

## Edit designs by hand (2026-12-20)

With **Edit designs by hand** (`designs.hand`) a design has an Edit by hand button. The app loads the saved poster page
(webhook `static-os-design-page`, workflow "Static OS - Design page", `design-page-hook.cjs` + `design-page-check.js`)
into a sandboxed frame and lets the person drag, resize and turn each product; Save writes
`posts/{id}.hand = { parts: { '1'..'8': { x, y, s, r } }, n, fix, at, by, byName }` with `feedback: 'Redo'`. The Posts store
gives it as the read-only column `Hand edit` (`n8n/direct/store-out.js`).

1. `Hand edit: Apply` (`hand-edit-apply.js`, after `Redo note: Apply to layout`) puts `<style id="hand-edit">` with the
   same CSS as `handCss` in `src/data/hand.ts` (individual `translate` / `scale` / `rotate` properties, so the layout's own
   transforms stay) and the PC build AI fixes the editor showed (`hand.fix` -> `window.__BUILD_FIX`). It sets `hand_on`,
   and `Is PC Build?` skips the AI check for such a poster. An edit made for another number of products is left out.
   Gifts (2026-12-25, perm `designs.gift`): `hand.gifts = { '1'..'8': 'ribbon' | 'box' }` ties a red ribbon around a product or
   puts it in an open gift box. `gift-draw.js` draws them in the page (the ribbon is cut to the product's own shape; a product
   in a box is raised, and made smaller when it would not fit). The app loads that file as it is; `Hand edit: Apply` holds
   a word for word copy (`GIFT_CODE`), so change both together.
   Depth, texts and names (2026-12-25, perms `designs.editor` and `posters.names`): `hand.order` lists the products from the back to
   the front, `hand.texts = { name, price: { x, y, s } }` moves and sizes the name block and the price, `hand.lines = [{ for, name }]`
   are typed lines of a PC build's spec list, or of the shared name of versions and the smaller line under it (other posters save `post.posterNames`).
   `hand-text.js` shows the lines and fits the name again; the moves (CSS under `body.hand-text`) start 1 s after the page is
   ready, after the text placing steps, and the build layout measures the spec list without them. `Hand edit: Apply` holds a
   word for word copy (`TEXT_CODE`), so change both together.
2. `Hand edit: Page copy` (`hand-edit-page.js`, after `Upload To AI Designs Folder`) keeps the rendered page as
   `AI Designs / Editable pages / page-<post id>.html` (folder `1YJ43m1m2vHUbtVxtXFWvsmQoZrnMScT5`), updated in place on
   every new poster; `Hand edit: Back to upload` then hands the upload's answer to the share / style-folder steps.
   Posters made before this have no page: one Redo makes it.
   `Hand edit: Update page` / `New page` wait up to 5 min and try 3 times (2026-12-21: a PC build page timed out at 90 s
   and the editor showed the design from before the Redo). If the update still fails, `Hand edit: Drop old page` puts the
   old page in the bin, so the editor asks for a Redo instead of showing an old design.
3. Another photo of a product (2027-01-02, perm `designs.photos`): the editor lists the product's website photos and shows the
   chosen one cut out on the poster at once. The cut-out comes from the webhook `static-os-cut-photo` (workflow "Static OS - Cut
   photo", `d2lVene3eZ6rsxqA`, code `cut-photo-hook.cjs`), for members and photos of static-eg.com only, in 0.5 to 4 seconds. Its
   nodes `Check Transparency`, `Clean Cut Out` and `RAM: Keep Whole Photo` are word for word copies of this workflow's
   (`check-transparency.js`, `clean-cut-out.js`, `ram-keep-whole-photo.js`): change them in both, or the editor shows another
   cut-out than the poster gets. In the page the editor only changes the photo and runs the page's own cut and layout scripts
   again (the ones with `function sync()`). Save keeps the link where the post editor does (`items[i].manualPhoto`, or
   `partPhotos[slot]` of a PC build), so the poster workflow needed no change.
