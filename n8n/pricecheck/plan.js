// "Plan" Code node of Static OS - Price list competitor check: which price list products to look up at the shops.
// Input: the prices collection (one document per category). Output: one item per product to check.
// - Asked in the app (Check again): products whose mktAsk is newer than their last check (mkt.at).
// - The daily run (12:00 Cairo) and Run Now: every shown product that has a website price and was not checked in
//   the last 6 hours, plus anything asked.
// - A shop added or tested in the app (catalog/shops, testAsk newer than its last test): one test item per shop, with
//   three of our products to look up there (ones most shops sell, from different categories).
// Settings.limit > 0 checks only that many (for tests). Settings.matchVersion: raise it when the matching rules change.
const S = $('Settings').first().json;
let fromApp = false;
try { fromApp = $('When app asks').isExecuted; } catch (e) {}
const dv = v => { if (!v || typeof v !== 'object') return null; if ('stringValue' in v) return v.stringValue; if ('booleanValue' in v) return v.booleanValue; if ('integerValue' in v) return Number(v.integerValue); if ('doubleValue' in v) return Number(v.doubleValue); if ('timestampValue' in v) return Date.parse(v.timestampValue); if ('nullValue' in v) return null; if ('mapValue' in v) { const o = {}; const f = (v.mapValue && v.mapValue.fields) || {}; for (const k of Object.keys(f)) o[k] = dv(f[k]); return o; } if ('arrayValue' in v) return ((v.arrayValue && v.arrayValue.values) || []).map(dv); return null; };
const n = v => (typeof v === 'number' && v > 0 ? v : null);
// The price a customer pays on the website: Price after when it is a real sale, else Price before; the website's own
// numbers when the price list has none. Must stay the same as webPrice() in the app (src/data/priceMarket.ts).
const webPrice = it => {
  const w = it.web || {};
  const before = n(it.online) || (w.ok ? n(w.price) : null);
  const after = n(it.onlineSale) || (w.ok && !n(it.online) ? n(w.sale) : null);
  return after && (!before || after < before) ? after : before;
};
const docs = ($input.first().json.documents || []).filter(d => !/\/_meta$/.test(d.name));
const NOW = Date.now(), FRESH = 6 * 3600 * 1000;
const out = [];
docs.forEach((d, ci) => {
  const f = dv({ mapValue: { fields: d.fields || {} } }) || {};
  const order = typeof f.order === 'number' ? f.order : 99;
  for (const [pid, it] of Object.entries(f.items || {})) {
    if (!it || typeof it !== 'object' || !String(it.name || '').trim()) continue;
    const m = it.mkt || {};
    const at = Number(m.at) || 0, ask = Number(it.mktAsk) || 0;
    const asked = ask > at;
    // A product checked with older matching rules (Settings.matchVersion) is checked again at the next run.
    const daily = !fromApp && !it.hidden && webPrice(it) && (NOW - at > FRESH || m.name !== it.name || (Number(m.v) || 0) !== (Number(S.matchVersion) || 0));
    if (!asked && !daily) continue;
    out.push({ json: { doc: d.name, cat: d.name.split('/').pop(), pid, name: String(it.name).trim(), ours: webPrice(it), ask: asked ? ask : 0, order, n: typeof it.n === 'number' ? it.n : 9999 } });
  }
});
out.sort((a, b) => b.json.ask - a.json.ask || a.json.order - b.json.order || a.json.n - b.json.n);
const limit = Number(S.limit) || 0;
const picked = limit > 0 ? out.slice(0, limit) : out;

// Shops to test: the sample products are ones found at the most shops last time, one per category.
const shopDoc = $('Read shop list').first().json;
const sf = (shopDoc && shopDoc.fields && shopDoc.fields.shops && shopDoc.fields.shops.mapValue && shopDoc.fields.shops.mapValue.fields) || {};
const toTest = Object.entries(sf).map(([id, v]) => ({ id, f: dv(v) || {} })).filter(x => (Number(x.f.testAsk) || 0) > (Number(x.f.test && x.f.test.at) || 0));
if (toTest.length) {
  const best = {};
  docs.forEach(d => {
    const f = dv({ mapValue: { fields: d.fields || {} } }) || {};
    for (const it of Object.values(f.items || {})) {
      if (!it || it.hidden || !String(it.name || '').trim() || !webPrice(it)) continue;
      const n = ((it.mkt && it.mkt.hits) || []).length, c = best[d.name];
      if (!c || n > c.n) best[d.name] = { n, name: String(it.name).trim() };
    }
  });
  const samples = Object.values(best).sort((a, b) => b.n - a.n).slice(0, 3).map(x => x.name);
  for (const x of toTest) picked.unshift({ json: { test: true, shop: x.id, doc: shopDoc.name, samples } });
}
return picked;
