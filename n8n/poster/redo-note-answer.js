// Redo note: Read answer. Checks Claude's settings and turns them into the post's saved tweaks:
// tweaks = { askAt, note, by, summary, cannot, at, parts: { key: { s, dx, dy, layer, r, cut } } }.
// size / moves / layer / turn / cut (+ cutAt) are kept for later rebuilds; next_photo only counts for this run (fresh.next).
// The tweaks are saved on the post with one Firestore write (and a history line), and handed to 'Build Prompt Per Item'
// through this node's output (`tweaks` by post id), so this same run already builds the poster with them.
// When Claude fails, the note is still marked as read (so it is not asked again every run) with the reason in `cannot`.
const PROJECT = 'poster-pilot-8d35e';
const DB = 'projects/' + PROJECT + '/databases/(default)/documents';
const prep = $('Redo note: Prepare').all().map(i => i.json).filter(j => j.ask);
const reqs = $('Redo note: Build request').all().map(i => i.json);
const answers = $input.all().map(i => i.json || {});
const clamp = (v, a, b, d) => { v = Number(v); return isFinite(v) ? Math.min(b, Math.max(a, v)) : d; };
const enc = v => {
  if (v === null || v === undefined) return { nullValue: null };
  if (typeof v === 'string') return { stringValue: v };
  if (typeof v === 'boolean') return { booleanValue: v };
  if (typeof v === 'number') return Number.isInteger(v) ? { integerValue: String(v) } : { doubleValue: v };
  if (Array.isArray(v)) return { arrayValue: { values: v.map(enc) } };
  const fields = {}; for (const k of Object.keys(v)) fields[k] = enc(v[k]); return { mapValue: { fields } };
};
const rid = n => { const abc = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789'; let s = ''; for (let i = 0; i < n; i++) s += abc[Math.floor(Math.random() * abc.length)]; return s; };
const now = new Date().toISOString();
const tweaksBy = {}, fresh = {}, writes = [], report = [];
for (let i = 0; i < reqs.length; i++) {
  const rq = reqs[i];
  if (!rq || !rq.row_number) continue;
  const p = prep.find(x => String(x.row_number) === String(rq.row_number));
  if (!p) continue;
  const r = answers[i] || {};
  let ans = null, why = '';
  try {
    if (r.stop_reason === 'refusal') why = 'Claude declined this note';
    const txt = (r.content || []).filter(c => c.type === 'text').map(c => c.text).join('');
    if (txt) ans = JSON.parse(txt);
  } catch (e) { why = 'Claude answer could not be read'; }
  if (!ans) why = why || (r.error ? 'Claude could not be reached: ' + String(r.error.message || JSON.stringify(r.error)).slice(0, 160) : 'no answer from Claude');
  const keys = new Set(p.parts.map(x => x.key));
  const parts = JSON.parse(JSON.stringify((p.tweaks && p.tweaks.parts) || {}));
  const next = {}, recut = {};
  for (const f of (ans && Array.isArray(ans.parts) ? ans.parts : [])) {
    if (!f || !keys.has(f.key)) continue;
    const o = Object.assign({}, parts[f.key] || {});
    const s = clamp(f.size, 0.5, 1.8, 1), dx = clamp(f.move_x, -0.6, 0.6, 0), dy = clamp(f.move_y, -0.5, 0.5, 0);
    if (Math.abs(s - 1) > 0.01) o.s = Math.round(s * 100) / 100; else delete o.s;
    if (Math.abs(dx) > 0.005) o.dx = Math.round(dx * 1000) / 1000; else delete o.dx;
    if (Math.abs(dy) > 0.005) o.dy = Math.round(dy * 1000) / 1000; else delete o.dy;
    if (f.layer === 'front' || f.layer === 'back') o.layer = f.layer; else delete o.layer;
    if (p.build && f.turn === true) o.r = 1; else delete o.r;
    // cutAt: when the cut changed. A saved cut-out older than that is not reused (Match Items Folder Photo), so the photo is cut again.
    if ((f.photo_cut === 'whole' || f.photo_cut === 'main') && o.cut !== f.photo_cut) { o.cut = f.photo_cut; o.cutAt = now; recut[f.key] = true; }
    else if (f.photo_cut === 'normal' && o.cut) { delete o.cut; o.cutAt = now; recut[f.key] = true; }
    if (f.next_photo === true) next[f.key] = true;
    if (Object.keys(o).length) parts[f.key] = o; else delete parts[f.key];
  }
  const t = { askAt: p.ask_at, note: p.note, by: p.ask_by, at: now, summary: ans ? String(ans.understood || '').slice(0, 600) : '', cannot: ans ? String(ans.cannot || '').slice(0, 600) : why, parts };
  tweaksBy[p.row_number] = t;
  fresh[p.row_number] = { next, recut };
  writes.push({ update: { name: DB + '/posts/' + p.row_number, fields: { tweaks: enc(t) } }, updateMask: { fieldPaths: ['tweaks'] }, currentDocument: { exists: true } });
  const logNote = (t.summary || t.cannot || '').slice(0, 900);
  writes.push({ update: { name: DB + '/log/' + rid(20), fields: { postId: enc(String(p.row_number)), by: enc('system'), byName: enc(''), act: enc('design.tweaked'), ...(logNote ? { note: enc(logNote) } : {}), at: { timestampValue: now } } }, currentDocument: { exists: false } });
  report.push({ row: p.row_number, ok: !!ans, summary: t.summary, cannot: t.cannot, parts, next, recut, tokens: r.usage ? (r.usage.input_tokens || 0) + '+' + (r.usage.output_tokens || 0) : '', model: r.model || '' });
}
return [{ json: { tweaks: tweaksBy, fresh, writes, report } }];
