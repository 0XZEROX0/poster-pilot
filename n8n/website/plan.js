// "What to send" Code node of n8n workflow "Static OS - Website sync".
// Every minute the workflow reads prices/_meta; the app raises its version with every price change. Only when it moved
// (or a failed send is due for a retry) is the price list read and this node finds the products that are out of step
// with the website: a confirmed link (web.ok) whose Online price, Online sale or stock differs from what the website
// had when last read or sent (web.price / web.sale / web.stock). The same rule is webPending() in src/data/prices.ts.
// Coming soon (soon) goes to the website as its own stock status "coming_soon" (what static-eg.com uses: red "Coming
// Soon" instead of the price, cannot be bought), on the product or on the linked option. Never pre-order (backorder).
const sd = $getWorkflowStaticData('global');
const manual = $execution.mode === 'manual';
const meta = $('Read version').first().json;
const version = Number(((meta.fields || {}).version || {}).integerValue || 0);
const list = $('Read price list').first().json;
const S = $('Settings').first().json;
// Test: in a dry run, the suggested links named in Settings.testNames (comma separated, part of the product name) are
// treated as confirmed, so the whole run can be tried without changing the website.
const TEST = S.dryRun !== false ? String(S.testNames || '').toLowerCase().split(',').map(x => x.trim()).filter(Boolean) : [];

const dv = v => { if (!v || typeof v !== 'object') return null; if ('stringValue' in v) return v.stringValue; if ('booleanValue' in v) return v.booleanValue; if ('integerValue' in v) return Number(v.integerValue); if ('doubleValue' in v) return Number(v.doubleValue); if ('timestampValue' in v) return v.timestampValue; if ('nullValue' in v) return null; if ('mapValue' in v) { const o = {}; const f = (v.mapValue && v.mapValue.fields) || {}; for (const k of Object.keys(f)) o[k] = dv(f[k]); return o; } if ('arrayValue' in v) return ((v.arrayValue && v.arrayValue.values) || []).map(dv); return null; };
const n = v => (v === null || v === undefined || v === '' ? null : Number(v));

// Warranty (price list item.warranty, in years) goes to the website's warranty box (product field _warranty, shown on
// the product page). The box belongs to the whole website product, so for a product with options (Box / Tray / MPK)
// every price list product linked to it counts: wkeyOf() lists them all, and "Build website changes" writes one text
// for the page (one warranty when all options agree, else each option with its own warranty). Asked 2026-12-15.
const docs = (list.documents || []).filter(d => d.name.split('/').pop() !== '_meta').map(d => ({ cat: d.name.split('/').pop(), f: dv({ mapValue: { fields: d.fields || {} } }) || {} }));
const years = v => { const x = Number(v); return Number.isFinite(x) && x > 0 ? x : null; };
const linksOf = {};
for (const { f } of docs) for (const it of Object.values(f.items || {})) {
  const w = it.web;
  if (!w || w.ok !== true || !w.id || !years(it.warranty)) continue;
  (linksOf[w.id] = linksOf[w.id] || []).push({ name: String(it.name || ''), option: w.option ? String(w.option) : '', variation: w.variation ? Number(w.variation) : null, years: years(it.warranty) });
}
for (const id of Object.keys(linksOf)) linksOf[id].sort((a, b) => (a.variation || 0) - (b.variation || 0) || a.name.localeCompare(b.name));
// Box usually has the same or a longer warranty than Tray. A page where a Box product has a SHORTER warranty than a
// Tray product looks like a slip in the price list, so its warranty is not sent until the price list is fixed (or the
// warranty is the same); the run's report lists it.
const boxTray = l => { const s = (l.option + ' ' + l.name).toLowerCase(); return /\bbox\b/.test(s) ? 'box' : /\btray\b/.test(s) ? 'tray' : ''; };
const doubtful = id => { const L = linksOf[id] || []; const box = L.filter(l => boxTray(l) === 'box').map(l => l.years); const tray = L.filter(l => boxTray(l) === 'tray').map(l => l.years); return box.length && tray.length && Math.min(...box) < Math.max(...tray); };
// The "2:" in front: the first texts of 2026-12-15 were built from mixed-up options, so every page is sent again once.
const wkeyOf = id => (linksOf[id] && !doubtful(id) ? '2:' + JSON.stringify(linksOf[id].map(e => [e.variation, e.option, e.years])) : null);

const out = [];
let waiting = false;
// Only build (the website's "Only Build" mark, product field _is_only_build 'yes'/'no'; perm 'prices.onlybuild', asked
// 2026-12-15). It belongs to the whole website product, so it is sent once per website product a run. While the website's
// value is not known yet (web.onlyBuild absent) only turning it ON is sent: an untouched product never changes the website.
// Same rule as onlyBuildPending() in src/data/prices.ts. "Website to app" brings changes made on the website back.
const onlySent = new Set();
for (const { cat, f } of docs) {
  for (const [pid, it] of Object.entries(f.items || {})) {
    const w = it.web;
    const test = TEST.some(t => String(it.name || '').toLowerCase().includes(t));
    if (!w || (w.ok !== true && !test) || !w.id) continue;
    const want = { price: n(it.online), sale: n(it.onlineSale), stock: it.soon === true ? 'coming_soon' : it.out === true ? 'outofstock' : 'instock' };
    const has = { price: n(w.price), sale: n(w.sale), stock: w.stock === 'outofstock' || w.stock === 'coming_soon' ? w.stock : 'instock' };
    // A sale price that is not below the price is no sale: WooCommerce ignores it (sends back an empty sale price), so
    // sending it again would repeat forever. Same rule as webPending() in the app.
    const ref = want.price !== null ? want.price : has.price;
    if (want.sale !== null && ref !== null && want.sale >= ref) want.sale = null;
    const send = {};
    if (want.price !== null && want.price !== has.price) send.price = want.price;
    if (want.sale !== has.sale) send.sale = want.sale;
    if (w.stock && want.stock !== has.stock) send.stock = want.stock;
    if (!w.stock) send.stock = want.stock; // never read yet
    // A name chosen in the app for the website product ("Keep the price list name" or "New name").
    const rename = w.rename && String(w.rename).replace(/\s+/g, ' ').trim() !== String(w.name || '').replace(/\s+/g, ' ').trim() ? String(w.rename).trim() : null;
    if (rename) { send.name = rename; want.name = rename; }
    // Warranty: only when this product has one in the price list (an empty warranty never clears the website's).
    const wkey = w.ok === true && years(it.warranty) ? wkeyOf(w.id) : null;
    if (wkey && wkey !== (w.wkey || null)) { send.warranty = true; want.warranty = { key: wkey, links: linksOf[w.id] }; }
    const wantOnly = it.onlyBuild === true, hasOnly = typeof w.onlyBuild === 'boolean' ? w.onlyBuild : null;
    if (w.ok === true && (hasOnly === null ? wantOnly : wantOnly !== hasOnly) && !onlySent.has(Number(w.id))) { onlySent.add(Number(w.id)); send.onlyBuild = true; want.onlyBuild = wantOnly; }
    // In step with the website, but an old error is still shown: sent once more so the error is cleared (or renewed).
    if (!Object.keys(send).length && !test && !w.error) continue;
    // A send that failed is tried again after 30 minutes, not every minute (or at once when the product is changed again).
    const recentFail = w.error && w.triedAt && Date.now() - Date.parse(w.triedAt) < 30 * 60 * 1000;
    if (recentFail && !manual && sd.version === version) { waiting = true; continue; }
    out.push({ json: { cat, pid, name: String(it.name || ''), id: Number(w.id), type: String(w.type || 'simple'), variation: w.variation ? Number(w.variation) : null, want, send } });
  }
}
if (TEST.length) return out.slice(0, 40); // a test run leaves the run state alone
sd.version = version;
// Look again in 30 minutes while something is still out of step (a failed send, or more than 40 waiting).
sd.retryAt = out.length || waiting ? Date.now() + (out.length > 40 ? 60 * 1000 : 30 * 60 * 1000) : null;
return out.slice(0, 40); // at most 40 products a run; the rest go next minute
