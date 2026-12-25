// "Add the new messages" Code node: puts what Meta sent together with what is already saved on inbox/{chat}
// (src/data/inbox.ts) and answers one save per chat. The engine never touches what the team adds (tags, notes, seen,
// lead). A chat changed in the same moment is refused and done again by the next check.
const dv = v => { if (!v || typeof v !== 'object') return null; if ('stringValue' in v) return v.stringValue; if ('booleanValue' in v) return v.booleanValue; if ('integerValue' in v) return Number(v.integerValue); if ('doubleValue' in v) return Number(v.doubleValue); if ('timestampValue' in v) return Date.parse(v.timestampValue); if ('mapValue' in v) { const o = {}; const f = (v.mapValue && v.mapValue.fields) || {}; for (const k of Object.keys(f)) o[k] = dv(f[k]); return o; } if ('arrayValue' in v) return ((v.arrayValue && v.arrayValue.values) || []).map(dv); return null; };
const ev = v => { if (v === null || v === undefined) return { nullValue: null }; if (typeof v === 'string') return { stringValue: v }; if (typeof v === 'boolean') return { booleanValue: v }; if (typeof v === 'number') return Number.isInteger(v) ? { integerValue: String(v) } : { doubleValue: v }; if (Array.isArray(v)) return { arrayValue: { values: v.map(ev) } }; const fields = {}; for (const k of Object.keys(v)) if (v[k] !== undefined) fields[k] = ev(v[k]); return { mapValue: { fields } }; };
const KEEP = 200, MOVE_TO = 100, OLD_PAGE = 200, OLD_DAYS = 2;
const now = Date.now();
const cut = (s, n) => String(s === null || s === undefined ? '' : s).slice(0, n);
const have = new Map();
for (const i of $input.all()) if (i.json && i.json.found) have.set(i.json.found.name, { d: dv({ mapValue: { fields: i.json.found.fields || {} } }), t: i.json.found.updateTime });

const link = u => (/^https:\/\//.test(u || '') ? cut(u, 1500) : '');
function filesOf(m) {
  const out = [];
  for (const a of (m.attachments && m.attachments.data) || []) {
    const mime = String(a.mime_type || '');
    const kind = a.image_data || mime.startsWith('image/') ? 'image' : a.video_data || mime.startsWith('video/') ? 'video' : mime.startsWith('audio/') ? 'audio' : 'file';
    out.push({ k: kind, u: link((a.image_data && a.image_data.url) || (a.video_data && a.video_data.url) || a.file_url), n: cut(a.name, 200), ...(a.media ? { i: cut(a.media, 100) } : {}) });
  }
  if (m.sticker) out.push({ k: 'image', u: link(m.sticker), n: '' });
  for (const s of (m.shares && m.shares.data) || []) if (link(s.link)) out.push({ k: 'link', u: link(s.link), n: cut(s.name, 200) });
  return out.slice(0, 10);
}
const LABEL = { image: 'Photo', video: 'Video', audio: 'Voice message', file: 'File', link: 'Link' };
const textOf = m => cut(m.t.replace(/\s+/g, ' ').trim() || (m.files.length ? `[${LABEL[m.files[0].k]}]` : ''), 200);

// The name saved on the phone, for a WhatsApp chat that came without one.
const savedName = x => { const n = have.get(x.doc.replace('/inbox/', '/inboxNames/')); return n ? n.d.name : ''; };

const out = [];
for (const x of $('Which chats changed').first().json.list) {
  const was = have.get(x.doc);
  const d = was ? was.d : {};
  const msgs = new Map((d.msgs || []).map(m => [m.id, m]));
  const late = [];
  let better = 0;
  for (const m of (x.conv.messages && x.conv.messages.data) || []) {
    const at = Date.parse(m.created_time);
    if (!m.id || !at) continue;
    const msg = { id: cut(m.id, 300), at, out: String(m.from && m.from.id) !== String(x.who.id), t: cut(m.message, 4000), files: filesOf(m), ...(m.placeholder ? { ph: true } : {}) };
    // Messages already moved to the older pages are not added a second time. WhatsApp sends old chats from new to old
    // (x.chunk), so there an older message is new to us and gets a page of its own.
    if (at <= (d.oldUntil || 0)) { if (x.chunk) late.push(msg); continue; }
    // The first saved copy stays: Meta no longer tells the details of older messages. Only an empty place kept for a
    // photo (WhatsApp) is filled in when the photo comes.
    const old = msgs.get(m.id);
    if (old && (!old.ph || msg.ph)) continue;
    if (old) better++;
    msgs.set(m.id, msg);
  }
  let list = [...msgs.values()].sort((a, b) => a.at - b.at);
  const added = list.length - (d.msgs || []).length;
  if (!list.length || (was && !added && !better && !late.length && !x.ad)) { out.push({ json: { convId: x.conv.id, updated: x.conv.updated_time, skip: true } }); continue; }
  const writes = [];
  const page = (all, mark) => { for (let i = 0; i < all.length; i += OLD_PAGE) { const part = all.slice(i, i + OLD_PAGE); writes.push({ update: { name: `${x.doc}/old/${part[0].at}${mark}`, fields: { at: ev(part[0].at), msgs: ev(part) } } }); } };
  if (late.length) page(late.sort((a, b) => a.at - b.at), `_${x.chunk}`);
  let oldUntil = d.oldUntil || 0;
  if (list.length > KEEP) {
    const old = list.slice(0, -MOVE_TO);
    list = list.slice(-MOVE_TO);
    oldUntil = old[old.length - 1].at;
    page(old, '');
  }
  const last = list[list.length - 1];
  const theirs = list.filter(m => !m.out);
  const fields = {
    platform: x.platform, personId: String(x.who.id), convId: cut(x.conv.id, 300),
    name: cut(x.who.name || x.who.username || d.name || savedName(x), 200), username: cut(x.who.username || d.username, 200),
    link: x.link ? x.link : x.platform === 'instagram' ? (x.who.username ? `https://ig.me/m/${encodeURIComponent(x.who.username)}` : '') : /^\//.test(x.conv.link || '') ? `https://www.facebook.com${cut(x.conv.link, 400)}` : d.link || '',
    msgs: list, oldUntil, lastAt: last.at, lastOut: last.out, lastText: textOf(last),
    inAt: theirs.length ? theirs[theirs.length - 1].at : d.inAt || 0, updatedAt: now,
    ...(x.ad ? { ad: x.ad } : {}),
  };
  if (!was) {
    // Old chats that come in with the import do not all show as unread.
    const read = last.out || last.at < now - OLD_DAYS * 86400000;
    Object.assign(fields, { seenAt: read ? now : 0, tags: [], notes: [], leadId: '', ad: x.ad || null });
  }
  const f = {};
  for (const k of Object.keys(fields)) f[k] = ev(fields[k]);
  writes.unshift({ update: { name: x.doc, fields: f }, ...(was ? { updateMask: { fieldPaths: Object.keys(fields) } } : {}), currentDocument: was ? { updateTime: was.t } : { exists: false } });
  out.push({ json: { convId: x.conv.id, updated: x.conv.updated_time, skip: false, writes } });
}
return out;
