// Posts store, last step: hands the result back to the calling workflow (rows for a read, the written
// columns for a write, the way the old Google Sheets step answered).
const a = $('Apply').all();
const w = a[0] && a[0].json && a[0].json._op === 'write' ? a[0].json : null;
if (w) return (w._echo || []).map(j => ({ json: j }));
// Read-only columns 'Layer 1'-'Layer 4': where the person put each product on a poster with more than one product
// (front / middle / back, empty = the poster decides). Items are put in their columns the same way as lib.js slotted().
const layers = {};
// Read-only columns 'Build parts' (JSON list of { slot, name, qty }) and 'Build hero' ('', case, mb, gpu): a PC build sent
// from Prices. The poster shows every part with a photo around the hero part, and all parts in the spec list.
// 'Part photos' (JSON { slot: link }): photo links chosen by hand in the app for a build's parts (post.partPhotos).
const builds = {};
// Read-only columns 'Redo ask' (JSON { note, at, by, byName }: the note typed in "Redo with instructions") and 'Poster tweaks'
// (JSON: the poster settings Claude made from it, written by the poster workflow). See n8n/poster/redo-note-*.js.
const redo = {};
// Read-only column 'Hand edit' (JSON { parts, n, fix, at, by, byName }: products moved by hand in the app's editor,
// post.hand). See n8n/poster/hand-edit-apply.js.
const hands = {};
// Read-only column 'Poster names' (JSON [{ for, name }]: the name a person typed for a product on its poster, post.posterNames).
// See n8n/poster/apply-fixed-layout.js.
const named = {};
const decv = v => {
  if (!v || typeof v !== 'object') return null;
  if ('stringValue' in v) return v.stringValue; if ('booleanValue' in v) return v.booleanValue;
  if ('integerValue' in v) return Number(v.integerValue); if ('doubleValue' in v) return Number(v.doubleValue);
  if ('timestampValue' in v) return v.timestampValue; if ('nullValue' in v) return null;
  if ('mapValue' in v) { const o = {}; const f = (v.mapValue && v.mapValue.fields) || {}; for (const k of Object.keys(f)) o[k] = decv(f[k]); return o; }
  if ('arrayValue' in v) return ((v.arrayValue && v.arrayValue.values) || []).map(decv);
  return null;
};
for (const g of $('Ask database').all()) {
  const d = g.json && (g.json.document || g.json.found);
  if (!d || !d.name) continue;
  const b = (((d.fields || {}).build || {}).mapValue || {}).fields;
  if (b) {
    const s = x => (x && 'stringValue' in x) ? String(x.stringValue) : '';
    const q = x => (x && ('integerValue' in x || 'doubleValue' in x)) ? Number(x.integerValue || x.doubleValue) : 1;
    const parts = (((b.parts || {}).arrayValue || {}).values || []).map(v => (v && v.mapValue && v.mapValue.fields) || null).filter(Boolean)
      .map(f => ({ slot: s(f.slot), name: s(f.name).replace(/\s+/g, ' ').trim(), qty: q(f.qty) || 1 })).filter(p => p.name).slice(0, 20);
    const pp = (((d.fields || {}).partPhotos || {}).mapValue || {}).fields || {};
    const photos = {};
    for (const k of Object.keys(pp)) { const v = s(pp[k]).trim(); if (v) photos[k] = v; }
    if (parts.length) builds[d.name.split('/').pop()] = { parts: JSON.stringify(parts), hero: ['case', 'mb', 'gpu'].includes(s(b.hero)) ? s(b.hero) : '', photos: JSON.stringify(photos) };
  }
  {
    const ra = decv((d.fields || {}).redoAsk), tw = decv((d.fields || {}).tweaks);
    if (ra || tw) redo[d.name.split('/').pop()] = { ask: ra && typeof ra === 'object' ? JSON.stringify(ra) : '', tw: tw && typeof tw === 'object' ? JSON.stringify(tw) : '' };
  }
  {
    const hd = decv((d.fields || {}).hand);
    if (hd && typeof hd === 'object') hands[d.name.split('/').pop()] = JSON.stringify(hd);
    const pn = decv((d.fields || {}).posterNames);
    if (Array.isArray(pn) && pn.length) named[d.name.split('/').pop()] = JSON.stringify(pn);
  }
  const list = ((((d.fields || {}).items || {}).arrayValue || {}).values || []).map(v => (v && v.mapValue && v.mapValue.fields) || null).filter(Boolean);
  const val = (f, k) => { const x = f[k] || {}; return 'stringValue' in x ? x.stringValue : ('integerValue' in x ? Number(x.integerValue) : ('doubleValue' in x ? Number(x.doubleValue) : null)); };
  const out = [null, null, null, null];
  for (const f of list) { const s = Number(val(f, 'slot')); if (s >= 1 && s <= 4 && !out[s - 1]) out[s - 1] = f; }
  for (const f of list) { if (out.includes(f)) continue; const free = out.indexOf(null); if (free >= 0) out[free] = f; }
  layers[d.name.split('/').pop()] = out.map(f => { const v = String((f && val(f, 'layer')) || '').trim().toLowerCase(); return ['front', 'middle', 'back'].includes(v) ? v : ''; });
}
return a.map(i => {
  const id = i.json && i.json.row_number;
  const ly = layers[id], bd = builds[id], rd = redo[id], hd = hands[id], pn = named[id];
  if (!ly && !bd && !rd && !hd && !pn) return { json: i.json };
  return { json: { ...i.json, ...(ly ? { 'Layer 1': ly[0], 'Layer 2': ly[1], 'Layer 3': ly[2], 'Layer 4': ly[3] } : {}), ...(bd ? { 'Build parts': bd.parts, 'Build hero': bd.hero, 'Part photos': bd.photos } : {}), ...(rd ? { 'Redo ask': rd.ask, 'Poster tweaks': rd.tw } : {}), ...(hd ? { 'Hand edit': hd } : {}), ...(pn ? { 'Poster names': pn } : {}) } };
});
