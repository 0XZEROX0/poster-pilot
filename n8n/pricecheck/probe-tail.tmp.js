
// ---- probe: detect each site, then look up a few products ----
const TRY = [
  { id: 't1', name: 'Compumarts(auto)', url: 'https://www.compumarts.com' },
  { id: 't2', name: 'Elnekhely(auto)', url: 'https://www.elnekhelytechnology.com' },
  { id: 't3', name: 'Recovery(auto)', url: 'https://recoverytrading.org' },
  { id: 't4', name: 'Puzzle(auto)', url: 'https://www.puzzle-technology.com' },
  { id: 't5', name: 'Sigma(auto)', url: 'https://sigma-computer.com' },
  { id: 't6', name: '2B', url: 'https://2b.com.eg' },
  { id: 't7', name: 'BTech', url: 'https://btech.com' },
];
const only = $input.first().json.only;
const SAMPLES = ['AMD Ryzen 5 7600X Tray', 'WD Blue SN5000 NVMe 1TB Gen4', 'ASUS Dual RTX 5060 OC Edition 8GB'];
const out = [];
for (const s of TRY.filter(s => !only || only.includes(s.id))) {
  const t0 = Date.now();
  const test = await testShop(s, SAMPLES);
  out.push({ json: { shop: s.name, secs: Math.round((Date.now()-t0)/1000), kind: test.kind, found: test.found + '/' + test.tried, note: test.note, hits: test.hits.map(h => h.price + ' ' + h.title) } });
}
return out;
