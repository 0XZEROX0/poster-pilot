
// ---------- which shops ----------
pickShops(shopsFrom($('Read shop list').first().json));
// Offers checked before the shop list existed were checked at the 8 first shops.
const FIRST_KEY = DEFAULT_SHOPS.map(s => s.id + '=' + s.builtin).join('|');

// ---------- which offers need a check ----------
const dv = v => { if (!v || typeof v !== 'object') return null; if ('stringValue' in v) return v.stringValue; if ('booleanValue' in v) return v.booleanValue; if ('integerValue' in v) return Number(v.integerValue); if ('doubleValue' in v) return Number(v.doubleValue); if ('nullValue' in v) return null; if ('mapValue' in v) { const o = {}; const f = (v.mapValue && v.mapValue.fields) || {}; for (const k of Object.keys(f)) o[k] = dv(f[k]); return o; } if ('arrayValue' in v) return ((v.arrayValue && v.arrayValue.values) || []).map(dv); return null; };
const ev = v => { if (v === null || v === undefined) return { nullValue: null }; if (typeof v === 'string') return { stringValue: v }; if (typeof v === 'boolean') return { booleanValue: v }; if (typeof v === 'number') return Number.isInteger(v) ? { integerValue: String(v) } : { doubleValue: v }; if (Array.isArray(v)) return { arrayValue: { values: v.map(ev) } }; const fields = {}; for (const k of Object.keys(v)) if (v[k] !== undefined) fields[k] = ev(v[k]); return { mapValue: { fields } }; };
const toNumber = s => Number(String(s||'').replace(/[^\d.]/g, '')) || 0;
const clean = s => String(s == null ? '' : s).trim();
// Must stay the same as marketKey() in the app (src/data/logic.ts).
const keyOf = f => (Array.isArray(f.items) ? f.items : []).map(it => clean(it && it.name).toLowerCase()).filter(Boolean).join('|') + '#' + toNumber(clean(f.priceAfter) || clean(f.priceBefore));

const docs = $input.all().map(i => i.json).filter(j => j && j.document && j.document.name)
  .map(j => ({ name: j.document.name, f: dv({ mapValue: { fields: j.document.fields || {} } }) || {} }));
const due = docs.filter(d => {
  if (d.f.offer !== '' || d.f.appDeleted === true) return false;
  const names = (Array.isArray(d.f.items) ? d.f.items : []).map(it => clean(it && it.name)).filter(Boolean);
  if (!names.length) return false;
  const m = d.f.market;
  // A shop added, removed or switched off in the app checks the waiting offers again.
  return !m || m.key !== keyOf(d.f) || m.v !== MATCH_VERSION || (m.sk || FIRST_KEY) !== SHOPS_KEY || (Number(d.f.marketAsk) || 0) > (Number(m.checkedAt) || 0);
}).sort((a, b) => (Number(b.f.marketAsk) || 0) - (Number(a.f.marketAsk) || 0)).slice(0, MAX_OFFERS);
if (!due.length) return [];

// ---------- check them ----------
if (sd.matchVersion !== MATCH_VERSION || sd.shopsKey !== SHOPS_KEY) { sd.items = {}; sd.matchVersion = MATCH_VERSION; sd.shopsKey = SHOPS_KEY; }
sd.items = sd.items || {};
for (const k of Object.keys(sd.items)) if (Date.now() - sd.items[k].at > ITEM_CACHE) delete sd.items[k];
const writes = [], report = [];
for (const d of due) {
  if (Date.now() - START > BUDGET) break;
  const fresh = (Number(d.f.marketAsk) || 0) > ((d.f.market && Number(d.f.market.checkedAt)) || 0);
  const names = d.f.items.map(it => clean(it && it.name)).filter(Boolean);
  const items = [], shops = new Set();
  for (const name of names) {
    const ck = name.toLowerCase();
    let r = !fresh && sd.items[ck];
    if (!r) { r = { at: Date.now(), ...(await checkItem(name)) }; if (r.answered.length === SHOPS.length) sd.items[ck] = r; } // a shop that didn't answer is asked again next time
    r.answered.forEach(s => shops.add(s));
    const exact = r.exact.slice().sort((a, b) => (a.inStock === false) - (b.inStock === false) || a.price - b.price);
    items.push({ name, best: exact[0] || null, others: exact.slice(1), similar: [] });
  }
  const market = { checkedAt: Date.now(), v: MATCH_VERSION, key: keyOf(d.f), sk: SHOPS_KEY, items, shops: SHOPS.map(s => s[0]).filter(s => shops.has(s)) };
  if (!shops.size) market.error = 'No shop answered. It will try again later.';
  writes.push({ update: { name: d.name, fields: { market: ev(market) } }, updateMask: { fieldPaths: ['market'] }, currentDocument: { exists: true } });
  report.push({ post: d.name.split('/').pop(), key: market.key, found: items.filter(i => i.best).length + '/' + items.length, total: items.reduce((s, i) => s + (i.best ? i.best.price : 0), 0), shops: market.shops, items: items.map(i => i.name + ' -> ' + (i.best ? i.best.price + ' ' + i.best.shop : 'none') + ' [' + i.others.map(o => o.price + ' ' + o.shop + (o.inStock === false ? ' oos' : '')).join(', ') + ']') });
}
return writes.length ? [{ json: { writes, report, seconds: Math.round((Date.now() - START) / 1000) } }] : [];
