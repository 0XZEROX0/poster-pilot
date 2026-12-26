// When product prices changed: Price before and Company of every post that is not published yet are
// worked out again, the way the sheet's formulas did. The scheduler then notices a changed price, as before.
const plan = $('Plan lists').first().json;
const products = plan.products || [];
// The product list as it was before this change (read before it is saved again).
const oldList = $('Read lists').all().map(i => i.json).find(j => j && j.found && /\/catalog\/products$/.test(j.found.name));
const oldProducts = oldList ? (docOf(oldList.found).f.items || []) : [];
const writes = [...plan.writes];
for (const j of $('Read open posts').all().map(i => i.json)) {
  if (!j || !j.document) continue;
  const d = docOf(j.document);
  if (d.f.appNew === true || d.f.appDeleted === true) continue;
  const p = pricesFrom(d.f.items, products, d.f.variants === true);
  // The sheet could not price an item whose name in the price list has extra spaces ('Check item'); the engine can.
  // A post that already has its poster keeps 'Check item', so it is not sent back for a redo just because of that.
  if (clean(d.f.priceBefore) === 'Check item' && /\/d\//.test(str(d.f.posterUrl)) && p.priceBefore !== 'Check item') { p.priceBefore = 'Check item'; }
  // A Price before typed by a person stays: marked by 'Plan app changes', or (typed before that mark existed) a number
  // that is not what the old price list gave.
  const was = pricesFrom(d.f.items, oldProducts, d.f.variants === true).priceBefore;
  const typed = isNum(d.f.priceBefore) && (d.f.ownBefore === true || (oldProducts.length > 0 && !(isNum(was) && toNum(was) === toNum(d.f.priceBefore))));
  if (typed) p.priceBefore = clean(d.f.priceBefore);
  if (p.priceBefore === clean(d.f.priceBefore) && p.company === clean(d.f.company)) continue;
  writes.push({ update: { name: d.name, fields: fieldsOf(p) }, updateMask: { fieldPaths: ['priceBefore', 'company'] }, currentDocument: { updateTime: d.updateTime } });
}
return [{ json: { writes } }];
