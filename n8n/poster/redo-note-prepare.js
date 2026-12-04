// Redo note: Prepare (user, 2026-12-04). "Redo with instructions" in the app saves the person's note on the post
// (post.redoAsk { note, at, by, byName }) and asks for a Redo. The Posts store gives it as the read-only column 'Redo ask'
// (JSON), and the poster settings Claude made from earlier notes as 'Poster tweaks' (JSON, post.tweaks).
// A note is new when its time is not the one the saved tweaks were made from (tweaks.askAt). For every post with a new note this
// makes one item with what Claude needs: the parts / items on the poster (their keys), the current tweaks and the Drive id of the
// current poster (sent as a picture). With no new note it gives one item { ask: false } and the poster run goes on as before.
const rows = $('Read Posts Rows').all().map(i => i.json);
const norm = s => String(s === undefined || s === null ? '' : s).replace(/\s+/g, ' ').trim();
const parse = v => { try { const o = JSON.parse(String(v || '')); return o && typeof o === 'object' ? o : null; } catch (e) { return null; } };
const BUILD_PHOTO = ['case', 'mb', 'gpu', 'cpu', 'cooler', 'ram', 'ssd', 'psu'];
const NAMES = { case: 'PC case', mb: 'motherboard', gpu: 'graphics card', cpu: 'processor (CPU)', cooler: 'CPU cooler', ram: 'RAM', ssd: 'SSD', psu: 'power supply' };
const out = [];
for (const p of rows) {
  const ask = parse(p['Redo ask']);
  if (!ask || !norm(ask.note) || !ask.at) continue;
  if (norm(p['Offer approval']).toLowerCase() === 'rejected') continue;
  const fb = norm(p.Feedback).toLowerCase();
  if (fb === 'done' || fb === 'ignore') continue;
  const tweaks = parse(p['Poster tweaks']) || {};
  if (String(tweaks.askAt || '') === String(ask.at)) continue;
  // The keys Claude may change: a PC build's part kinds that have a photo on the poster, otherwise item1..item4.
  let parts = [];
  let build = null;
  const list = parse(p['Build parts']);
  if (Array.isArray(list)) {
    for (const k of BUILD_PHOTO) { const q = list.find(x => x && x.slot === k && norm(x.name)); if (q) parts.push({ key: k, name: norm(q.name), kind: NAMES[k] }); }
    if (parts.length >= 2) {
      const hero = ['case', 'mb', 'gpu'].includes(norm(p['Build hero'])) ? norm(p['Build hero']) : (parts.find(x => ['case', 'mb', 'gpu'].includes(x.key)) || {}).key || '';
      build = { hero };
    } else parts = [];
  }
  if (!parts.length) for (const n of [1, 2, 3, 4]) { const nm = norm(p['Item ' + n]); if (nm) parts.push({ key: 'item' + n, name: nm, kind: 'item ' + n }); }
  if (!parts.length) continue;
  const poster = (String(p['Image link'] || '').match(/\/d\/([A-Za-z0-9_-]+)/) || [])[1] || '';
  out.push({ json: { ask: true, row_number: p.row_number, note: norm(ask.note).slice(0, 1000), ask_at: ask.at, ask_by: norm(ask.byName), parts, build, tweaks, poster_file_id: poster, style: norm(p.Style), title: norm(p['Item 1']) } });
}
return out.length ? out : [{ json: { ask: false } }];
