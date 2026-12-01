// App engine, every hour: the product list from the app's price list (style names: see engine-styles-*.js, every 5 minutes)
// and a heartbeat so the app can show that the engine is alive.
// Only what changed is written. If the price list suddenly has far fewer products (a read problem), it is
// not used.
const PROJECT = 'poster-pilot-8d35e';
const DB = 'projects/' + PROJECT + '/databases/(default)/documents';
// Since 2026-11-14 the price list lives in the app (prices/{category}, edited on the Prices page); the sheet is
// no longer read. The product list the rest of the engine uses (catalog/products) is made from it with the
// sheet's tab names as categories and the "alone" price, exactly as the sheet columns gave them before.
// The accessory categories split out of Accessories on 2026-11-14 still count as 'Acc', so posts keep matching.
// A category made in the app uses its first name (tab), so renaming it on the Prices page does not unlink offers.
const TAB_OF = { mb: 'MB', cpu: 'CPU', vga: 'VGA', ssd: 'SSD', ram: 'RAM', cooler: 'Cooler', fans: 'Case Fans', psu: 'PSU', monitor: 'Monitor', case: 'Case', acc: 'Acc', keyboard: 'Acc', mouse: 'Acc', pad: 'Acc', gamepad: 'Acc', stand: 'Acc', speaker: 'Acc', headset: 'Acc', laptop: 'Laptop', accfan: 'ACC FAN', paste: 'Thermalpaste' };
const ORDER = Object.keys(TAB_OF);
const cats = (($('Read price list').first().json.documents) || []).map(docOf).filter(d => d.id !== '_meta');
cats.sort((a, b) => (ORDER.indexOf(a.id) + 1 || 99) - (ORDER.indexOf(b.id) + 1 || 99));
const products = [];
// A PC build or bundle (kind + parts) is priced here at what its parts cost alone today, so its offer's Price before
// is that sum and its own fixed price is the Price after (as the app's Send to Designer fills them in).
const num = v => (v === null || v === undefined || v === '' || !isFinite(Number(v))) ? null : Number(v);
const itemsOf = c => (c && c.f.items && typeof c.f.items === 'object') ? c.f.items : {};
const partsNow = parts => (Array.isArray(parts) ? parts : []).reduce((sum, p) => {
  if (!p || typeof p !== 'object') return sum;
  const cur = itemsOf(cats.find(c => c.id === clean(p.cat)))[clean(p.pid)];
  const one = cur ? (num(cur.alone) ?? num(cur.in) ?? 0) : (num(p.alone) ?? num(p.in) ?? 0);
  return sum + one * (Number(p.qty) || 1);
}, 0);
for (const c of cats) {
  const items = Object.values(itemsOf(c)).filter(it => it && clean(it.name));
  items.sort((a, b) => (Number(a.n) || 1e9) - (Number(b.n) || 1e9));
  for (const it of items) {
    const set = (it.kind === 'build' || it.kind === 'bundle') ? partsNow(it.parts) : 0;
    const price = set > 0 ? set : num(it.alone);
    products.push({ category: TAB_OF[c.id] || clean(c.f.tab) || clean(c.f.name) || c.id, name: clean(it.name), price: price === null ? '' : price.toLocaleString('en-US'), company: clean(it.company) });
  }
}
const priced = products.filter(p => isNum(p.price)).length;
const have = {};
for (const j of $('Read lists').all().map(i => i.json)) if (j && j.found) { const d = docOf(j.found); have[d.id] = d.f; }
const oldProducts = (have.products && have.products.items) || [];
const writes = []; const notes = [];
let pricesChanged = false;
if (products.length && products.length >= oldProducts.length * 0.5 && priced >= products.length * 0.6) {
  if (JSON.stringify(products) !== JSON.stringify(oldProducts)) { writes.push({ update: { name: DB + '/catalog/products', fields: fieldsOf({ items: products }) } }); pricesChanged = true; }
} else notes.push('price list skipped: ' + products.length + ' products, ' + priced + ' with a price (had ' + oldProducts.length + ')');
writes.push({ update: { name: DB + '/status/engine', fields: fieldsOf({ lastSync: Date.now(), note: 'App engine: ' + products.length + ' products' }) } });
return [{ json: { writes, pricesChanged, products, notes } }];
