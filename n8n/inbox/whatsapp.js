// "WhatsApp messages" Code node: a call from Meta (through the provider) with new messages, our own answers from the phone
// app (smb_message_echoes) or old chats (history, sent once after connecting). WhatsApp messages cannot be read again
// later, so here the message itself comes from the call. The address is secret, and only our own numbers are taken.
const OWN = ['201223311744', '201289488111', '201272222829'];
const BASE = 'projects/poster-pilot-8d35e/databases/(default)/documents/';
const body = $input.first().json.body || {};
if (body.object !== 'whatsapp_business_account') return [];
const digits = s => String(s || '').replace(/\D/g, '');
const chats = new Map();
const iso = s => new Date(Number(s) * 1000).toISOString();

// The words of a message, and its photo or file. Null: nothing to show (a reaction, an edit, a deleted message).
function read(m) {
  const o = m[m.type] || {};
  const file = (mime_type, name) => ({ message: o.caption || '', attachments: { data: [{ mime_type: o.mime_type || mime_type, name: o.filename || name || '', media: o.id || '' }] } });
  switch (m.type) {
    case 'text': return { message: o.body };
    case 'image': case 'sticker': return file('image/jpeg');
    case 'video': return file('video/mp4');
    case 'audio': case 'voice': return file('audio/ogg');
    case 'document': return file('application/octet-stream');
    case 'media_placeholder': return { message: '', placeholder: true, attachments: { data: [{ mime_type: '', name: '' }] } };
    case 'button': return { message: o.text };
    case 'interactive': { const r = o.button_reply || o.list_reply || o.nfm_reply || {}; return { message: r.title || r.body || (o.body && o.body.text) || '' }; }
    case 'template': return { message: o.name || '' };
    case 'location': return { message: [o.name, o.address].filter(Boolean).join(', '), shares: { data: [{ link: `https://maps.google.com/?q=${Number(o.latitude)},${Number(o.longitude)}`, name: o.name || '' }] } };
    case 'contacts': return { message: (Array.isArray(m.contacts) ? m.contacts : []).map(c => [c.name && c.name.formatted_name, ...(c.phones || []).map(p => p.phone)].filter(Boolean).join(' ')).join('\n') };
    case 'order': return { message: [o.text, ...(o.product_items || []).map(p => `${p.quantity} x ${p.product_retailer_id}`)].filter(Boolean).join('\n') };
    default: return null;
  }
}

function add(person, name, m, out, chunk) {
  const id = String(person || '');
  if (!/^[\w.-]{5,80}$/.test(id) || OWN.includes(id) || !m || !m.id || !Number(m.timestamp)) return;
  const got = read(m);
  if (!got) return;
  const phone = /^\d{8,15}$/.test(id);
  const doc = `${BASE}inbox/w_${id}`;
  const x = chats.get(doc) || { doc, platform: 'whatsapp', who: { id, name: '' }, ad: null, link: phone ? `https://wa.me/${id}` : '', chunk: chunk || '', conv: { id: `w_${id}`, updated_time: '', messages: { data: [] } } };
  if (name) x.who.name = name;
  x.conv.messages.data.push({ ...got, id: m.id, created_time: iso(m.timestamp), from: { id: out ? 'us' : id } });
  const r = m.referral;
  if (!out && r && r.source_id) x.ad = { id: String(r.source_id).slice(0, 40), title: String(r.headline || r.body || '').slice(0, 300), photo: String(r.image_url || r.thumbnail_url || '').slice(0, 1500), post: '', ref: String(r.source_url || '').slice(0, 200), at: Number(m.timestamp) * 1000 };
  chats.set(doc, x);
}

for (const e of body.entry || []) for (const c of e.changes || []) {
  const v = c.value || {};
  const own = digits(v.metadata && v.metadata.display_phone_number);
  if (!['messages', 'smb_message_echoes', 'history'].includes(c.field)) continue;
  // Stops loudly: the System health page tells it, and the call stays in this run, so nothing is lost for good.
  if (!OWN.includes(own)) throw new Error(`WhatsApp messages came for a number that is not on our list: ${own || 'none'}`);
  const names = new Map();
  for (const p of v.contacts || []) for (const k of [p.wa_id, p.user_id]) if (k) names.set(String(k), (p.profile && p.profile.name) || '');
  const byUser = new Map((v.contacts || []).filter(p => p.user_id && p.wa_id).map(p => [String(p.user_id), String(p.wa_id)]));
  // "messages" also carries the photos of old chats, sent after the history itself: then "from" can be us.
  for (const m of v.messages || []) {
    const out = digits(m.from) === own;
    const who = out ? m.to || m.to_user_id : m.from || byUser.get(m.from_user_id) || m.from_user_id;
    add(who, out ? '' : names.get(String(who)) || names.get(String(m.from_user_id)), m, out, c.field === 'history' ? `media-${String(m.id).replace(/\W/g, '').slice(-24)}` : '');
  }
  for (const m of v.message_echoes || []) add(m.to || m.to_user_id, '', m, true);
  for (const h of Array.isArray(v.history) ? v.history : []) {
    const at = h.metadata || {};
    for (const th of h.threads || []) {
      const who = th.id || (th.context && (th.context.wa_id || th.context.user_id));
      for (const m of th.messages || []) add(who, '', m, m.from ? digits(m.from) === own : Boolean(m.to), `${at.phase || 0}-${at.chunk_order || 0}`);
    }
  }
}
return chats.size ? [{ json: { list: [...chats.values()], tries: 0 } }] : [];
