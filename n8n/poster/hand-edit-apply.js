// Hand edit: Apply (2026-12-20), right after 'Redo note: Apply to layout'. "Edit designs by hand" in the app saves
// where the person moved, sized and turned each product (post.hand, read-only column 'Hand edit' of the Posts store,
// read here from 'Read Posts Rows'). This puts the very same CSS the app's editor showed into the page (handCss is a word
// for word copy of src/data/hand.ts; tests/hand-edit.test.ts checks they match), in <style id="hand-edit">, so the
// app's editor can find and replace it in the saved page copy. When the PC build's AI check fixes were shown in the
// editor (hand.fix), they are put back too, and the AI check is skipped for a hand-edited poster ('Is PC Build?' looks at
// hand_on). A hand edit made for another number of products (the products changed since) is left out.
const item = JSON.parse(JSON.stringify($input.first().json));
const info = $('Merge Photo Paths').first().json;
let H = null;
try {
  const row = $('Read Posts Rows').all().map(i => i.json).find(r => String(r.row_number) === String(info.row_number)) || {};
  const o = JSON.parse(String(row['Hand edit'] || ''));
  if (o && typeof o === 'object' && o.parts && typeof o.parts === 'object') H = o;
} catch (e) { H = null; }
if (!H || !item.screenshot_request || !item.screenshot_request.html) return [{ json: item }];
const n = Array.isArray(info.products) && info.products.length ? info.products.length : (Number(info.item_count) || 1);
if (Number(H.n) && Number(H.n) !== n) return [{ json: { ...item, hand_note: 'hand edit was for ' + H.n + ' products, the poster has ' + n } }];

const HAND_LIMITS = { move: 1000, sMin: 0.2, sMax: 3, turn: 180 };
const clampNum = (v, a, b, d) => { const x = Number(v); return Number.isFinite(x) ? Math.min(b, Math.max(a, x)) : d; };
function cleanPart(p) {
  if (!p || typeof p !== 'object') return null;
  const L = HAND_LIMITS;
  const x = Math.round(clampNum(p.x, -L.move, L.move, 0) * 10) / 10;
  const y = Math.round(clampNum(p.y, -L.move, L.move, 0) * 10) / 10;
  const s = Math.round(clampNum(p.s, L.sMin, L.sMax, 1) * 1000) / 1000;
  const r = Math.round(clampNum(p.r, -L.turn, L.turn, 0) * 10) / 10;
  if (!x && !y && s === 1 && !r) return null;
  return { x, y, s, r };
}
function handCss(parts, n) {
  const P = parts || {};
  const decl = (q) => 'translate:' + q.x + 'px ' + q.y + 'px !important;scale:' + q.s + ' !important;rotate:' + q.r + 'deg !important;';
  let css = '';
  if (n <= 1) {
    const q = cleanPart(P['1']);
    if (!q) return '';
    css += '.stage:not(.mstage)>*{' + decl(q) + 'transform-origin:50% 100% !important}';
    css += q.y < -2 || q.r
      ? '.reflclip{display:none !important}'
      : '.reflbox{translate:' + q.x + 'px ' + q.y + 'px !important;scale:' + q.s + ' !important;transform-origin:50% 0 !important}';
    css += '.shadow{translate:' + q.x + 'px ' + Math.max(0, q.y) + 'px !important;scale:' + q.s + ' !important}';
  } else {
    for (let i = 1; i <= Math.min(8, n); i++) {
      const q = cleanPart(P[String(i)]);
      if (q) css += '.mstage .pitem:nth-child(' + i + ' of .pitem){' + decl(q) + '}';
    }
  }
  return css;
}

let h = item.screenshot_request.html;
const css = handCss(H.parts, n);
// Everything put back and no AI fixes to keep: the poster is made as usual (the AI check too).
if (!css && !H.fix) return [{ json: item }];
const tag = '<style id="hand-edit">' + css.replace(/</g, '') + '</style>';
h = /<\/head>/i.test(h) ? h.replace(/<\/head>/i, tag + '</head>') : tag + h;
let fixed = false;
if (H.fix && !h.includes('window.__BUILD_FIX')) {
  let fix = null;
  try { fix = JSON.parse(String(H.fix)); } catch (e) { fix = null; }
  if (fix && typeof fix === 'object' && !Array.isArray(fix)) {
    const ft = '<script>window.__BUILD_FIX=' + JSON.stringify(fix).replace(/</g, '\\u003c') + ';</script>';
    h = /<body[^>]*>/i.test(h) ? h.replace(/<body[^>]*>/i, m => m + ft) : ft + h;
    fixed = true;
  }
}
item.screenshot_request.html = h;
return [{ json: { ...item, hand_on: true, hand_css: css, hand_fix: fixed } }];
