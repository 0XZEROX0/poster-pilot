// "WhatsApp column (read)" in the Posts store, after "Answer (nothing saved)": adds the read-only column 'WhatsApp button'
// (post.waButton, 'yes' or '') to each post's row.
const on = new Set();
for (const g of $('Ask database').all()) {
  const d = g.json && (g.json.document || g.json.found);
  if (d && d.name && ((d.fields || {}).waButton || {}).stringValue === 'yes') on.add(d.name.split('/').pop());
}
return $input.all().map(i => (i.json && i.json.row_number ? { json: { ...i.json, 'WhatsApp button': on.has(String(i.json.row_number)) ? 'yes' : '' } } : { json: i.json }));
