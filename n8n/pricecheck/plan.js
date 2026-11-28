// "Plan" Code node of Static OS - Price list competitor check: which price list products to look up at the shops.
// Input: the prices collection (one document per category). Output: one item per product to check.
// - Asked in the app (Check again): products whose mktAsk is newer than their last check (mkt.at).
// - The daily run (12:00 Cairo) and Run Now: every shown product that has a website price and was not checked in
//   the last 6 hours, plus anything asked.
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
return limit > 0 ? out.slice(0, limit) : out;
