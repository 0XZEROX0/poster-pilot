// "What to do" Code node of "Static OS - New product pages". build.cjs puts ../website/match.js (WEBMATCH) in front.
// A price list product whose webPage.state is 'asked' (Static OS asks when a new product is added, or Try again):
//   - already linked to the website            -> 'onsite' (nothing to make, the website sync keeps its stock)
//   - the website has it for sure (by name)    -> 'onsite' (the hourly "Website link" links it and syncs the stock)
//   - the website has something close          -> 'maybe' (a person checks; "Make the page anyway" asks with force)
//   - otherwise (or force)                     -> 'working' and "Static OS - Make product pages" is started for it.
// One page is made at a time: when one is 'working' (and not stuck), the others wait as 'asked' and start when the
// working one ends (it moves the price list version). 'working' for 45 minutes -> 'failed' ("took too long").
// Draft and website status, both ways ("Read page status" asks the website for the pages made here, so it is live):
// published on the website -> 'live'; set back to draft / pending / private there -> 'done' again (vis says which).
// Make it public in Static OS (webPage.publish, perm 'prices.webpage.publish') -> "Publish pages" publishes it.
const PROJECT = 'poster-pilot-8d35e';
const base = `projects/${PROJECT}/databases/(default)/documents`;
const STUCK = 45 * 60000;
const NOW = Date.now();
const dv = v => { if (!v || typeof v !== 'object') return null; if ('stringValue' in v) return v.stringValue; if ('booleanValue' in v) return v.booleanValue; if ('integerValue' in v) return Number(v.integerValue); if ('doubleValue' in v) return Number(v.doubleValue); if ('timestampValue' in v) return v.timestampValue; if ('nullValue' in v) return null; if ('mapValue' in v) { const o = {}; const f = (v.mapValue && v.mapValue.fields) || {}; for (const k of Object.keys(f)) o[k] = dv(f[k]); return o; } if ('arrayValue' in v) return ((v.arrayValue && v.arrayValue.values) || []).map(dv); return null; };
const ev = v => { if (v === null || v === undefined) return { nullValue: null }; if (typeof v === 'string') return { stringValue: v }; if (typeof v === 'boolean') return { booleanValue: v }; if (typeof v === 'number') return Number.isInteger(v) ? { integerValue: String(v) } : { doubleValue: v }; if (Array.isArray(v)) return { arrayValue: { values: v.map(ev) } }; const fields = {}; for (const k of Object.keys(v)) if (v[k] !== undefined) fields[k] = ev(v[k]); return { mapValue: { fields } }; };
const ms = v => { if (typeof v === 'number') return v; const t = Date.parse(v || ''); return Number.isFinite(t) ? t : 0; };

// ---------- the price list ----------
const docs = $('Read price list').all().flatMap(i => i.json.documents || []);
const prods = [];
for (const d of docs) {
  const cat = d.name.split('/').pop();
  if (cat.startsWith('_')) continue;
  const f = d.fields || {};
  const catName = String(dv(f.name) || cat);
  const items = dv(f.items) || {};
  for (const pid of Object.keys(items)) {
    const v = items[pid] || {};
    prods.push({ cat, catName, pid, name: String(v.name || '').trim(), company: String(v.company || ''), specs: v.specs, kind: v.kind, web: v.web, webNo: v.webNo === true, newAt: ms(v.newAt), page: v.webPage && typeof v.webPage === 'object' ? v.webPage : null });
  }
}
if (!prods.length) throw new Error('The price list came back empty; stopping.');

// ---------- the website (web/products, saved every hour by "Website link") ----------
const wdoc = ($('Read website catalog').first() || {}).json || {};
const cat0 = dv((wdoc.fields || {}).items) || {};
const W = Object.keys(cat0).map(id => { const w = cat0[id] || {}; return { id: Number(id), name: String(w.n || ''), type: String(w.t || 'simple'), status: String(w.v || ''), url: w.u, options: (w.o || []).map(o => ({ id: o.i, name: o.n, price: o.p, sale: o.s, stock: o.st })) }; })
  .filter(w => w.name && w.status !== 'trash');
const byId = new Map(W.map(w => [w.id, w]));
const owner = new Map();
for (const p of prods) if (p.web && p.web.id && p.web.ok && !p.web.variation) owner.set(Number(p.web.id), p);

// ---------- decide ----------
const writes = [];
const notes = [];
// one write per category document (Firestore refuses two writes to the same document in one batch)
const perCat = new Map();
const setPage = (p, page) => {
  if (!perCat.has(p.cat)) perCat.set(p.cat, {});
  perCat.get(p.cat)[p.pid] = { webPage: { ...page, at: NOW, byName: p.page && p.page.byName || undefined, cats: p.page && p.page.cats || undefined } };
  notes.push(p.name + ': ' + page.state);
};
const flush = () => {
  for (const [cat, items] of perCat) writes.push({ update: { name: `${base}/prices/${cat}`, fields: { items: ev(items) } }, updateMask: { fieldPaths: Object.keys(items).map(pid => `items.${pid}.webPage`) }, currentDocument: { exists: true } });
};
const plain = p => p.kind !== 'build' && p.kind !== 'bundle' && p.name;
let working = prods.filter(p => p.page && p.page.state === 'working' && NOW - ms(p.page.at) < STUCK);
for (const p of prods.filter(p => p.page && p.page.state === 'working' && NOW - ms(p.page.at) >= STUCK))
  setPage(p, { state: 'failed', note: 'Making the page took too long and stopped. Press Try again.' });
const status = new Map();
for (const it of $('Read page status').all()) { const j = it.json || {}; if (j.id && j.status) status.set(Number(j.id), j); }
const publish = [];
for (const p of prods.filter(p => p.page && (p.page.state === 'done' || p.page.state === 'live') && p.page.draft)) {
  const id = Number(p.page.draft);
  const s = status.get(id);
  const w = byId.get(id);
  const st = s ? String(s.status) : w ? w.status : '';   // the hourly catalog only when the website did not answer
  const keep = { draft: id, url: (s && s.permalink) || (w && w.url) || p.page.url, name: p.page.name || (w && w.name), link: p.page.link };
  if (p.page.publish) {
    if (st !== 'publish') publish.push(id);
    setPage(p, { ...keep, state: 'live', vis: 'publish', note: 'Published on the website from Static OS' + (p.page.publishBy ? ' by ' + p.page.publishBy : '') + '.' });
  } else if (st === 'publish') {
    if (p.page.state !== 'live') setPage(p, { ...keep, state: 'live', vis: 'publish', note: 'The page is published on the website.' });
  } else if (s && st && st !== 'trash' && (p.page.state === 'live' || p.page.vis !== st)) {
    // only from the website's own answer (the catalog can be an hour old)
    setPage(p, { ...keep, state: 'done', vis: st, note: st === 'private' ? 'The page is private on the website (only its admins see it).' : 'The page is a ' + st + ' on the website, not published.' });
  }
}
// A product added to the price list since this went live gets its page asked here too, so it does not depend on the
// app that added it (an old app still open on a phone, or a role without "Make website pages", never asks).
const AUTO_SINCE = Date.parse('2026-12-15T06:30:00Z');
const AUTO_DAYS = 3 * 24 * 3600000;
for (const p of prods) {
  if (p.page || !plain(p) || (p.web && p.web.id) || p.webNo) continue;
  if (p.newAt >= AUTO_SINCE && NOW - p.newAt < AUTO_DAYS) { p.page = { state: 'asked', at: p.newAt, byName: 'Static OS' }; p.auto = true; }
}
// Product lines (ROG Strix vs TUF, Ventus vs Gaming Trio...): a line word only on each side means another product, not a
// close one, so it does not stop the page.
const LINE = new Set(['rog', 'strix', 'tuf', 'prime', 'proart', 'dual', 'aorus', 'eagle', 'windforce', 'elite', 'ventus', 'suprim',
  'inspire', 'shadow', 'trio', 'tomahawk', 'mortar', 'carbon', 'twin', 'aero', 'pulse', 'nitro', 'hellhound', 'challenger', 'phantom',
  'taichi', 'steel', 'legend', 'hero', 'extreme', 'master', 'vision', 'astral', 'expert', 'pro', 'neo']);
const lineClash = (name, r) => {
  const a = new Set(WEBMATCH.words(name)), b = new Set(WEBMATCH.words(r.w.name + ' ' + (r.option ? r.option.name : '')));
  return [...a].some(w => LINE.has(w) && !b.has(w)) && [...b].some(w => LINE.has(w) && !a.has(w));
};
let start = null;
const asked = prods.filter(p => p.page && p.page.state === 'asked').sort((a, b) => ms(a.page.at) - ms(b.page.at));
for (const p of asked) {
  if (!plain(p)) { setPage(p, { state: 'failed', note: 'PC builds and bundles get their website page by hand.' }); continue; }
  if (p.web && p.web.id) { setPage(p, { state: 'onsite', note: 'Already linked to the website: ' + (p.web.name || p.web.id) + '.' }); continue; }
  if (!p.page.force) {
    const live = W.filter(w => w.status === 'publish' && (w.type === 'variable' || !owner.has(w.id)));
    const r = WEBMATCH.best(p.name, live);
    if (r && r.sure) { setPage(p, { state: 'onsite', note: 'Already on the website as "' + r.w.name + '". It is linked within the hour and its stock follows the price list.', near: r.w.name }); continue; }
    if (r && r.score >= 75 && !lineClash(p.name, r)) { setPage(p, { state: 'maybe', note: 'The website has a close product: "' + r.w.name + '" (' + (r.doubts[0] || 'check it') + '). Link it from the Website box, or press Make the page anyway.', near: r.w.name }); continue; }
    // Drafts and pages waiting on the website (made earlier but not published yet) also stop a second page.
    const hidden = W.filter(w => w.status !== 'publish');
    const d = WEBMATCH.best(p.name, hidden);
    if (d && d.score >= 80 && !lineClash(p.name, d)) { setPage(p, { state: 'maybe', note: 'The website already has a ' + (d.w.status || 'hidden') + ' page for "' + d.w.name + '" (not published). Publish that one, or press Make the page anyway.', near: d.w.name }); continue; }
  }
  if (working.length || start) { if (p.auto) setPage(p, { state: 'asked' }); continue; }   // waits as 'asked' for its turn
  start = p;
  setPage(p, { state: 'working', note: 'Making the page: finding the official specs and photos, writing the title and description.' });
}
// Something asked, being made, waiting to go live or live (it can go back to draft on the website): look again every
// 15 minutes even if nothing changes.
const sd = $getWorkflowStaticData('global');
sd.watch = prods.some(p => p.page && ['asked', 'working', 'done', 'live'].includes(p.page.state));
flush();
const specs = s => (s == null ? '' : typeof s === 'string' ? s : JSON.stringify(s)).slice(0, 4000);
return [{ json: {
  writes, notes, publish,
  start: start ? { cat: start.cat, pid: start.pid, name: start.name, brand: start.company || start.name.split(/\s+/)[0], type: start.catName, specs: specs(start.specs), link: String((start.page && start.page.link) || ''), cats: String((start.page && start.page.cats) || '') } : null,
} }];
