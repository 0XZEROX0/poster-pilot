// Hand edit: Apply (2026-12-20), right after 'Redo note: Apply to layout'. "Edit designs by hand" in the app saves
// where the person moved, sized and turned each product (post.hand, read-only column 'Hand edit' of the Posts store,
// read here from 'Read Posts Rows'). This puts the very same CSS the app's editor showed into the page (handCss is a word
// for word copy of src/data/hand.ts; tests/hand-edit.test.ts checks they match), in <style id="hand-edit">, so the
// app's editor can find and replace it in the saved page copy. When the PC build's AI check fixes were shown in the
// editor (hand.fix), they are put back too, and the AI check is skipped for a hand-edited poster ('Is PC Build?' looks at
// hand_on). Gifts (hand.gifts, a ribbon or a gift box on a product) are drawn in the page by GIFT_CODE, a word for word copy of
// n8n/poster/gift-draw.js, which the editor uses too. hand.order is the depth of the products (back to front), hand.texts moves and sizes
// the name and the price, hand.lines are typed lines of a PC build or of versions of one product: TEXT_CODE, a word for word copy of
// n8n/poster/hand-text.js. (Names typed for other products are post.posterNames, see 'Apply Fixed Layout'.) A hand edit made for another number of products (the products changed since) is left out.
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
function cleanOrder(order, n) {
  if (n < 2 || n > 8 || !Array.isArray(order) || order.length !== n) return [];
  const o = order.map(Number);
  return o.every((v) => Number.isInteger(v) && v >= 1 && v <= n) && new Set(o).size === n ? o : [];
}
function cleanTexts(texts) {
  const out = {};
  for (const k of ['name', 'price']) {
    const q = cleanPart(texts && texts[k] ? { ...texts[k], r: 0 } : null);
    if (q) out[k] = q;
  }
  return out;
}
function handCss(parts, n, order, texts) {
  const P = parts || {};
  const decl = (q) => 'translate:' + q.x + 'px ' + q.y + 'px !important;scale:' + q.s + ' !important;rotate:' + q.r + 'deg !important;';
  let css = '';
  if (n <= 1) {
    const q = cleanPart(P['1']);
    if (q) {
      css += '.stage:not(.mstage)>*{' + decl(q) + 'transform-origin:50% 100% !important}';
      css += q.y < -2 || q.r
        ? '.reflclip{display:none !important}'
        : '.reflbox{translate:' + q.x + 'px ' + q.y + 'px !important;scale:' + q.s + ' !important;transform-origin:50% 0 !important}';
      css += '.shadow{translate:' + q.x + 'px 0px !important;scale:' + q.s + ' !important}';
    }
  } else {
    for (let i = 1; i <= Math.min(8, n); i++) {
      const q = cleanPart(P[String(i)]);
      if (q) css += '.mstage .pitem:nth-child(' + i + ' of .pitem){' + decl(q) + '}';
    }
    cleanOrder(order, n).forEach((v, i) => { css += '.mstage .pitem:nth-child(' + v + ' of .pitem){z-index:' + (i + 1) + ' !important}'; });
  }
  const T = cleanTexts(texts);
  if (T.name) css += 'body.hand-text .name{' + decl(T.name) + '}';
  if (T.price) css += 'body.hand-text .prices{' + decl(T.price) + '}';
  return css;
}

const GIFT_CODE = String.raw`// "Gift" for a product (Edit by hand, perm designs.gift): a red ribbon tied around it, or an open gift box it comes out of.
// Runs in the poster page. The app's editor loads this file as it is (src/data/hand.ts); 'Hand edit: Apply' has a word for
// word copy (tests/hand-edit.test.ts checks). No backticks, no dollar-brace and no closing script tag in here.
// __gift({ '1': 'ribbon', '2': 'box' }) draws the gifts, by the product's place; __gift({}) takes them off.
(function () {
  var want = {}, seen = {};
  function targets() {
    var m = document.querySelectorAll('.mstage .pitem');
    if (m.length) return Array.prototype.slice.call(m);
    var s = document.querySelector('.stage');
    return s ? [s] : [];
  }
  function grad(id, stops, dir) {
    return '<linearGradient id="' + id + '" ' + (dir || 'x1="0" y1="0" x2="1" y2="0"') + '>' + stops.map(function (s) { return '<stop offset="' + s[0] + '" stop-color="' + s[1] + '"/>'; }).join('') + '</linearGradient>';
  }
  var RED = ['#ff6a66', '#e3141f', '#b30512', '#6d000a'], GOLD = ['#fff2b8', '#f0c24a', '#c98a1b', '#7d4d08'];
  // A tied bow, 200 wide, its knot at 0,0.
  function bow(id, c, x, y, w) {
    var loop = '<path d="M0 0C10-34 46-64 80-56C106-49 104-10 88 8C70 26 26 16 0 0Z" fill="url(#' + id + 'a)"/>'
      + '<path d="M20-3C36-26 60-40 76-34C90-28 86-6 74 1C58 9 36 5 20-3Z" fill="url(#' + id + 'b)"/>'
      + '<path d="M20-3C40-8 62-7 74 1C58 9 36 5 20-3Z" fill="' + c[1] + '" opacity=".55"/>'
      + '<path d="M9-20C24-44 52-60 78-53" fill="none" stroke="' + c[0] + '" stroke-width="4" stroke-linecap="round" opacity=".75"/>'
      + '<path d="M6-6C22-20 34-26 46-29M8 1C24 8 40 13 58 14" fill="none" stroke="' + c[3] + '" stroke-width="2" stroke-linecap="round" opacity=".45"/>';
    var tail = '<path d="M2 4C16 22 26 44 30 78L46 66L62 74C56 42 38 16 12-2Z" fill="url(#' + id + 'c)"/>'
      + '<path d="M9 7C26 28 38 48 44 66" fill="none" stroke="' + c[0] + '" stroke-width="3" opacity=".45"/>';
    return '<defs>' + grad(id + 'a', [[0, c[3]], [0.22, c[2]], [0.55, c[1]], [0.8, c[0]], [1, c[2]]], 'x1="0" y1=".3" x2="1" y2=".1"')
      + grad(id + 'b', [[0, c[3]], [1, c[2]]]) + grad(id + 'c', [[0, c[3]], [0.35, c[2]], [0.7, c[1]], [1, c[2]]], 'x1="0" y1="0" x2=".5" y2="1"')
      + '<radialGradient id="' + id + 'k" cx=".4" cy=".3" r=".8"><stop offset="0" stop-color="' + c[0] + '"/><stop offset=".45" stop-color="' + c[1] + '"/><stop offset="1" stop-color="' + c[3] + '"/></radialGradient></defs>'
      + '<g transform="translate(' + x + ' ' + y + ') scale(' + w / 200 + ')" style="filter:drop-shadow(0 5px 5px rgba(0,0,0,.45))">'
      + tail + '<g transform="scale(-1 1)">' + tail + '</g>' + loop + '<g transform="scale(-1 1)">' + loop + '</g>'
      + '<path d="M-14-13C-6-18 6-18 14-13C18-5 18 7 13 14C5 18-5 18-13 14C-18 7-18-5-14-13Z" fill="url(#' + id + 'k)"/></g>';
  }
  function svg(inner) { return '<svg xmlns="http://www.w3.org/2000/svg" width="1" height="1" style="position:absolute;left:0;top:0;overflow:visible">' + inner + '</svg>'; }
  // Where the two ribbons cross: near the upper right (a brand is mostly at the left or in the middle), on a full part of the
  // product, never over a hole or beside it. Also how far each ribbon runs before the product ends (left, right, up, down),
  // so a ribbon does not come back on another piece, like the foot of a monitor.
  function cross(im, turned) {
    var N = 40, best = [0.76, 0.27, 0, 1, 0, 1], top = -1e9;
    try {
      var c = document.createElement('canvas'); c.width = c.height = N;
      var x = c.getContext('2d');
      if (turned) { x.translate(N, 0); x.rotate(-Math.PI / 2); x.translate(-N, -N); }
      x.drawImage(im, 0, 0, N, N);
      var d = x.getImageData(0, 0, N, N).data, on = function (a, b) { return a >= 0 && b >= 0 && a < N && b < N && d[(b * N + a) * 4 + 3] > 128 ? 1 : 0; };
      for (var b = 5; b < N - 5; b++) for (var a = 5; a < N - 5; a++) {
        var near = 0, line = 0, i, j;
        for (i = -3; i <= 3; i++) for (j = -3; j <= 3; j++) near += on(a + i, b + j);
        for (i = 0; i < N; i++) line += on(a, i) + on(i, b);
        var s = near / 49 * 2 + line / (2 * N) - 1.6 * Math.hypot(a / N - 0.76, b / N - 0.27);
        if (s > top) { top = s; best = [a, b]; }
      }
      if (top > -1e9) {
        var A = best[0], B = best[1], run = function (dx, dy) {
          var q = 0, gap = 0, n = 0;
          while (gap < 3 && n < N) { n++; if (on(A + dx * n, B + dy * n)) { q = n; gap = 0; } else gap++; }
          return q + 1.5;
        };
        best = [(A + 0.5) / N, (B + 0.5) / N, (A - run(-1, 0)) / N, (A + 1 + run(1, 0)) / N, (B - run(0, -1)) / N, (B + 1 + run(0, 1)) / N];
      }
    } catch (e) { /* a photo from another site cannot be read: the usual place */ }
    return best;
  }
  // The ribbon bands on a canvas, cut to the product's own shape, so they look wrapped around it.
  function bands(im, turned, W, H, p, t) {
    var K = 2.5, c = document.createElement('canvas');
    c.width = Math.round(W * K); c.height = Math.round(H * K);
    c.style.cssText = 'position:absolute;left:0;top:0;width:' + W + 'px;height:' + H + 'px';
    var x = c.getContext('2d'); x.scale(K, K);
    function band(v, at) {
      var g = v ? x.createLinearGradient(at - t / 2, 0, at + t / 2, 0) : x.createLinearGradient(0, at - t / 2, 0, at + t / 2);
      [[0, '#7d000b'], [0.08, '#c20a18'], [0.3, '#ff5a58'], [0.42, '#ee1f2a'], [0.72, '#c50a18'], [0.9, '#e02a32'], [1, '#6d000a']].forEach(function (s) { g.addColorStop(s[0], s[1]); });
      x.save(); x.shadowColor = 'rgba(0,0,0,.6)'; x.shadowBlur = t * 0.3 * K; x.shadowOffsetY = t * 0.06 * K; x.fillStyle = g;
      if (v) x.fillRect(at - t / 2, p[4] * H, t, (p[5] - p[4]) * H); else x.fillRect(p[2] * W, at - t / 2, (p[3] - p[2]) * W, t);
      x.restore();
    }
    band(false, p[1] * H); band(true, p[0] * W);
    x.globalCompositeOperation = 'destination-in';
    if (turned) { x.translate(0, H); x.rotate(-Math.PI / 2); x.drawImage(im, 0, 0, H, W); } else x.drawImage(im, 0, 0, W, H);
    return c;
  }
  // Paper points along a rim, from x = -w to w at height y.
  function paper(w, y, up, n, seed) {
    var s = 'M' + -w + ' ' + (y + up * 0.6);
    for (var i = 0; i <= n; i++) {
      var q = -w + 2 * w * i / n, r = Math.abs(Math.sin((i + 1) * seed));
      s += 'L' + q.toFixed(1) + ' ' + (y - (i % 2 ? up * (0.55 + 0.45 * r) : up * 0.15 * r)).toFixed(1);
    }
    return s + 'L' + w + ' ' + (y + up * 0.6) + 'Z';
  }
  function box(id, W, bh, bw) {
    var a = bw / 2, d = Math.min(bh * 0.2, bw * 0.1), lip = bh * 0.17, o = bw * 0.022, t = Math.max(6, Math.min(bw * 0.13, bh * 0.3)), up = Math.min(bh * 0.2, bw * 0.11), n = Math.max(6, Math.min(18, Math.round(bw / up / 0.9)));
    var back = '<defs>' + grad(id + 'i', [[0, '#3d0006'], [0.5, '#7a0610'], [1, '#3d0006']]) + '<filter id="' + id + 's" x="-30%" y="-200%" width="160%" height="500%"><feGaussianBlur stdDeviation="' + Math.max(3, bw * 0.02) + '"/></filter></defs>'
      + '<ellipse cx="0" cy="-2" rx="' + a * 1.06 + '" ry="' + Math.max(5, bw * 0.045) + '" fill="#000" opacity=".6" filter="url(#' + id + 's)"/>'
      + '<path d="M' + -(a + o) + ' ' + -bh + 'L' + -a * 0.88 + ' ' + -(bh + d) + 'H' + a * 0.88 + 'L' + (a + o) + ' ' + -bh + 'V' + -bh * 0.7 + 'H' + -(a + o) + 'Z" fill="url(#' + id + 'i)"/>'
      + '<path d="' + paper(a * 0.86, -(bh + d * 0.75), up, n, 12.9) + '" fill="#e9e4e0"/><path d="' + paper(a * 0.9, -(bh + d * 0.4), up * 0.8, n + 3, 7.3) + '" fill="#fbf8f5"/>';
    var front = '<defs>' + grad(id + 'f', [[0, '#a30812'], [0.12, '#cf1420'], [0.45, '#e8232d'], [0.8, '#c50f1b'], [1, '#8a040d']])
      + grad(id + 'l', [[0, '#b50b16'], [0.15, '#e3202b'], [0.45, '#ff4a4e'], [0.8, '#d81521'], [1, '#97060f']])
      + grad(id + 'v', [[0, 'rgba(0,0,0,.42)'], [0.25, 'rgba(0,0,0,0)'], [0.7, 'rgba(0,0,0,0)'], [1, 'rgba(0,0,0,.3)']], 'x1="0" y1="0" x2="0" y2="1"')
      + grad(id + 'g', [[0, '#8a5a0c'], [0.1, '#d9a02c'], [0.35, '#fff0ae'], [0.5, '#f3c850'], [0.85, '#c98a1b'], [1, '#7d4d08']]) + '</defs>'
      + '<path d="' + paper(a * 0.97, -bh, up * 0.55, n + 1, 4.7) + '" fill="#fff" style="filter:drop-shadow(0 -1px 2px rgba(0,0,0,.35))"/>'
      + '<path id="' + id + 'p" d="M' + -a + ' ' + -(bh - lip) + 'H' + a + 'L' + a * 0.96 + ' 0H' + -a * 0.96 + 'Z" fill="url(#' + id + 'f)"/>'
      + '<rect x="' + -t / 2 + '" y="' + -(bh - lip) + '" width="' + t + '" height="' + (bh - lip) + '" fill="url(#' + id + 'g)"/>'
      + '<path d="M' + -a + ' ' + -(bh - lip) + 'H' + a + 'L' + a * 0.96 + ' 0H' + -a * 0.96 + 'Z" fill="url(#' + id + 'v)"/>'
      + '<rect x="' + -(a + o) + '" y="' + -bh + '" width="' + 2 * (a + o) + '" height="' + lip + '" rx="' + Math.min(3, lip * 0.15) + '" fill="url(#' + id + 'l)"/>'
      + '<rect x="' + -t / 2 + '" y="' + -bh + '" width="' + t + '" height="' + lip + '" fill="url(#' + id + 'g)"/>'
      + '<rect x="' + -(a + o) + '" y="' + -bh + '" width="' + 2 * (a + o) + '" height="1.5" fill="#fff" opacity=".45"/>'
      + bow(id + 'w', GOLD, 0, -(bh - lip * 0.7), Math.min(bw * 0.5, bh * 0.95));
    return [back, front];
  }
  function clear(el) {
    Array.prototype.slice.call(el.querySelectorAll('.gift')).forEach(function (g) { g.remove(); });
    Array.prototype.slice.call(el.querySelectorAll('img.product,.pm')).forEach(function (m) { m.style.transform = ''; m.style.transformOrigin = ''; });
  }
  // One layer over (z 5) or behind (z -1) the product, with a box inside it that lies upright on the product: a build part turned a quarter gets its gift upright.
  function layer(el, z, L, T, W, H, turned) {
    var g = document.createElement('div'), u = document.createElement('div');
    g.className = 'gift'; g.style.cssText = 'position:absolute;left:0;top:0;width:100%;height:100%;pointer-events:none;z-index:' + z;
    u.style.cssText = 'position:absolute;left:' + L + 'px;top:' + T + 'px;width:' + W + 'px;height:' + H + 'px;' + (turned ? 'transform:rotate(90deg)' : '');
    g.appendChild(u); el.appendChild(g);
    return u;
  }
  function draw(el, i, kind, im) {
    var cw = el.clientWidth, ch = el.clientHeight, k = Math.min(cw / im.naturalWidth, ch / im.naturalHeight);
    var w = im.naturalWidth * k, h = im.naturalHeight * k, turned = /rotate\(-90deg\)/.test(el.style.transform), id = 'gift' + i;
    clear(el);
    // The product's upright box (W x H) inside the element.
    var W = turned ? h : w, H = turned ? w : h, L = cw / 2 - W / 2, T = turned ? ch / 2 - H / 2 : ch - H;
    if (kind === 'ribbon') {
      var p = cross(im, turned), t = Math.max(5, Math.min(0.085 * Math.min(W, H), 0.06 * Math.max(W, H))), u = layer(el, 5, L, T, W, H, turned);
      u.appendChild(bands(im, turned, W, H, p, t));
      var b = Math.max(34, Math.min(0.44 * Math.min(W, H), 170)), s = document.createElement('div');
      s.innerHTML = svg(bow(id, RED, p[0] * W, p[1] * H, b)); u.appendChild(s);
      return;
    }
    // The box: the product stands in it, half of the box high, and all of it stays inside the space for products.
    var part = Math.min(0.56, 0.9 * W / H), room = turned ? Math.max(H, 420) : el.className.indexOf('pitem') < 0 ? ch : el.offsetTop + ch;
    var f = Math.min(1, Math.max(0.5, room / (H * (1 + part / 2)))), bh = part * H * f, bw = Math.max(W * f * 1.14, bh * 0.9), lift = bh / 2, parts = box(id, W * f, bh, bw);
    Array.prototype.slice.call(el.querySelectorAll('img.product,.pm')).forEach(function (m) {
      m.style.transformOrigin = turned ? '0% 50%' : '50% 100%';
      m.style.transform = (turned ? 'translateX(' : 'translateY(-') + lift + 'px) scale(' + f + ')';
    });
    [-1, 5].forEach(function (z, q) { layer(el, z, L, T, W, H, turned).innerHTML = '<div style="position:absolute;left:50%;top:100%">' + svg(parts[q]) + '</div>'; });
  }
  function run() {
    var one = !document.querySelector('.mstage .pitem'), refl = document.querySelector('.reflclip');
    targets().forEach(function (el, i) {
      var kind = want[i + 1], im = el.querySelector('img.product');
      kind = kind === 'ribbon' || kind === 'box' ? kind : '';
      if (one && refl) refl.style.visibility = kind ? 'hidden' : '';
      if (!kind) { if (seen[i]) { clear(el); seen[i] = ''; } return; }
      if (!im || !im.complete || !im.naturalWidth || !el.clientWidth) return;
      var key = [kind, im.src.length, im.src.slice(-60), im.naturalWidth, el.offsetWidth, el.offsetHeight, el.offsetTop, el.style.transform].join('|');
      if (seen[i] === key) return;
      try { draw(el, i + 1, kind, im); seen[i] = key; } catch (e) { clear(el); seen[i] = ''; }
    });
  }
  // The layout and the photos settle for some seconds after the page opens, so the gifts follow them.
  var tick = setInterval(run, 120);
  setTimeout(function () { clearInterval(tick); }, 9000);
  window.__gift = function (map) { want = map || {}; run(); };
})();
`;

const TEXT_CODE = String.raw`// The texts of a poster page in "Edit by hand" (perms designs.editor and posters.names). Runs in the poster page: the app's editor
// loads this file as it is (src/data/hand.ts); 'Hand edit: Apply' has a word for word copy (tests/hand-edit.test.ts checks).
// No backticks, no dollar-brace and no closing script tag in here.
// __handLines() gives the lines of the name block as the poster made them (the smaller line under a shared name last); __handText([{ for: line, name: text }]) shows typed lines
// instead of them, and fits the name into its area again. A moved or resized name or price (CSS under body.hand-text) is shown
// only after the page has placed its texts and products, because those steps measure the texts; __plain(el) measures without it.
(function () {
  var base = null, small = '', done = false, changed = false;
  function clean(s) { return String(s === undefined || s === null ? '' : s).replace(/\s+/g, ' ').trim(); }
  function esc(s) { return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;'); }
  function holder() { var n = document.querySelector('.name'); return n && (n.querySelector('.blines') || n); }
  function lines() {
    if (base) return base;
    var h = holder(), out = [''], i, c;
    if (!h) return [];
    for (i = 0; i < h.childNodes.length; i++) {
      c = h.childNodes[i];
      if (c.nodeName === 'BR') out.push('');
      else if (c.className === 'opts') { small = clean(c.textContent); break; }
      else out[out.length - 1] += c.textContent;
    }
    base = out.map(clean);
    if (!base.join('')) { base = []; small = ''; }
    if (small) base.push(small);
    return base;
  }
  // The same fitting as the page's own layout step (Apply Fixed Layout): the biggest size that fits the name's area.
  function fit() {
    var nm = document.querySelector('.name'), ss = document.scripts, m = null, i, L;
    for (i = 0; i < ss.length && !m; i++) m = /var LAY=(\{"box".*?\});/.exec(ss[i].textContent);
    if (!nm || !m) return;
    try { L = JSON.parse(m[1]).name; } catch (e) { return; }
    var ry = L[1] * 10, rh = (L[3] - L[1]) * 10, fs = Math.min(58, rh * 0.95), put = function (k, v) { nm.style.setProperty(k, v, 'important'); };
    put('font-size', fs + 'px'); put('top', ry + 'px');
    while (fs > 18 && nm.scrollHeight > rh + 2) { fs -= 2; put('font-size', fs + 'px'); }
    put('top', (ry + (rh - nm.offsetHeight) / 2) + 'px');
  }
  window.__handLines = lines;
  window.__handText = function (list) {
    var b = lines(), h = holder(), own = {}, any = false;
    if (!b.length) return;
    (Array.isArray(list) ? list : []).forEach(function (x) { if (x && clean(x.name)) own[clean(x['for']).toLowerCase()] = clean(x.name); });
    var hl = !!document.querySelector('.name.bspec'), mon = window.__monLines || [], html = (small ? b.slice(0, -1) : b).map(function (l, i) {
      var t = own[l.toLowerCase()] || l;
      if (t !== l) any = true;
      if (window.__monLine && mon.indexOf(i) >= 0) return window.__monLine(t); // a monitor: its specs under the model (Apply Fixed Layout)
      return hl ? esc(t).split(' ').map(function (w) { return /\d/.test(w) ? '<span class="hl">' + w + '</span>' : w; }).join(' ') : esc(t);
    }).join('<br>'), under = own[small.toLowerCase()] || small;
    if (under !== small) any = true;
    if (!any && !changed) return;
    changed = any;
    var o = h.querySelector('.opts');
    h.innerHTML = html;
    if (o) { if (small) o.textContent = under; h.appendChild(o); }
    if (done) fit();
  };
  window.__plain = function (el) {
    var on = document.body.classList.contains('hand-text');
    document.body.classList.remove('hand-text');
    var r = el.getBoundingClientRect();
    if (on) document.body.classList.add('hand-text');
    return r;
  };
  // The page places its texts 450 and 900 ms after its fonts and background are there; the moves come right after that.
  function start() { setTimeout(function () { done = true; document.body.classList.add('hand-text'); }, 1000); }
  function ready() { if (document.fonts && document.fonts.ready) document.fonts.ready.then(start); else start(); }
  var bg = document.querySelector('img.bg');
  if (!bg || (bg.complete && bg.naturalWidth)) ready(); else bg.addEventListener('load', ready);
})();
`;

let h = item.screenshot_request.html;
const css = handCss(H.parts, n, H.order, H.texts);
const lines = (Array.isArray(H.lines) ? H.lines : []).filter(x => x && x.for && x.name).slice(0, 10).map(x => ({ for: String(x.for), name: String(x.name) }));
const hasText = lines.length > 0 || Object.keys(cleanTexts(H.texts)).length > 0;
const gifts = {};
for (let i = 1; i <= Math.min(8, n); i++) { const g = H.gifts && H.gifts[i]; if (g === 'ribbon' || g === 'box') gifts[i] = g; }
const hasGifts = Object.keys(gifts).length > 0;
// Everything put back and no AI fixes to keep: the poster is made as usual (the AI check too).
if (!css && !H.fix && !hasGifts && !hasText) return [{ json: item }];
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
if (hasGifts) {
  const gt = '<script id="gift-code">' + GIFT_CODE + 'window.__gift(' + JSON.stringify(gifts) + ');</script>';
  h = h.includes('</body>') ? h.replace('</body>', () => gt + '</body>') : h + gt;
}
if (hasText) {
  // The PC build layout measures the spec list where the poster put it, not where it was moved to.
  h = h.replace('r2=sp.getBoundingClientRect()', 'r2=(window.__plain?window.__plain(sp):sp.getBoundingClientRect())');
  const tt = '<script id="hand-text-code">' + TEXT_CODE + 'window.__handText(' + JSON.stringify(lines).replace(/</g, '\\u003c') + ');</script>';
  h = h.includes('</body>') ? h.replace('</body>', () => tt + '</body>') : h + tt;
}
item.screenshot_request.html = h;
return [{ json: { ...item, hand_on: true, hand_css: css, hand_fix: fixed } }];
