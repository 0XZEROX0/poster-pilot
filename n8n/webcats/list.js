// "List" Code node of "Static OS - Website categories": the website's categories as web/categories { at, items: [{ id, name, parent }] }.
const text = s => String(s || '').replace(/&amp;/g, '&').replace(/&#0?39;|&#8217;/g, "'").replace(/&quot;/g, '"').trim();
const seen = new Set();
const items = $input.all().map(i => i.json).filter(c => c && c.id && c.name && !seen.has(c.id) && seen.add(c.id));
// A website that answers with nothing keeps the list as it was.
if (!items.length) return [];
return [{ json: { fields: { at: { timestampValue: new Date().toISOString() }, items: { arrayValue: { values: items.map(c => ({ mapValue: { fields: { id: { integerValue: String(c.id) }, name: { stringValue: text(c.name) }, parent: { integerValue: String(c.parent || 0) } } } })) } } } } }];
