const base = $('Build Prompt Per Item').item.json;
const ITEMS = '1zZcJpOobEoCqWYjKRKxakaocUA17hv7C';
const CACHE = '1x7y17rFO0LLWb50sCLB4kyb6flNLWmia';
const files = Array.isArray($json.files) ? $json.files : [];
const clean = s => String(s || '').toLowerCase().replace(/\.[a-z0-9]{2,4}$/, '').replace(/[^a-z0-9]+/g, ' ').trim();
const t = s => Date.parse(s || '') || 0;
const first = String(base.item_name || '').split(' + ')[0];
const want = clean(first);
// Model number of the item (a word with letters and digits, like VG27AQE5A or X870E). Used when the exact name does not match,
// for example when the item name was edited after the photo was saved (a spec added or removed).
const isUnit = w => /^\d+(ms|hz|mhz|gb|tb|w|k|mm|cm|in)$/.test(w);
const models = want.split(' ').filter(w => w.length >= 5 && /\d/.test(w) && /[a-z]/.test(w) && !isUnit(w)).sort((a, b) => b.length - a.length);
const model = models[0] || '';
let matches = want ? files.filter(f => clean(f.name) === want) : [];
// Fallback for a name edited after the photo was saved (a spec added or removed): the model number must match AND every other word of the
// name must match too, apart from plain spec words and numbers. A shared chipset code is not enough (B860M-K is not B860M D3HP,
// B850M-F is not B850M-K).
const SPEC = ['qhd', 'fhd', 'uhd', 'wqhd', 'ips', 'va', 'tn', 'oled', 'led', 'lcd', 'qd'];
const core = s => new Set(clean(s).replace(/\bwi fi\b/g, 'wifi').split(' ').filter(w => w && !isUnit(w) && !/^\d+$/.test(w) && !SPEC.includes(w)));
const sameCore = (a, b) => a.size === b.size && [...a].every(w => b.has(w));
if (!matches.length && model) { const wantCore = core(first); matches = files.filter(f => clean(f.name).split(' ').includes(model) && sameCore(core(f.name), wantCore)); }
const inFolder = (f, id) => (f.parents || []).includes(id);
// Newest file of each kind.
const newest = list => list.sort((a, b) => t(b.createdTime) - t(a.createdTime))[0] || null;
const manual = newest(matches.filter(f => inFolder(f, ITEMS)));
const cached = newest(matches.filter(f => inFolder(f, CACHE)));

// A web link in the Product image cell only counts as a link you pasted yourself when it is different from the link the
// workflow itself used last time (sheet column 'Cached from'). Otherwise every redo would download and cut the same photo again.
// Both cells hold one line per item; this job uses the line of its own item.
const override = String(base.product_image_override || '').trim();
const cachedFrom = String(base.cached_from_line || '').trim();
const manualLink = override !== '' && override !== cachedFrom;
// A link typed in the Manual image link column always wins over the items folder, the cache and the store.
const forced = !!base.manual_link_input && override !== '';

// Order: a cached cut-out is reused when it is newer than your items-folder photo (so replacing the photo in items
// makes a fresh cut-out). An items-folder photo with no newer cut-out is cut out again. A photo link pasted in the
// sheet (a new, different link) skips the cache for photos that came from the web.
// 'Redo next image' skips both and goes to the store for the next product image.
// An item with a colour in its name ("... White") whose last photo came from the Static store (and the file name does not say that
// colour): the cut-out saved under its name and the store link used last time may be of another colour (the website gallery often shows the first colour only), so neither is reused. The store is searched again and
// the photo of that colour's own option is used ('Reuse Cache For Same Link' still saves the cut-out when that photo is the same).
// A photo you chose yourself (Manual photo, or a link you pasted) is always kept.
const COLOURS = ['black', 'white', 'pink', 'silver', 'blue', 'red', 'gray', 'grey', 'green', 'purple', 'gold', 'snow', 'ice', 'mauve'];
const itemColours = COLOURS.filter(c => want.split(' ').includes(c));
const fromStore = /^https?:\/\/(www\.)?static-eg\.com\//i.test(cachedFrom);
const fromWords = clean(cachedFrom.split('/').pop()).split(' ');
const otherColour = itemColours.length > 0 && !forced && !manualLink && fromStore && !itemColours.some(c => fromWords.includes(c));
let hit = null;
let fromCache = false;
if (base.next_image) {
  hit = null;
} else if (forced) {
  // A Google Drive link is a photo you already cut out and uploaded yourself: it is downloaded with the Drive account and used
  // as it is (flagged like a cached cut-out, so the cut-out step is skipped). Other links are downloaded and cut out.
  const dm = override.match(/drive\.google\.com\/.*?\/d\/([A-Za-z0-9_-]+)/) || override.match(/[?&]id=([A-Za-z0-9_-]+)/);
  if (dm && /drive\.google\.com|docs\.google\.com/.test(override)) { hit = { id: dm[1], name: 'manual drive link' }; fromCache = true; }
} else if (manual) {
  if (cached && t(cached.createdTime) >= t(manual.modifiedTime)) { hit = cached; fromCache = true; }
  else { hit = manual; }
} else if (cached && !manualLink && !otherColour) {
  hit = cached; fromCache = true;
}

// Redo with instructions (2026-12-04): when the person's note changed how this product is cut out of its photo (cut_at, see
// 'Redo note: Read answer'), a saved cut-out made before that is not reused: the photo is fetched and cut again.
// A photo you chose yourself (a Drive link in Manual photo) is never dropped.
const cutAt = Date.parse(base.cut_at || '') || 0;
if (cutAt && fromCache && hit && hit !== manual && hit.name !== 'manual drive link' && t(hit.createdTime) < cutAt) {
  hit = manual || null;
  fromCache = false;
}
// Search word for the Static store: the most distinctive word of the item (a model number if there is one).
const BRANDS = ['asus', 'msi', 'gigabyte', 'amd', 'intel', 'lenovo', 'the', 'aorus', 'rog', 'tuf'];
const words = want.split(' ').filter(w => w && !BRANDS.includes(w));
const withDigit = words.filter(w => /\d/.test(w)).sort((a, b) => b.length - a.length);
// A model number or a long word with digits (gt302, 1200w) is the best search word. A short one ('3' from '3 Fan') would match random
// products in the store, so without a better word the first three words of the name are searched instead (the store needs all of them).
const best = withDigit[0] || '';
const storeQuery = best.length >= 4 ? best : (words.slice(0, 3).join(' ') || want);

// The link used last time is not used again either (the Product image cell still holds it).
const dropOld = otherColour && override !== '';
return { json: { ...base, ...(dropOld ? { product_image_override: '' } : {}), item_photo_file_id: hit ? hit.id : '', item_photo_file_name: hit ? hit.name : '', item_photo_from_cache: fromCache ? 'yes' : '', store_query: storeQuery } };