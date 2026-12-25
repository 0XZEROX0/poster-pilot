// "Names from the phone" Code node: the contacts saved on the phone (smb_app_state_sync), sent once after connecting and
// when one changes. Old chats come without a name, so the names are kept in inboxNames/w_{number}, 400 a save.
const BASE = 'projects/poster-pilot-8d35e/databases/(default)/documents/';
const body = $input.first().json.body || {};
const names = new Map();
if (body.object === 'whatsapp_business_account') for (const e of body.entry || []) for (const c of e.changes || []) {
  if (c.field !== 'smb_app_state_sync') continue;
  for (const s of (c.value && c.value.state_sync) || []) {
    const p = s.contact || {};
    const number = String(p.phone_number || '').replace(/\D/g, '');
    const name = String(p.full_name || p.first_name || '').trim().slice(0, 200);
    if (s.type === 'contact' && s.action !== 'remove' && /^\d{8,15}$/.test(number) && name) names.set(number, name);
  }
}
const all = [...names], out = [];
for (let i = 0; i < all.length; i += 400) {
  const part = all.slice(i, i + 400);
  out.push({ json: {
    names: Object.fromEntries(part),
    writes: part.map(([n, name]) => ({ update: { name: `${BASE}inboxNames/w_${n}`, fields: { name: { stringValue: name } } } })),
    docs: part.map(([n]) => `${BASE}inbox/w_${n}`),
  } });
}
return out;
