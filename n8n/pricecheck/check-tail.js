
// ---------- this batch ----------
const ev = v => { if (v === null || v === undefined) return { nullValue: null }; if (typeof v === 'string') return { stringValue: v }; if (typeof v === 'boolean') return { booleanValue: v }; if (typeof v === 'number') return Number.isInteger(v) ? { integerValue: String(v) } : { doubleValue: v }; if (Array.isArray(v)) return { arrayValue: { values: v.map(ev) } }; const fields = {}; for (const k of Object.keys(v)) if (v[k] !== undefined) fields[k] = ev(v[k]); return { mapValue: { fields } }; };
const seg = s => (/^[A-Za-z_][A-Za-z0-9_]*$/.test(s) ? s : '`' + String(s).replace(/[`\\]/g, '\\$&') + '`');
const ALL_SHOPS = shopsFrom($('Read shop list').first().json);
pickShops(ALL_SHOPS);
const input = $input.all().map(i => i.json);
const list = input.filter(j => !j.test);
const tests = input.filter(j => j.test);
const results = [];
for (let i = 0; i < list.length; i += AT_ONCE) {
  const part = list.slice(i, i + AT_ONCE);
  const done = await Promise.all(part.map(p => checkItem(p.name, p.ours).then(r => ({ p, r }), e => ({ p, r: { exact: [], answered: [], err: String(e && e.message || e).slice(0, 200) } }))));
  results.push(...done);
}
// The saved result of each product before this run (from Read price list), to keep a shop's last good price.
const dv = v => { if (!v || typeof v !== 'object') return null; if ('stringValue' in v) return v.stringValue; if ('booleanValue' in v) return v.booleanValue; if ('integerValue' in v) return Number(v.integerValue); if ('doubleValue' in v) return Number(v.doubleValue); if ('mapValue' in v) { const o = {}; const f = (v.mapValue && v.mapValue.fields) || {}; for (const k of Object.keys(f)) o[k] = dv(f[k]); return o; } if ('arrayValue' in v) return ((v.arrayValue && v.arrayValue.values) || []).map(dv); return null; };
const PREV_DOCS = (() => { try { return $('Read price list').first().json.documents || []; } catch (e) { return []; } })();
const prevMkt = (doc, pid) => { const d = PREV_DOCS.find(x => x.name === doc); const it = d && d.fields && d.fields.items && d.fields.items.mapValue && d.fields.items.mapValue.fields && d.fields.items.mapValue.fields[pid]; const m = it && it.mapValue && it.mapValue.fields && it.mapValue.fields.mkt; return m ? dv(m) : null; };
const KEEP_MS = 7 * 24 * 3600 * 1000; // a kept price is dropped after 7 days without a fresh answer
const byDoc = {};
const report = [];
for (const { p, r } of results) {
  const hits = r.exact.slice();
  // Shops that errored or returned nothing keep their previous hit (if it still passes today's checks), marked stale.
  const fresh = new Set(r.answered.filter(s => !(r.empty || []).includes(s)));
  const kept = [];
  const old = prevMkt(p.doc, p.pid);
  if (old && old.name === p.name) for (const h of old.hits || []) {
    if (!h || !h.shop || fresh.has(h.shop) || hits.some(x => x.shop === h.shop) || !SHOPS.some(s => s[0] === h.shop)) continue;
    const seen = Number(h.seen) || Number(old.at) || 0;
    const j = judge(p.name, String(h.title || ''));
    if (Date.now() - seen > KEEP_MS || !j.ok || j.similar || !sane(Number(h.price), p.ours)) continue;
    hits.push({ ...h, stale: true, seen }); kept.push(h.shop);
  }
  hits.sort((a, b) => (a.inStock === false) - (b.inStock === false) || a.price - b.price);
  const mkt = { at: Date.now(), v: MATCH_VERSION, name: p.name, ours: p.ours || null, hits, shops: SHOPS.map(s => s[0]).filter(s => r.answered.includes(s) || kept.includes(s)) };
  if (!r.answered.length) mkt.err = r.err || 'No shop answered. It will try again later.';
  const b = (byDoc[p.doc] = byDoc[p.doc] || { fields: {}, paths: [] });
  b.fields[p.pid] = { mkt };
  b.paths.push('items.' + seg(p.pid) + '.mkt');
  const cheaper = hits.filter(h => h.inStock !== false && p.ours && h.price < p.ours);
  report.push(p.name + ' (' + (p.ours || '-') + '): ' + (hits.length ? hits.map(h => h.price + ' ' + h.shop + (h.inStock === false ? ' oos' : '') + (h.stale ? ' stale' : '')).join(', ') : 'not found') + (cheaper.length ? '  <- CHEAPER' : ''));
}
// Shops tested from the app: how the website is read and what was found, on the shop (catalog/shops.<id>.test).
// All tests go in one write: the database takes each document only once per batch.
const tested = {}, testPaths = [];
let shopDocName = '';
for (const tj of tests) {
  const s = ALL_SHOPS.find(x => x.id === tj.shop);
  if (!s) continue;
  const test = await testShop(s, tj.samples || []);
  tested[s.id] = { test }; testPaths.push('shops.' + seg(s.id) + '.test'); shopDocName = tj.doc;
  report.push('TEST ' + s.name + ': ' + test.kind + ', found ' + test.found + '/' + test.tried + (test.note ? ' - ' + test.note : ''));
}
const shopWrites = testPaths.length ? [{ update: { name: shopDocName, fields: { shops: ev(tested) } }, updateMask: { fieldPaths: testPaths }, currentDocument: { exists: true } }] : [];
const writes = shopWrites.concat(Object.entries(byDoc).map(([name, b]) => ({ update: { name, fields: { items: ev(b.fields) } }, updateMask: { fieldPaths: b.paths }, currentDocument: { exists: true } })));
return [{ json: { writes, report } }];
