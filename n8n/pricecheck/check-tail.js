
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
  const done = await Promise.all(part.map(p => checkItem(p.name).then(r => ({ p, r }), e => ({ p, r: { exact: [], answered: [], err: String(e && e.message || e).slice(0, 200) } }))));
  results.push(...done);
}
const byDoc = {};
const report = [];
for (const { p, r } of results) {
  const hits = r.exact.slice().sort((a, b) => (a.inStock === false) - (b.inStock === false) || a.price - b.price);
  const mkt = { at: Date.now(), v: MATCH_VERSION, name: p.name, ours: p.ours || null, hits, shops: SHOPS.map(s => s[0]).filter(s => r.answered.includes(s)) };
  if (!r.answered.length) mkt.err = r.err || 'No shop answered. It will try again later.';
  const b = (byDoc[p.doc] = byDoc[p.doc] || { fields: {}, paths: [] });
  b.fields[p.pid] = { mkt };
  b.paths.push('items.' + seg(p.pid) + '.mkt');
  const cheaper = hits.filter(h => h.inStock !== false && p.ours && h.price < p.ours);
  report.push(p.name + ' (' + (p.ours || '-') + '): ' + (hits.length ? hits.map(h => h.price + ' ' + h.shop + (h.inStock === false ? ' oos' : '')).join(', ') : 'not found') + (cheaper.length ? '  <- CHEAPER' : ''));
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
