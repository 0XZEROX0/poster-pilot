// "What to remember" Code node: website rows whose lead was saved are not looked at again. A refused write (someone
// changed the lead at that moment) is left out, and the list's hash too, so the next run does it again.
const d = $('Decide leads').first().json;
const answer = d.save ? $input.first().json || {} : { status: [] };
const refused = new Set();
d.wrote.forEach((id, i) => { const s = (answer.status || [])[i]; if (!s || s.code) refused.add(id); });
const rows = d.remember.filter(r => !refused.has(r.leadId));
if (!refused.size) rows.push({ rowId: '_hash', sig: d.hash, leadId: '', person: '' });
return rows.map(json => ({ json }));
