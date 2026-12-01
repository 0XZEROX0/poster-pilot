// AI Check: Decide. Reads Claude's answer. ok (or any error) -> keep the first render.
// Otherwise one redo: add window.__BUILD_FIX to the page so Multi Item Layout moves the parts, then render again.
const items = $input.all();
const out = [];
const clamp = (v, a, b, d) => { v = Number(v); return isFinite(v) ? Math.min(b, Math.max(a, v)) : d; };
for (let i = 0; i < items.length; i++) {
  const r = items[i].json || {};
  let prep = null, req = null;
  try { prep = $('AI Check: Prepare').itemMatching(i); } catch (e) {}
  try { req = $('Apply Fixed Layout').itemMatching(i).json.screenshot_request; } catch (e) {}
  let ans = null, why = '';
  try {
    if (r.stop_reason === 'refusal') why = 'refused';
    const txt = (r.content || []).filter(c => c.type === 'text').map(c => c.text).join('');
    if (txt) ans = JSON.parse(txt);
  } catch (e) { why = 'unreadable answer'; }
  if (!ans) why = why || (r.error ? 'API error: ' + String(r.error.message || JSON.stringify(r.error)).slice(0, 200) : 'no answer');
  const fix = {};
  if (ans && !ans.ok) {
    for (const f of ans.fixes || []) {
      if (!f || !f.part || f.part === (prep && prep.json.ai_hero)) continue;
      const o = {};
      const dx = clamp(f.dx, -0.8, 0.8, 0), dy = clamp(f.dy, -0.5, 0.5, 0), s = clamp(f.s, 0.5, 1.6, 1), z = Math.round(clamp(f.z, 0, 9, 0));
      if (dx) o.dx = dx; if (dy) o.dy = dy; if (s !== 1) o.s = s; if (z) o.z = z; if (f.r === true) o.r = 1;
      if (Object.keys(o).length) fix[f.part] = o;
    }
  }
  const redo = !!(ans && !ans.ok && Object.keys(fix).length && req && req.html);
  const info = { ai_ok: ans ? !!ans.ok : null, ai_problems: ans ? String(ans.problems || '') : why, ai_fix: fix, ai_redo: redo,
    ai_tokens: r.usage ? (r.usage.input_tokens || 0) + '+' + (r.usage.output_tokens || 0) : '' };
  if (redo) {
    const sr = JSON.parse(JSON.stringify(req));
    const tag = '<script>window.__BUILD_FIX=' + JSON.stringify(fix).replace(/</g, '\\u003c') + ';</script>';
    sr.html = /<body[^>]*>/i.test(sr.html) ? sr.html.replace(/<body[^>]*>/i, m => m + tag) : tag + sr.html;
    out.push({ json: Object.assign(info, { screenshot_request: sr }), pairedItem: { item: i } });
  } else {
    out.push({ json: info, binary: prep ? prep.binary : undefined, pairedItem: { item: i } });
  }
}
return out;
