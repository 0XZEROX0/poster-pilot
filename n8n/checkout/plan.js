// "What changed" Code node: compares the website's Checkout follow-up list with what this workflow already handled
// (data table "Static OS - checkout leads", one row per website row, plus '_hash' = the last list fully handled).
// Nothing changed: the run stops here and the app's database is not read at all.
const web = $('Read the website list').first().json || {};
if (web.same === true) return [];
if (!Array.isArray(web.open) || !Array.isArray(web.ordered)) throw new Error('The website did not answer with its Checkout follow-up list');
const known = new Map();
for (const i of $('What we know').all()) if (i.json && i.json.rowId) known.set(String(i.json.rowId), i.json);
// The same customer on another visit: the last ten digits of the phone, else the email.
const personOf = r => String(r.phone_key || '').trim() || String(r.email || '').trim().toLowerCase();
const leadOf = new Map();
for (const k of known.values()) if (k.person && k.leadId) {
  const had = leadOf.get(k.person);
  if (!had || Number(k.rowId) > had.row) leadOf.set(k.person, { row: Number(k.rowId), leadId: k.leadId });
}
const jobs = [];
for (const r of web.open) {
  const rowId = String(r.id), sig = String(r.last_seen), k = known.get(rowId);
  if (k && k.sig === sig) continue;
  const person = personOf(r);
  const own = k && k.leadId ? k.leadId : '';
  const leadId = own || (person && leadOf.has(person) ? leadOf.get(person).leadId : `C${rowId}`);
  if (person) leadOf.set(person, { row: Number(rowId), leadId });
  jobs.push({ kind: 'left', rowId, sig, person, leadId, own: Boolean(own), row: r });
}
for (const r of web.ordered) {
  const rowId = String(r.id), sig = `order ${r.order_id}`, k = known.get(rowId);
  // Ordered before we ever saw them: never a lead.
  if (!k || !k.leadId || k.sig === sig) continue;
  jobs.push({ kind: 'ordered', rowId, sig, person: k.person || '', leadId: k.leadId, own: true, orderId: Number(r.order_id) });
}
const BASE = 'projects/poster-pilot-8d35e/databases/(default)/documents/checkoutLeads/';
const ids = [...new Set(jobs.flatMap(j => [j.leadId, ...(j.kind === 'left' ? [`C${j.rowId}`] : [])]))];
return [{ json: { hash: web.hash, jobs, docs: (ids.length ? ids : ['none']).map(id => BASE + id) } }];
