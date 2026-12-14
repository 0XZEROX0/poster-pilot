// "Match website products" Code node of n8n workflow "Static OS - Website link". build.cjs puts match.js (the name
// rules, WEBMATCH) in front of this file.
// Reads every product of static-eg.com (WooCommerce REST API, read only) and the app's price list, and links each price
// list product to its website product by its WHOLE name (see match.js: numbers, Box/Tray, colours, Ti/Super/X3D...).
//   - Sure matches are linked at once (web.ok = true, web.auto = true), with a line in the price history by "Website".
//     They are only made when nothing would change: the website's prices and stock are the same as the price list's
//     (empty Price before / Price after are filled from the website), so linking never writes to the website by itself.
//   - Other matches are saved as "Needs review" (web.ok = false, web.check = why, web.alts = up to 3 other close
//     website products) for a person to confirm, pick another, or say it is not on the website (item.webNo).
//   - Confirmed links are never changed; one whose website product has another model number, Box/Tray or Ti/Super/II
//     word gets web.check (the app shows it under Needs review) until someone keeps it (web.keep) or changes it.
//   - PC builds and bundles are left to people.
// This runs every hour (timer) and by hand, so new price list products are linked within the hour.
// It also saves web/products (every website product, with options) for the app's picker, and keeps confirmed links on
// their page (moved pages, removed options).
// Settings.autoLink = false: only suggestions, nothing linked without a person. Settings.dryRun = true (runs by hand
// only) writes nothing and only reports. Settings.pullStock = true (by hand) copies the website's stock into the app for
// confirmed links. Settings.renames ("websiteId=New name; ...") puts a new name on those website products once linked.
// Nothing is ever written to the website here.
const S = $('Settings').first().json;
const DRY = S.dryRun !== false;
const AUTO = $execution.mode !== 'manual';
const PULL = S.pullStock === true && !AUTO;
const NOW = new Date().toISOString();

const dv = v => { if (!v || typeof v !== 'object') return null; if ('stringValue' in v) return v.stringValue; if ('booleanValue' in v) return v.booleanValue; if ('integerValue' in v) return Number(v.integerValue); if ('doubleValue' in v) return Number(v.doubleValue); if ('timestampValue' in v) return v.timestampValue; if ('nullValue' in v) return null; if ('mapValue' in v) { const o = {}; const f = (v.mapValue && v.mapValue.fields) || {}; for (const k of Object.keys(f)) o[k] = dv(f[k]); return o; } if ('arrayValue' in v) return ((v.arrayValue && v.arrayValue.values) || []).map(dv); return null; };
const ev = v => { if (v === null || v === undefined) return { nullValue: null }; if (typeof v === 'string') return { stringValue: v }; if (typeof v === 'boolean') return { booleanValue: v }; if (typeof v === 'number') return Number.isInteger(v) ? { integerValue: String(v) } : { doubleValue: v }; if (Array.isArray(v)) return { arrayValue: { values: v.map(ev) } }; const fields = {}; for (const k of Object.keys(v)) if (v[k] !== undefined) fields[k] = ev(v[k]); return { mapValue: { fields } }; };

// ---------- names to words (same rules as the photo picker) ----------
const STOP = ['asus', 'msi', 'gigabyte', 'amd', 'intel', 'lenovo', 'the', 'rev', 'geforce', 'radeon', 'gddr5', 'gddr6', 'gddr6x', 'gddr7', 'edition', 'motherboard', 'motherboards', 'graphics', 'card', 'cards', 'processor'];
const COLORS = ['black', 'white', 'pink', 'silver', 'blue', 'red', 'gray', 'grey', 'green', 'purple', 'gold', 'snow', 'ice', 'mauve'];
const decode = s => String(s || '').replace(/&#215;|&times;|×/gi, 'x').replace(/&#8211;|&#8212;|&ndash;|&mdash;/g, ' ').replace(/&amp;/g, '&').replace(/&#\d+;/g, ' ');
const tok = s => decode(s).toLowerCase()
  .replace(/wi[\s-]*fi/g, 'wifi').replace(/mouse\s*pad/g, 'mousepad')
  .replace(/(\d+)\s*x\s*(\d+)\s*gb/g, '$1x$2').replace(/(\d+)\s*x\s*(\d+)/g, '$1x$2')
  .replace(/(\d+)\s+(gb|tb|w|hz|mm)\b/g, '$1$2')
  .replace(/\+/g, ' plus ')
  .split(/[^a-z0-9]+/).filter(Boolean).filter(t => !STOP.includes(t));
const mustMatch = t => COLORS.includes(t) || /\d/.test(t) || /^(ii|iii|iv|vi|vii)$/.test(t);
const num = v => { const n = parseFloat(String(v ?? '').replace(/,/g, '')); return Number.isFinite(n) ? n : null; };

// ---------- website products ----------
const web = $('Read website products').all().map(i => i.json).filter(p => p && p.id && p.name);
// The options of each product with options, from "Read options" (one request per product, paired to its input).
const VIDS = $('Products with options').all().map(i => i.json.id);
const optsOf = {};
for (const it of $('Read options').all()) {
  const o = it.json || {};
  if (!o.id || o.error) continue;
  const pi = Array.isArray(it.pairedItem) ? it.pairedItem[0] : it.pairedItem;
  const parent = VIDS[pi && typeof pi.item === 'number' ? pi.item : -1];
  if (parent == null) continue;
  (optsOf[parent] = optsOf[parent] || []).push({ id: Number(o.id), name: decode((o.attributes || []).map(a => a.option).join(' ')).replace(/\s+/g, ' ').trim(), price: num(o.regular_price), sale: num(o.sale_price), stock: String(o.stock_status || '') });
}
const RENAME = {};
for (const part of String(S.renames || '').split(';')) { const m = part.match(/^\s*(\d+)\s*=\s*(.+?)\s*$/); if (m) RENAME[Number(m[1])] = m[2]; }
if (web.length < 20) throw new Error('Only ' + web.length + ' website products came back; stopping so nothing is linked by mistake.');
const W = web.map(p => ({
  id: Number(p.id), name: decode(p.name).replace(/\s+/g, ' ').trim(), type: String(p.type || 'simple'), status: String(p.status || ''),
  price: num(p.regular_price), sale: num(p.sale_price), stock: String(p.stock_status || ''), sku: String(p.sku || ''),
  url: String(p.permalink || ''), nameWords: new Set(tok(p.name)), options: optsOf[Number(p.id)] || [],
  // A product with options (colour, Tray/Box) also answers to its option words.
  words: new Set(tok(p.name + ' ' + (p.type === 'variable' ? (p.attributes || []).map(a => (a.options || []).join(' ')).join(' ') : ''))),
}));
// The option an app product is: the one whose words are all in the app name (or the only option there is).
function optionFor(itemName, w) {
  if (w.type !== 'variable' || !w.options.length) return null;
  const words = new Set(decode(itemName).toLowerCase().split(/[^a-z0-9]+/).filter(Boolean));
  const fits = w.options.filter(o => { const t = decode(o.name).toLowerCase().split(/[^a-z0-9]+/).filter(Boolean); return t.length && t.every(x => words.has(x)); });
  if (fits.length === 1) return fits[0];
  return w.options.length === 1 ? w.options[0] : null;
}

// The whole name counts here (a case "+ 750W" is a different product from the case alone), and the brand must match.
function score(itemName, w) {
  const item = new Set(tok(itemName));
  if (!item.size || !w.words.size) return 0;
  const brand = decode(itemName).toLowerCase().split(/[^a-z0-9]+/).filter(Boolean)[0] || '';
  if (brand && !STOP.includes(brand) && !w.words.has(brand)) return 0;
  let inter = 0;
  for (const t of item) if (w.words.has(t)) inter++;
  if ([...item].some(t => mustMatch(t) && !w.words.has(t))) return 0;
  if ([...w.nameWords].some(t => mustMatch(t) && !item.has(t) && !COLORS.includes(t)) && inter / w.nameWords.size < 0.75) return 0;
  const cont = inter / item.size, jac = inter / (item.size + w.words.size - inter);
  if (!(jac >= 0.5 || cont >= 0.75)) return 0;
  return Math.round((cont * 0.6 + jac * 0.4) * 100);
}

// ---------- app products ----------
const docs = (($('Read price list').first().json.documents) || []).filter(d => !/\/_meta$/.test(d.name));
const prods = [];
for (const d of docs) {
  const cat = d.name.split('/').pop();
  const f = dv({ mapValue: { fields: d.fields || {} } }) || {};
  for (const [pid, it] of Object.entries(f.items || {})) prods.push({ cat, catName: f.name || cat, pid, name: String(it.name || ''), out: it.out === true || it.soon === true, soon: it.soon === true, online: it.online, onlineSale: it.onlineSale, web: it.web || null, kind: it.kind || '', webNo: it.webNo === true });
}
if (prods.length < 100) throw new Error('Only ' + prods.length + ' app products; stopping.');

// Only pages people can see are linked: a draft (such as a Box or Tray page merged into one page with options) is not.
const LIVE = W.filter(w => w.status === 'publish');
const wById = new Map(W.map(w => [w.id, w]));
// Linking runs on every run (by hand and on the timer), so a product added to the price list is matched within the hour.
// Settings.autoLink = false only suggests (every link then waits for a person).
const AUTOLINK = S.autoLink !== false;
const blank = v => v === null || v === undefined;
const same = (a, b) => (blank(a) ? null : a) === (blank(b) ? null : b);
const stockLabelOf = s => (s === 'outofstock' ? 'Out of stock' : s === 'coming_soon' ? 'Coming soon' : 'In stock');
const stockWord = s => (s === 'outofstock' ? 'out of stock' : s === 'coming_soon' ? 'coming soon' : 'in stock');
// Coming soon is the website's own stock status "coming_soon"; pre-order (onbackorder) is not used.
const webStock = s => (s === 'outofstock' || s === 'coming_soon' ? s : 'instock');
const appStock = p => (p.soon ? 'coming_soon' : p.out ? 'outofstock' : 'instock');
// A simple website product already confirmed for one price list product is not offered to another.
const keyOf = (id, variation) => id + ':' + (variation || 0);
const owner = new Map();
for (const p of prods) if (p.web && p.web.ok) owner.set(keyOf(p.web.id, p.web.variation), p);
const FREE = LIVE.filter(w => w.type === 'variable' || !owner.has(keyOf(w.id, 0)));
const links = [];       // { p, r }: the best website product for p
const drops = [];       // old suggestions that no longer fit anything
const checks = [];      // confirmed links that look wrong: { p, check }
for (const p of prods) {
  // PC builds and bundles have made-up names; they are linked by hand.
  if (p.kind === 'build' || p.kind === 'bundle') continue;
  if (p.web && p.web.ok) {
    // Confirmed: never changed here, only marked when the linked product looks like a different one.
    const w = wById.get(Number(p.web.id));
    const why = w && !p.web.keep ? WEBMATCH.conflict(p.name, w, p.web.option) : '';
    if ((why || '') !== (p.web.check || '')) checks.push({ p, check: why });
    continue;
  }
  // Someone said it is not on the website (or unlinked it): left alone until they ask to look again.
  if (p.webNo) continue;
  const r = WEBMATCH.best(p.name, FREE);
  if (!r) { if (p.web) drops.push(p); continue; }
  links.push({ p, r });
}
// A website product (or one option of it) is one price list product: two that want the same one both wait for a person,
// and one already confirmed for another product keeps it.
const wanted = new Map();
for (const x of links) { const k = keyOf(x.r.w.id, x.r.option && x.r.option.id); wanted.set(k, (wanted.get(k) || 0) + 1); }
const out = [];
for (const { p, r } of links) {
  const { w, option: o } = r;
  const k = keyOf(w.id, o && o.id);
  const doubts = [...r.doubts];
  if (owner.has(k)) doubts.push('Already linked to ' + owner.get(k).name);
  if (wanted.get(k) > 1) doubts.push('Another price list product fits this website product too');
  const v = o || (w.type === 'variable' ? { price: null, sale: null, stock: '' } : w);
  const same0 = doubts.length;
  // Linking on its own never changes the website and never replaces a price someone typed: when the price list's
  // website prices or stock differ from the website, a person decides.
  if (!blank(p.online) && !blank(v.price) && !same(p.online, v.price)) doubts.push('Price before differs (price list ' + p.online + ', website ' + v.price + ')');
  const sale = !blank(v.sale) && !blank(v.price) && v.sale >= v.price ? null : v.sale;
  if (!blank(p.onlineSale) && !same(p.onlineSale, sale)) doubts.push('Price after differs (price list ' + p.onlineSale + ', website ' + (blank(sale) ? 'none' : sale) + ')');
  if (v.stock && appStock(p) !== webStock(v.stock)) doubts.push('Stock differs (price list ' + stockWord(appStock(p)) + ', website ' + stockWord(v.stock) + ')');
  const sure = AUTOLINK && !doubts.length;
  const link = { id: w.id, name: w.name, ok: sure, auto: true, score: r.score, price: v.price, sale: v.sale, stock: v.stock || undefined, type: w.type, url: w.url, at: NOW };
  if (o) { link.variation = o.id; link.option = o.name; }
  if (!sure) {
    // Only prices or stock differ: the app then shows what confirming would change on the website.
    link.check = doubts.length > same0 ? (same0 ? doubts.slice(0, same0).join('. ') : 'Same product, but the website has other prices or stock') : (doubts.join('. ') || 'Check that this is the same product');
    const alts = r.alts.filter(a => !owner.has(keyOf(a.w.id, a.option && a.option.id))).map(a => ({ id: a.w.id, name: a.w.name, score: a.score, variation: a.option ? a.option.id : undefined, option: a.option ? a.option.name : undefined }));
    if (alts.length) link.alts = alts;
  }
  if (RENAME[w.id] && RENAME[w.id] !== w.name) link.rename = RENAME[w.id];
  // Nothing new: no write (every write makes everyone's open price list read the category again).
  const was = p.web;
  const fill = {};
  if (blank(p.online) && !blank(v.price)) fill.online = v.price;
  if (blank(p.onlineSale) && !blank(sale)) fill.onlineSale = sale;
  if (was && !Object.keys(fill).length && was.id === link.id && (was.variation || 0) === (link.variation || 0) && !!was.ok === link.ok
    && (was.check || '') === (link.check || '') && same(was.price, link.price) && same(was.sale, link.sale) && (was.stock || '') === (link.stock || '')
    && JSON.stringify((was.alts || []).map(a => a.id + ':' + (a.variation || 0))) === JSON.stringify((link.alts || []).map(a => a.id + ':' + (a.variation || 0)))) continue;
  out.push({ p, w, s: r.score, link, fill, sure });
}

// ---------- stock from the website (Settings.pullStock) ----------
const stockSet = [];
if (PULL) {
  for (const p of prods) if (p.web && p.web.ok && wById.has(Number(p.web.id))) stockSet.push({ p, w: wById.get(Number(p.web.id)) });
}
const stockChanges = stockSet.filter(x => appStock(x.p) !== webStock(x.w.stock));

// ---------- writes ----------
const byCat = {};
const put = (p, fields, paths) => {
  const b = (byCat[p.cat] = byCat[p.cat] || { fields: {}, paths: [] });
  b.fields[p.pid] = Object.assign(b.fields[p.pid] || {}, fields);
  b.paths.push(...paths);
};
const logs = [];
for (const c of out) {
  const { p, link, fill } = c;
  put(p, { web: link, ...fill }, [`items.${p.pid}.web`, ...Object.keys(fill).map(k => `items.${p.pid}.${k}`)]);
  // A link made without a person goes in the price history, by "Website".
  if (c.sure) logs.push({ p, changes: [{ f: 'web', from: '', to: link.name + (link.option ? ' (' + link.option + ')' : '') + ' ✓ (linked automatically)' }, ...Object.entries(fill).map(([f, v]) => ({ f, from: '', to: String(v) }))] });
}
// A field left out of the map but named in the mask is removed: the old suggestion goes.
for (const p of drops) put(p, {}, [`items.${p.pid}.web`]);
for (const { p, check } of checks) put(p, { web: check ? { check } : {} }, [`items.${p.pid}.web.check`]);
// Confirmed links to a product with options get their option (and what the website has for it), and any rename.
const wById0 = new Map(W.map(w => [w.id, w]));
const optionSet = [];
for (const p of prods) {
  if (!(p.web && p.web.ok)) continue;
  let w = wById0.get(Number(p.web.id));
  if (!w) continue;
  const f = {}, paths = [];
  // A confirmed link to a page that is no longer shown (merged into a page with options) moves to the shown page with
  // the same name, on the option the name names; it stays confirmed.
  if (w.status !== 'publish') {
    let best = null, bs = 0;
    for (const x of LIVE) { const sc = score(p.name, x); if (sc > bs) { bs = sc; best = x; } }
    const o = best ? optionFor(p.name, best) : null;
    if (best && bs >= 80 && (best.type !== 'variable' || o)) {
      const v = o || best;
      Object.assign(f, { id: best.id, name: best.name, url: best.url, type: best.type, price: v.price, sale: v.sale, stock: v.stock, variation: o ? o.id : undefined, option: o ? o.name : undefined, error: undefined });
      paths.push('id', 'name', 'url', 'type', 'price', 'sale', 'stock', 'variation', 'option', 'error');
      optionSet.push(p.name + ' => moved to ' + best.name + (o ? ' [' + o.name + ']' : ''));
      w = best;
    }
  }
  // A page that became a page with options (or was renamed): the link follows its name and kind.
  if (!paths.includes('name') && (p.web.type !== w.type || p.web.name !== w.name) && !p.web.rename) { Object.assign(f, { name: w.name, type: w.type }); paths.push('name', 'type'); }
  if (w.type === 'variable' && !p.web.variation && !paths.includes('variation')) {
    const o = optionFor(p.name, w);
    if (o) { Object.assign(f, { variation: o.id, option: o.name, price: o.price, sale: o.sale, stock: o.stock }); paths.push('variation', 'option', 'price', 'sale', 'stock'); optionSet.push(p.name + ' => ' + o.name); }
  }
  // The option this was linked to is gone from the website: the option that fits the name, else the app asks again.
  if (w.type === 'variable' && p.web.variation && !paths.includes('variation') && w.options.length && !w.options.some(o => o.id === Number(p.web.variation))) {
    const o = optionFor(p.name, w);
    if (o) { Object.assign(f, { variation: o.id, option: o.name, price: o.price, sale: o.sale, stock: o.stock, error: undefined }); paths.push('variation', 'option', 'price', 'sale', 'stock', 'error'); optionSet.push(p.name + ' => ' + o.name + ' (old option removed)'); }
    else { Object.assign(f, { variation: undefined, option: undefined, error: 'The website option this was linked to was removed; choose the option again' }); paths.push('variation', 'option', 'error'); optionSet.push(p.name + ' => option removed, choose again'); }
  }
  if (!AUTO && RENAME[w.id] && RENAME[w.id] !== w.name && !p.web.rename) { f.rename = RENAME[w.id]; paths.push('rename'); }
  if (!paths.length) continue;
  const b = (byCat[p.cat] = byCat[p.cat] || { fields: {}, paths: [] });
  b.fields[p.pid] = b.fields[p.pid] || {};
  b.fields[p.pid].web = Object.assign(b.fields[p.pid].web || {}, f);
  b.paths.push(...paths.map(k => `items.${p.pid}.web.${k}`));
}
const writes = [];
const base0 = docs.length ? docs[0].name.replace(/\/prices\/[^/]+$/, '') : '';
for (const { p, w } of stockChanges) {
  const to = webStock(w.stock), out = to !== 'instock';
  const b = (byCat[p.cat] = byCat[p.cat] || { fields: {}, paths: [] });
  b.fields[p.pid] = b.fields[p.pid] || {};
  if (out) b.fields[p.pid].out = true;
  if (to === 'coming_soon') b.fields[p.pid].soon = true;
  b.paths.push(`items.${p.pid}.out`);
  if (to === 'coming_soon' || p.soon) b.paths.push(`items.${p.pid}.soon`); // website Coming soon sets it, anything else ends it
  const id = 'w' + Date.now().toString(36) + Math.random().toString(36).slice(2, 10);
  writes.push({ update: { name: `${base0}/priceLog/${id}`, fields: { cat: ev(p.cat), pid: ev(p.pid), name: ev(p.name), act: ev('edit'), changes: ev([{ f: 'out', from: p.soon ? 'Coming soon' : stockLabelOf(appStock(p)), to: stockLabelOf(to) }]), at: { timestampValue: NOW }, by: ev('website'), byName: ev('Website') } }, currentDocument: { exists: false } });
}
const base = docs.length ? docs[0].name.replace(/\/prices\/[^/]+$/, '') : '';
for (const { p, changes } of logs) {
  const id = 'w' + Date.now().toString(36) + Math.random().toString(36).slice(2, 10);
  writes.push({ update: { name: `${base}/priceLog/${id}`, fields: { cat: ev(p.cat), pid: ev(p.pid), name: ev(p.name), act: ev('edit'), changes: ev(changes), at: { timestampValue: NOW }, by: ev('website'), byName: ev('Website') } }, currentDocument: { exists: false } });
}
for (const [cat, b] of Object.entries(byCat)) {
  writes.push({ update: { name: `${base}/prices/${cat}`, fields: { items: ev(b.fields) } }, updateMask: { fieldPaths: b.paths }, currentDocument: { exists: true } });
}
const catalog = {};
for (const w of W) catalog[String(w.id)] = { n: w.name, p: w.price, s: w.sale, st: w.stock, t: w.type, k: w.sku, u: w.url, v: w.status, o: w.type === 'variable' ? w.options.map(o => ({ i: o.id, n: o.name, p: o.price, s: o.sale, st: o.stock })) : undefined };
writes.push({ update: { name: `${base}/web/products`, fields: { at: { timestampValue: NOW }, count: ev(W.length), items: ev(catalog) } } });

const report = {
  dryRun: DRY && !AUTO,
  auto: AUTO,
  autoLink: AUTOLINK,
  websiteProducts: W.length,
  websiteByType: W.reduce((o, w) => (o[w.type] = (o[w.type] || 0) + 1, o), {}),
  websiteOptions: Object.values(optsOf).reduce((n, l) => n + l.length, 0),
  appProducts: prods.length,
  confirmed: prods.filter(p => p.web && p.web.ok).length,
  notOnWebsite: prods.filter(p => p.webNo && !(p.web && p.web.ok)).length,
  linkedNow: out.filter(c => c.sure).map(c => c.p.name + ' => ' + c.w.name + (c.link.option ? ' [' + c.link.option + ']' : '')),
  needsReview: out.filter(c => !c.sure).map(c => c.p.name + ' => ' + c.w.name + (c.link.option ? ' [' + c.link.option + ']' : '') + ' | ' + c.link.check),
  unchangedSuggestions: links.length - out.length,
  suggestionsDropped: drops.map(p => p.name),
  confirmedLooksWrong: checks.filter(c => c.check).map(c => c.p.name + ' => ' + c.p.web.name + (c.p.web.option ? ' [' + c.p.web.option + ']' : '') + ' | ' + c.check),
  confirmedCheckCleared: checks.filter(c => !c.check).map(c => c.p.name),
  noMatch: prods.filter(p => !p.kind && !p.webNo && !(p.web && p.web.ok) && !links.some(c => c.p.pid === p.pid)).map(p => p.catName + ': ' + p.name).slice(0, 120),
  confirmedOptionSet: optionSet,
  renames: Object.entries(RENAME).map(([id, n]) => id + ' -> ' + n),
  stockToOut: stockChanges.filter(x => x.w.stock === 'outofstock').map(x => x.p.name),
  stockToIn: stockChanges.filter(x => webStock(x.w.stock) === 'instock').map(x => x.p.name),
};
return [{ json: { report, writes: DRY && !AUTO ? [] : writes, writeCount: writes.length } }];
