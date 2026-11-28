
// ---------- this batch ----------
const ev = v => { if (v === null || v === undefined) return { nullValue: null }; if (typeof v === 'string') return { stringValue: v }; if (typeof v === 'boolean') return { booleanValue: v }; if (typeof v === 'number') return Number.isInteger(v) ? { integerValue: String(v) } : { doubleValue: v }; if (Array.isArray(v)) return { arrayValue: { values: v.map(ev) } }; const fields = {}; for (const k of Object.keys(v)) if (v[k] !== undefined) fields[k] = ev(v[k]); return { mapValue: { fields } }; };
const seg = s => (/^[A-Za-z_][A-Za-z0-9_]*$/.test(s) ? s : '`' + String(s).replace(/[`\\]/g, '\\$&') + '`');
const list = $input.all().map(i => i.json);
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
const writes = Object.entries(byDoc).map(([name, b]) => ({ update: { name, fields: { items: ev(b.fields) } }, updateMask: { fieldPaths: b.paths }, currentDocument: { exists: true } }));
return [{ json: { writes, report } }];
