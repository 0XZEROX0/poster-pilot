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
