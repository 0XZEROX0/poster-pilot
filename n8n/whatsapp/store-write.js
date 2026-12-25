// "WhatsApp column (write)" in the Posts store, between "Anything to save?" and "Save to database": the column 'WhatsApp sent'
// (what Facebook did with the button: 'yes', 'refused' or '') goes into the post's `ex.waSent`. All other writes pass unchanged.
const j = $input.first().json;
for (const row of j._echo || []) {
  if (!('WhatsApp sent' in row)) continue;
  const w = (j._writes || []).find(x => x.update && x.updateMask && x.update.name.endsWith('/posts/' + row.row_number));
  if (!w) continue;
  const f = w.update.fields;
  const mask = w.updateMask.fieldPaths;
  const had = !!(f.ex && f.ex.mapValue);
  if (!had && !row['WhatsApp sent']) continue;
  if (!had) { f.ex = { mapValue: { fields: {} } }; mask.push('ex.waSent'); }
  f.ex.mapValue.fields = { ...(f.ex.mapValue.fields || {}), waSent: { stringValue: String(row['WhatsApp sent']) } };
}
return [{ json: j }];
