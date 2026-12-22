const rows = $('Read Posts Sheet (Captions)').all().map(i => i.json);
const clean = v => (v === undefined || v === null) ? '' : String(v).trim();
const tpls = {};
for (const t of $input.all().map(i => i.json)) {
  const k = clean(t['Template']).toLowerCase();
  if (k && clean(t['Caption text'])) tpls[k] = String(t['Caption text']);
}
if (!tpls['default']) tpls['default'] = '🔵 {name}\n🟠 {price} EGP\nwww.static-eg.com 🌐';
const norm = s => clean(s).replace(/\s+/g, ' ');
// The products a caption lists, one per line with blue and orange balls in turn (2026-12-22, from the user: every part of a PC
// build, no plus signs). A PC build's full list is in 'Build parts' (the Item columns hold at most its first 3). Versions of
// one product share one name (column Variants), so they are not a list. Same rule as captionLines in src/data/logic.ts.
const captionLines = r => {
  if (clean(r['Variants'])) return [];
  const items = [r['Item 1'], r['Item 2'], r['Item 3'], r['Item 4']].map(clean).filter(Boolean);
  let parts = [];
  try { parts = JSON.parse(clean(r['Build parts']) || '[]'); } catch (e) {}
  parts = (Array.isArray(parts) ? parts : []).filter(p => p && clean(p.name)).map(p => (Number(p.qty) > 1 ? Number(p.qty) + 'x ' : '') + clean(p.name));
  return parts.length > items.length ? parts : items;
};
// `lead` = the template's text before {name}: its ball is the first one.
const ballList = (list, lead) => {
  const orange = lead.includes('🟠');
  const has = orange || lead.includes('🔵');
  return list.map((n, i) => (i === 0 && has ? n : ((i % 2 === 1) !== orange ? '🟠' : '🔵') + ' ' + n)).join('\n');
};
const fill = (tpl, vals, list = []) => {
  const out = [];
  for (const line of String(tpl).replace(/\r/g, '').split('\n')) {
    let drop = false;
    const l = line.replace(/\{(\w+)\}/g, (m, k, at) => { if (!(k in vals)) return m; if (!vals[k]) drop = true; return k === 'name' && list.length > 1 ? ballList(list, line.slice(0, at)) : vals[k]; });
    if (!drop) out.push(l);
  }
  return out.join('\n').trim();
};
// A caption "was written by this workflow" when it has the shape of one of the templates (any name, any price).
const shapes = [];
for (const t of Object.values(tpls)) {
  for (const v of [t, t.split('\n').filter(l => l.indexOf('{before}') < 0).join('\n')]) {
    const parts = norm(v).split(/\{\w+\}/).map(p => p.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
    shapes.push(new RegExp('^' + parts.join('[\\s\\S]*?') + '$'));
  }
}
const isAuto = c => !!c && shapes.some(re => re.test(norm(c)));
// {name}: one product per line (captionLines). `old`: the way it was before 2026-12-22, the items joined with ' + '. For versions of one product the shared name and the versions (column Variants).
const wantCaption = (r, old) => {
  const items = [r['Item 1'], r['Item 2'], r['Item 3'], r['Item 4']].map(clean).filter(Boolean);
  const price = clean(r['Price after']) || clean(r['Price before']);
  if (!items.length || !price) return '';
  const before = clean(r['Price after']) && clean(r['Price before']) && clean(r['Price before']) !== clean(r['Price after']) ? clean(r['Price before']) : '';
  const cats = [r['Category 1'], r['Category 2'], r['Category 3']].map(clean).filter(Boolean);
  const vals = { name: clean(r['Variants']) || items.join(' + '), price, before, category: cats.join(' + '), company: clean(r['Company']), details: clean(r['Details']) };
  const want = clean(r['Caption style']).toLowerCase();
  return fill(tpls[tpls[want] ? want : 'default'], vals, old ? [] : captionLines(r));
};

const res = [];
for (const r of rows) {
  if (clean(r['Scheduled for'])) continue;
  if (clean(r['Feedback']).toLowerCase() === 'ignore') continue;
  const caption = wantCaption(r);
  if (!caption) continue;
  const cur = clean(r['Caption']);
  if (cur && (norm(cur) === norm(caption) || !isAuto(cur))) continue;
  res.push({ json: { row_number: r.row_number, caption } });
}
return res.slice(0, 40);
