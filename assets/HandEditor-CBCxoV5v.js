import{r as e}from"./rolldown-runtime-XKyaHtl9.js";import{a as t,t as n}from"./react-C2ZZQvfb.js";import{tt as r}from"./prices-65NbV5z2.js";import{A as i,Jt as a,Ln as o,Pn as s,V as c,c as l,n as u,q as d,s as f,t as p,xn as m}from"./store-sN_jrc9T.js";import{n as h}from"./PostRow-CihuIN58.js";import{t as g}from"./Sheet-BRJQjhJr.js";import{r as ee}from"./SendTo-Z1zIK_8Y.js";var _=e(t(),1),v=n(),te=()=>a.some(e=>p(e)),ne=e=>u.updatePost(e.id,{priceIgnored:o(e)}).then(()=>c(d(`Ignored. Undo it from the post.`))),y=e=>u.updatePost(e.id,{priceIgnored:``}).then(()=>c(d(`The warning shows again`)));function b({data:e,onOpen:t,open:n=!1}){let[r,a]=(0,_.useState)(n),o=s(e.posts,e.products);if(!o.length)return null;let c=te();return(0,v.jsxs)(`section`,{className:`alert price-check`,role:`status`,children:[(0,v.jsxs)(`b`,{children:[(0,v.jsx)(i,{name:`fix`,size:18}),o.length===1?d(`1 post has no Price before`):d(`{n} posts have no Price before`).replace(`{n}`,String(o.length)),(0,v.jsx)(`button`,{className:`link price-check-toggle`,onClick:()=>a(!r),children:d(r?`Hide`:`Show`)})]}),(0,v.jsx)(`p`,{children:d(`An item in it is not in the price list under that exact name, so the old price cannot show on the poster. Open it to pick the right product.`)}),r&&(0,v.jsx)(`div`,{className:`list`,children:o.map(e=>(0,v.jsxs)(`div`,{className:`price-check-row`,children:[(0,v.jsx)(h,{post:e,onOpen:t}),c&&(0,v.jsxs)(`button`,{className:`btn btn-ghost btn-small`,onClick:()=>ne(e),title:d(`Fine without a Price before`),children:[(0,v.jsx)(i,{name:`close`,size:16}),d(`Ignore`)]})]},e.id))})]})}var x=e=>!e.kind&&p(`designs.redonote`)&&!ee(e),S=(e,t)=>({redoAsk:{note:t.trim().slice(0,1e3),at:Date.now(),by:f(),byName:l()},feedback:`Redo`,...e.offer===`Rejected`?{offer:``}:{}});function C(e,t,{label:n=`Redo`,className:r=`btn`,plainOk:a=!0}={}){let[o,s]=(0,_.useState)(!1),[c,l]=(0,_.useState)(``),[u,f]=(0,_.useState)(!1),p=x(e),m=e=>{f(!0),Promise.resolve(t(e)).then(()=>{s(!1),l(``)},()=>{}).finally(()=>f(!1))};if(!p)return{button:a?(0,v.jsxs)(`button`,{className:r,onClick:()=>m(),children:[(0,v.jsx)(i,{name:`redo`,size:18}),d(n)]}):null,form:null};let h=(0,v.jsxs)(`button`,{className:r,onClick:()=>{l(``),s(!0)},children:[(0,v.jsx)(i,{name:`redo`,size:18}),d(n)]}),g=!c.trim();return{button:h,form:o&&(0,v.jsxs)(`div`,{className:`form send-to`,children:[(0,v.jsxs)(`label`,{children:[(0,v.jsx)(`span`,{children:d(`What should change in the design? (optional)`)}),(0,v.jsx)(`textarea`,{dir:`auto`,rows:3,maxLength:1e3,value:c,autoFocus:!0,placeholder:d(`For example: scale the CPU up a little`),onChange:e=>l(e.target.value)})]}),(0,v.jsx)(`p`,{className:`hint`,children:d(g?a?`Leave it empty to just make the design again.`:`Type what should change.`:`Claude reads your note and the poster, and the design is made again with it.`)}),(0,v.jsxs)(`div`,{className:`actions`,children:[(0,v.jsxs)(`button`,{className:`btn btn-primary`,disabled:u||g&&!a,onClick:()=>m(g?void 0:S(e,c)),children:[(0,v.jsx)(i,{name:`redo`,size:18}),d(g?`Redo`:`Redo with instructions`)]}),(0,v.jsx)(`button`,{className:`btn btn-ghost`,onClick:()=>s(!1),children:d(`Cancel`)})]})]})}}function w({post:e}){let t=e.redoAsk,[n]=(0,_.useState)(()=>Date.now());if(!t||!t.note||n-Number(t.at||0)>2592e5)return null;let r=e.tweaks,i=r&&String(r.askAt??``)===String(t.at);return(0,v.jsxs)(`div`,{className:`hint redo-note-result`,dir:`auto`,children:[(0,v.jsxs)(`b`,{children:[d(`Your note`),`:`]}),` `,t.note,!i&&(0,v.jsxs)(v.Fragment,{children:[(0,v.jsx)(`br`,{}),(0,v.jsx)(`span`,{className:`muted`,children:d(`Waiting for the design to be made again…`)})]}),i&&r.summary&&(0,v.jsxs)(v.Fragment,{children:[(0,v.jsx)(`br`,{}),(0,v.jsxs)(`b`,{children:[d(`What was changed`),`:`]}),` `,r.summary]}),i&&r.cannot&&(0,v.jsxs)(v.Fragment,{children:[(0,v.jsx)(`br`,{}),(0,v.jsxs)(`b`,{children:[d(`What could not be done`),`:`]}),` `,r.cannot]})]})}var re=`// "Gift" for a product (Edit by hand, perm designs.gift): a red ribbon tied around it, or an open gift box it comes out of.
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
    var w = im.naturalWidth * k, h = im.naturalHeight * k, turned = /rotate\\(-90deg\\)/.test(el.style.transform), id = 'gift' + i;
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
`,ie=`// The texts of a poster page in "Edit by hand" (perms designs.editor and posters.names). Runs in the poster page: the app's editor
// loads this file as it is (src/data/hand.ts); 'Hand edit: Apply' has a word for word copy (tests/hand-edit.test.ts checks).
// No backticks, no dollar-brace and no closing script tag in here.
// __handLines() gives the lines of the name block as the poster made them; __handText([{ for: line, name: text }]) shows typed lines
// instead of them, and fits the name into its area again. A moved or resized name or price (CSS under body.hand-text) is shown
// only after the page has placed its texts and products, because those steps measure the texts; __plain(el) measures without it.
(function () {
  var base = null, done = false, changed = false;
  function clean(s) { return String(s === undefined || s === null ? '' : s).replace(/\\s+/g, ' ').trim(); }
  function esc(s) { return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;'); }
  function holder() { var n = document.querySelector('.name'); return n && (n.querySelector('.blines') || n); }
  function lines() {
    if (base) return base;
    var h = holder(), out = [''], i, c;
    if (!h) return [];
    for (i = 0; i < h.childNodes.length; i++) {
      c = h.childNodes[i];
      if (c.nodeName === 'BR') out.push('');
      else if (c.className === 'opts') break;
      else out[out.length - 1] += c.textContent;
    }
    base = out.map(clean);
    if (!base.join('')) base = [];
    return base;
  }
  // The same fitting as the page's own layout step (Apply Fixed Layout): the biggest size that fits the name's area.
  function fit() {
    var nm = document.querySelector('.name'), ss = document.scripts, m = null, i, L;
    for (i = 0; i < ss.length && !m; i++) m = /var LAY=(\\{"box".*?\\});/.exec(ss[i].textContent);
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
    var hl = !!document.querySelector('.name.bspec'), mon = window.__monLines || [], html = b.map(function (l, i) {
      var t = own[l.toLowerCase()] || l;
      if (t !== l) any = true;
      if (window.__monLine && mon.indexOf(i) >= 0) return window.__monLine(t); // a monitor: its specs under the model (Apply Fixed Layout)
      return hl ? esc(t).split(' ').map(function (w) { return /\\d/.test(w) ? '<span class="hl">' + w + '</span>' : w; }).join(' ') : esc(t);
    }).join('<br>');
    if (!any && !changed) return;
    changed = any;
    var o = h.querySelector('.opts');
    h.innerHTML = html;
    if (o) h.appendChild(o);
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
`,ae={move:1e3,sMin:.2,sMax:3,turn:180},T=(e,t,n,r)=>{let i=Number(e);return Number.isFinite(i)?Math.min(n,Math.max(t,i)):r};function E(e){if(!e||typeof e!=`object`)return null;let t=ae,n=Math.round(T(e.x,-t.move,t.move,0)*10)/10,r=Math.round(T(e.y,-t.move,t.move,0)*10)/10,i=Math.round(T(e.s,t.sMin,t.sMax,1)*1e3)/1e3,a=Math.round(T(e.r,-t.turn,t.turn,0)*10)/10;return!n&&!r&&i===1&&!a?null:{x:n,y:r,s:i,r:a}}function oe(e){let t={};for(let n=1;n<=8;n++){let r=E(e[String(n)]);r&&(t[String(n)]=r)}return t}function D(e){let t={};for(let n=1;n<=8;n++){let r=e?.[String(n)];(r===`ribbon`||r===`box`)&&(t[String(n)]=r)}return t}function O(e,t){if(t<2||t>8||!Array.isArray(e)||e.length!==t)return[];let n=e.map(Number);return n.every(e=>Number.isInteger(e)&&e>=1&&e<=t)&&new Set(n).size===t?n:[]}function k(e){let t={};for(let n of[`name`,`price`]){let r=E(e?.[n]?{...e[n],r:0}:null);r&&(t[n]=r)}return t}var se=e=>String(e??``).replace(/\s+/g,` `).trim();function ce(e){let t=[];for(let n of e??[]){let e=se(n?.for).slice(0,200),r=se(n?.name).slice(0,100);e&&r&&e!==r&&t.length<10&&!t.some(t=>t.for===e)&&t.push({for:e,name:r})}return t}function le(e,t,n,r){let i=e.indexOf(t+1);if(i<0)return null;for(let a=i+n;a>=0&&a<e.length;a+=n){if(!r(e[a]-1))continue;let n=e.filter(e=>e!==t+1);return n.splice(a,0,t+1),n}return null}function ue(e,t,n,r){let i=e||{},a=e=>`translate:`+e.x+`px `+e.y+`px !important;scale:`+e.s+` !important;rotate:`+e.r+`deg !important;`,o=``;if(t<=1){let e=E(i[1]);e&&(o+=`.stage:not(.mstage)>*{`+a(e)+`transform-origin:50% 100% !important}`,o+=e.y<-2||e.r?`.reflclip{display:none !important}`:`.reflbox{translate:`+e.x+`px `+e.y+`px !important;scale:`+e.s+` !important;transform-origin:50% 0 !important}`,o+=`.shadow{translate:`+e.x+`px 0px !important;scale:`+e.s+` !important}`)}else{for(let e=1;e<=Math.min(8,t);e++){let t=E(i[String(e)]);t&&(o+=`.mstage .pitem:nth-child(`+e+` of .pitem){`+a(t)+`}`)}O(n,t).forEach((e,t)=>{o+=`.mstage .pitem:nth-child(`+e+` of .pitem){z-index:`+(t+1)+` !important}`})}let s=k(r);return s.name&&(o+=`body.hand-text .name{`+a(s.name)+`}`),s.price&&(o+=`body.hand-text .prices{`+a(s.price)+`}`),o}var A=`<script>(function(){
var st=document.getElementById('hand-edit');if(!st){st=document.createElement('style');st.id='hand-edit';document.head.appendChild(st);}
function targets(){var m=document.querySelectorAll('.mstage .pitem');if(m.length)return Array.prototype.slice.call(m);var s=document.querySelector('.stage');return s?[s]:[];}
function box(el,one){var im=el.querySelector('img.product'),keep=st.textContent,tf=im?im.style.transform:'';st.textContent='';if(im)im.style.transform='';var r=el.getBoundingClientRect(),b={left:r.left,top:r.top,width:r.width,height:r.height};
if(im&&im.naturalWidth>0&&im.naturalHeight>0&&getComputedStyle(el).transform==='none'||im&&one&&im.naturalWidth>0){var q=im.getBoundingClientRect(),k=Math.min(q.width/im.naturalWidth,q.height/im.naturalHeight),w=im.naturalWidth*k,h=im.naturalHeight*k;b={left:q.left+(q.width-w)/2,top:q.top+q.height-h,width:w,height:h};}
var z=Number(getComputedStyle(el).zIndex)||0,ox=r.left+r.width/2,oy=one?r.top+r.height:r.top+r.height/2;st.textContent=keep;if(im)im.style.transform=tf;
return {left:b.left,top:b.top,width:b.width,height:b.height,ox:ox,oy:oy,z:z};}
function textBox(sel){var el=document.querySelector(sel);if(!el||!el.offsetWidth)return null;var keep=st.textContent,was=el.style.cssText;st.textContent='';
var g=document.createRange();g.selectNodeContents(el.querySelector('.blines')||el);var r=sel==='.name'?g.getBoundingClientRect():el.getBoundingClientRect();
el.style.setProperty('transform','none','important');var o=el.getBoundingClientRect();el.style.cssText=was;st.textContent=keep;
return r.width?{left:r.left,top:r.top,width:r.width,height:r.height,ox:o.left+o.width/2,oy:o.top+o.height/2,z:0}:null;}
window.addEventListener('message',function(e){var d=e.data||{};
if(d.type==='css'){st.textContent=String(d.css||'');}
if(d.type==='gifts'&&window.__gift){window.__gift(d.gifts||{});}
if(d.type==='lines'&&window.__handText){window.__handText(d.lines||[]);}
if(d.type==='boxes'||d.type==='lines'){var t=targets(),one=!document.querySelector('.mstage .pitem');parent.postMessage({type:'boxes',n:t.length,boxes:t.map(function(el){return box(el,one);}),texts:{name:textBox('.name'),price:textBox('.prices')},lines:window.__handLines?window.__handLines():[],fix:window.__BUILD_FIX?JSON.stringify(window.__BUILD_FIX):'',ready:document.readyState==='complete'},'*');}
});
parent.postMessage({type:'hello'},'*');
})();<\/script>`,j=e=>e.replace(`r2=sp.getBoundingClientRect()`,`r2=(window.__plain?window.__plain(sp):sp.getBoundingClientRect())`),de=e=>{let t=j(e.replace(/<script id="(?:gift|hand-text)-code">[\s\S]*?<\/script>/g,``)),n=`<script id="gift-code">${re}<\/script><script id="hand-text-code">${ie}<\/script>${A}`;return t.includes(`</body>`)?t.replace(`</body>`,()=>n+`</body>`):t+n},M=`https://static-server.tail0ea3a8.ts.net/webhook/static-os-nudge`.replace(/static-os-nudge$/,`static-os-design-page`),fe=()=>!!M&&!!r;async function pe(e){if(!M)throw Error(`no-engine`);let t=r?.currentUser;if(!t)throw Error(`signed-out`);let n=await fetch(M,{method:`POST`,body:new URLSearchParams({token:await t.getIdToken(),id:e})}),i=await n.text();if(n.status===404)throw Error(`missing`);if(!n.ok||!/<html/i.test(i.slice(0,400))){let e=``;try{e=String(JSON.parse(i).error||``)}catch{}throw Error(e||`engine ${n.status}`)}return i}function me(e,t,n,r,i,a={}){let o=D(a.gifts),s=O(a.order,t),c=k(a.texts),l=ce(a.lines);return{parts:oe(e),...Object.keys(o).length?{gifts:o}:{},...s.length?{order:s}:{},...Object.keys(c).length?{texts:c}:{},...l.length?{lines:l}:{},n:Math.max(1,Math.min(8,Math.round(t))),fix:n.slice(0,2e3),at:Date.now(),by:r,byName:i.slice(0,200)}}var he=/^(?:\d{2}(?:\.\d)?(?:″|”|"|''|in|inch)|\d{2,3}hz|\d+(?:\.\d+)?ms|qhd|fhd|uhd|wqhd|uwqhd|4k|2k|ips|va|tn|oled|qd-oled|w-?oled)$/i,ge=e=>/\b(?:rtx|gtx|rx|arc|geforce|radeon)\b/i.test(e)&&!/\b(?:laptop|notebook|ssd|nvme|ddr[345]|ryzen|core)\b/i.test(e),_e=/^(?:rtx|gtx|rx|arc|ti|xt|xtx|gre|super|[ab]?\d{3,4}(?:ti|xt|xtx)?|[([]?\d{1,2}GB?[)\]]?,?)$/i,ve=[/^[([]?G?DDR\d\w*[)\]]?,?$/i,/^(?:graphics?|video|vga|cards?|edition)$/i];function N(e,t){if(e.length<=t||!ge(e.join(` `)))return e.slice(0,t);let n=e.join(` `).replace(/\b(\d{1,2})\s+(GB?)\b/gi,`$1$2`).split(` `);for(let e of ve)n.length>t&&(n=n.filter(t=>!e.test(t)));for(let e=n.length-1;e>0&&n.length>t;e--)_e.test(n[e])||n.splice(e,1);return n.slice(0,t)}function P(e){return N(e.replace(/\bfast\s+ips\b/gi,`IPS`).replace(/\s+/g,` `).trim().split(` `).filter((e,t)=>!(t>=2&&he.test(e))),7).join(` `).replace(/[\s,\-/|+]+$/,``).replace(/(?:[\s,\-\u2013\u2014/|]+(?:up|to|with|for|and|of)?)+$/i,``)}function F(e){let t=e.replace(/^\s*(?:pc\s*builds?|bundles?|تجميعة|باندل)(?=[\s:\-\u2013\u2014|]|$)\s*[:\-\u2013\u2014|]*\s*/i,``);return t.trim()?t:e}var ye=[/(?<![\d.])\d{2}(?:\.\d)?\s*-?\s*(?:″|”|"|''|′′|inch\b|in\b)/gi,/\b(?:UWQHD|WQHD|QHD|2K|4K|UHD|FHD|Full\s?HD)\b/gi,/\b(?:(?:SS|Fast|Rapid|Nano)[\s-]+)?(?:QD[\s-]?OLED|W-?OLED|OLED|Mini[\s-]?LED|IPS|VA|TN)\b/gi,/\b\d{2,3}\s*hz\b/gi,/\b\d+(?:\.\d+)?\s*ms\b/gi],I=/\b(?:\d{3,4}\s*[x×]\s*\d{3,4}|(?:1080|1440|2160)p)\b/gi,L=[e=>`${parseFloat(e)}"`,e=>/^full/i.test(e)?`FHD`:e.replace(/\s/g,``).toUpperCase().replace(/[X×]/,`x`).replace(/P$/,`p`),e=>e.toUpperCase().replace(/^(FAST|RAPID|NANO)\b/,e=>e[0]+e.slice(1).toLowerCase()).replace(/^MINI/,`Mini`).replace(/^QD OLED/,`QD-OLED`),e=>`${parseInt(e,10)}Hz`,e=>`${parseFloat(e)}ms`];function be(e){let t=e.replace(/\s+/g,` `).trim(),n=e=>{let n=t.match(e)??[];return t=t.replace(e,` `),[...n]},r=ye.map(n),i=n(I);r[1].length||(r[1]=i.slice(0,1));let a=r.map((e,t)=>(t===2?e:e.slice(0,1)).map(L[t]).join(` `)).filter(Boolean).join(` `);return t=t.replace(/[([]\s*[)\]]/g,` `).replace(/\s+/g,` `).replace(/(?:[\s,\-\u2013\u2014/|]+(?:up|to|with|for|and|of)?)+$/i,``).trim(),{model:t,specs:a}}var R=e=>/monitor/i.test(e.category)&&!/\b(?:arm|stand|mount|holder)\b/i.test(e.name),z=e=>e.replace(/\s+/g,` `).trim(),B=e=>z(e).toLowerCase(),V=(e,t)=>{let n=z(m(e[t]));if(R(e[t])){let t=be(e.length>1?n:F(n));return z(`${e.length>1?P(t.model):t.model} ${t.specs}`)}return e.length>1?P(n):z(F(n))},xe=(e,t)=>e.posterNames?.find(n=>B(n.for)===B(m(e.items[t])))?.name??V(e.items,t);function Se(e,t,n){let r=z(m(e.items[t])),i=(e.posterNames??[]).filter(e=>B(e.for)!==B(r));return n===null?i:[...i,{for:r,name:n}]}function Ce(e){let t=[];return e.items.forEach((n,r)=>{let i=z(m(n)),a=z(e.posterNames?.find(e=>B(e.for)===B(i))?.name??``);a&&a!==V(e.items,r)&&!t.some(e=>B(e.for)===B(i))&&t.push({for:i,name:a})}),t}var H=e=>!e.kind&&p(`designs.hand`)&&!ee(e)&&!!e.posterUrl&&fe(),U=1e3,we={x:0,y:0,s:1,r:0},W=5,Te=.04,Ee=2,G=e=>typeof e==`number`?String(e+1):e;function K(e,t){let n=t.r*Math.PI/180,r=e.left+e.width/2-e.ox,i=e.top+e.height/2-e.oy;return{cx:e.ox+t.s*(r*Math.cos(n)-i*Math.sin(n))+t.x,cy:e.oy+t.s*(r*Math.sin(n)+i*Math.cos(n))+t.y,w:e.width*t.s,h:e.height*t.s,r:t.r}}function De(e,t,n){let r=K(e,t),i=K(e,n);return{...n,x:n.x+r.cx-i.cx,y:n.y+r.cy-i.cy}}function Oe(e,t){let n=e=>{let t=e.r*Math.PI/180,n=Math.abs(Math.cos(t)),r=Math.abs(Math.sin(t));return{x:(e.w*n+e.h*r)/2,y:(e.w*r+e.h*n)/2}},r=n(e),i=n(t);return Math.abs(e.cx-t.cx)<r.x+i.x&&Math.abs(e.cy-t.cy)<r.y+i.y}function q({post:e,className:t=`btn`}){let[n,r]=(0,_.useState)(!1);return H(e)?(0,v.jsxs)(v.Fragment,{children:[(0,v.jsxs)(`button`,{className:t,onClick:()=>r(!0),children:[(0,v.jsx)(i,{name:`move`,size:18}),d(`Edit by hand`)]}),n&&(0,v.jsx)(Ae,{post:e,onClose:()=>r(!1)})]}):null}function ke(e,t){let n=e.build?[]:e.items.map(e=>e.name).filter(Boolean);return Array.from({length:t},(r,i)=>`${i+1}. ${n.length===t?n[i]:`${d(e.build?`Part`:`Product`)} ${i+1}`}`)}function Ae({post:e,onClose:t,load:n=pe}){let[r,a]=(0,_.useState)(null),[o,s]=(0,_.useState)(``),[h,ee]=(0,_.useState)(null),[te,ne]=(0,_.useState)(``),[y,b]=(0,_.useState)({}),[x,S]=(0,_.useState)({}),[C,w]=(0,_.useState)([]),[re,ie]=(0,_.useState)({}),[T,se]=(0,_.useState)([]),[A,j]=(0,_.useState)({}),[M,fe]=(0,_.useState)(0),[he,ge]=(0,_.useState)(!1),[_e,ve]=(0,_.useState)(560),N=(0,_.useRef)(null),P=(0,_.useRef)(null),F=(0,_.useRef)(null),ye=(0,_.useRef)(!1),I=p(`designs.gift`),L=p(`designs.editor`),be=p(`posters.names`),R=h?.length??0,z=_e/U;(0,_.useEffect)(()=>{let t=!0;return n(e.id).then(e=>t&&a(de(e)),e=>t&&s(e.message||`error`)),()=>{t=!1}},[e.id,n]),(0,_.useEffect)(()=>{let e=P.current;if(!e)return;let t=()=>ve(Math.max(240,Math.min(640,e.clientWidth)));t();let n=new ResizeObserver(t);return n.observe(e),()=>n.disconnect()},[r]);let B=(0,_.useCallback)(e=>N.current?.contentWindow?.postMessage(e,`*`),[]);(0,_.useEffect)(()=>{if(!r)return;let t=0,n=t=>{if(t.source!==N.current?.contentWindow)return;let n=t.data||{};if(n.type===`hello`&&B({type:`boxes`}),n.type===`boxes`&&Array.isArray(n.boxes)&&n.boxes.length&&(ee(n.boxes),ne(String(n.fix||``)),ie(n.texts??{}),se(e=>JSON.stringify(e)===JSON.stringify(n.lines??[])?e:n.lines??[]),!ye.current)){ye.current=!0;let t=e.hand;t&&t.n===n.boxes.length&&(b({...oe(t.parts||{}),...k(t.texts)}),w(O(t.order,t.n)),S(D(t.gifts)))}};window.addEventListener(`message`,n);let i=setInterval(()=>{++t>20?clearInterval(i):B({type:`boxes`})},400);return()=>{window.removeEventListener(`message`,n),clearInterval(i)}},[r,B,e.hand]);let xe=(0,_.useMemo)(()=>ue(y,Math.max(1,R),C,y),[y,R,C]);(0,_.useEffect)(()=>{h&&B({type:`css`,css:xe})},[xe,h,B]),(0,_.useEffect)(()=>{h&&B({type:`gifts`,gifts:x})},[x,h,B]);let H=!e.build&&!(e.variants&&e.title)&&T.length===e.items.length,q=e.hand&&e.hand.n===R?e.hand:null,Ae=(e,t)=>e.replace(/\s+/g,` `).trim().toLowerCase()===t.replace(/\s+/g,` `).trim().toLowerCase(),je=t=>(H?e.posterNames?.find(n=>Ae(n.for,m(e.items[t])))?.name:q?.lines?.find(e=>Ae(e.for,T[t]))?.name)??``,Me=t=>H&&je(t)?V(e.items,t):T[t],Ne=e=>(A[e]??je(e))||Me(e),Pe=T.map((e,t)=>({for:e,name:Ne(t)})),Fe=JSON.stringify(Pe);(0,_.useEffect)(()=>{Fe!==`[]`&&B({type:`lines`,lines:JSON.parse(Fe)})},[Fe,B]);let Ie=e=>(typeof e==`number`?h?.[e]:re[e])??null,J=e=>y[G(e)]??we,Y=(e,t)=>{let n=E(typeof e==`number`?t:{...t,r:0});b(t=>{let r={...t};return n?r[G(e)]=n:delete r[G(e)],r})},Le=(e,t)=>S(n=>D({...n,[String(e+1)]:t})),Re=(e,t,n)=>{let r={...t,s:Math.min(ae.sMax,Math.max(ae.sMin,n))},i=Ie(e);return typeof e==`number`||!i?r:De(i,t,r)},X=e=>h&&Y(M,e(J(M))),ze=e=>X(t=>Re(M,t,t.s+e)),Be=(0,_.useMemo)(()=>{let e=(h??[]).map((e,t)=>t+1).sort((e,t)=>h[e-1].z-h[t-1].z||e-t);return C.length===e.length?C:e},[h,C]),Ve=e=>{if(!h||typeof M!=`number`)return null;let t=K(h[M],J(M));return le(Be,M,e,e=>Oe(t,K(h[e],J(e))))},Z=Ve(1),He=Ve(-1),Ue=e=>{let t=P.current.getBoundingClientRect();return{x:(e.clientX-t.left)/z,y:(e.clientY-t.top)/z}},We=(e,t)=>n=>{let r=Ie(t);if(!r)return;n.preventDefault(),n.stopPropagation(),n.currentTarget.setPointerCapture?.(n.pointerId),fe(t);let i=Ue(n),a=J(t),o=K(r,a);F.current={kind:e,i:t,px:i.x,py:i.y,cx:o.cx,cy:o.cy,q:a}},Ge=e=>{let t=F.current;if(!t)return;let n=Ue(e);if(t.kind===`move`)Y(t.i,{...t.q,x:t.q.x+n.x-t.px,y:t.q.y+n.y-t.py});else if(t.kind===`size`){let e=Math.hypot(t.px-t.cx,t.py-t.cy)||1;Y(t.i,Re(t.i,t.q,t.q.s*(Math.hypot(n.x-t.cx,n.y-t.cy)/e)))}else{let e=(Math.atan2(n.y-t.cy,n.x-t.cx)-Math.atan2(t.py-t.cy,t.px-t.cx))*(180/Math.PI),r=t.q.r+e;for(;r>180;)r-=360;for(;r<-180;)r+=360;Y(t.i,{...t.q,r:Math.abs(r)<1.5?0:r})}},Ke=()=>{F.current=null},qe=e=>{let t=e.key,n=e.shiftKey?20:1;if(t===`ArrowLeft`)X(e=>({...e,x:e.x-n}));else if(t===`ArrowRight`)X(e=>({...e,x:e.x+n}));else if(t===`ArrowUp`)X(e=>({...e,y:e.y-n}));else if(t===`ArrowDown`)X(e=>({...e,y:e.y+n}));else return;e.preventDefault()},Je={gifts:x,order:C,texts:y,lines:H||!T.length?q?.lines??[]:T.map((e,t)=>({for:e,name:A[t]??je(t)}))},Ye=H?Ce({items:e.items,posterNames:Object.entries(A).reduce((t,[n,r])=>Se({items:e.items,posterNames:t},Number(n),r.trim()?r:null),e.posterNames??[])}):e.posterNames??[],Xe=H&&JSON.stringify(Ye)!==JSON.stringify(Ce(e)),Ze=(e,t)=>JSON.stringify([oe(e),D(t.gifts),O(t.order,R),k(t.texts),ce(t.lines)]),Qe=!!h&&(Xe||Ze(y,Je)!==Ze(q?.parts??{},q??{})),$e=()=>{if(!h)return;ge(!0);let n=me(y,R,te,f(),l(),Je);u.updatePost(e.id,{hand:n,...Xe?{posterNames:Ye}:{},feedback:`Redo`,...e.offer===`Rejected`?{offer:``}:{}}).then(()=>{c(d(`Making the design again with your changes`)),t()},e=>c(e?.code===`permission-denied`?d(`The database refused this save. The newest rules file may not be published in Firebase yet.`):d(`Could not save. Try again.`))).finally(()=>ge(!1))},et=ke(e,R),Q=J(M),tt=typeof M==`number`,$=[...(h??[]).map((e,t)=>t),...L?[`name`,`price`].filter(e=>re[e]):[]],nt=e=>!!y[G(e)]||I&&!!x[G(e)],rt=()=>{b(e=>L?{}:{...k(e)}),L&&w([]),I&&S({}),be&&j(Object.fromEntries(T.map((e,t)=>[t,``])))},it=(0,v.jsxs)(v.Fragment,{children:[(0,v.jsxs)(`button`,{className:`btn btn-primary`,disabled:!Qe||he,onClick:$e,children:[(0,v.jsx)(i,{name:`check`,size:18}),d(`Save and make the design`)]}),(0,v.jsx)(`button`,{className:`btn btn-ghost`,onClick:t,children:d(`Cancel`)})]});return(0,v.jsx)(g,{title:d(`Edit by hand`),onClose:t,footer:it,wide:!0,children:(0,v.jsxs)(`div`,{className:`hand-edit`,children:[(0,v.jsxs)(`div`,{className:`hand-stage`,ref:P,style:{height:_e},tabIndex:0,onKeyDown:qe,"aria-label":d(`Design`),children:[!r&&!o&&(0,v.jsx)(`p`,{className:`muted hand-wait`,children:d(`Opening the design…`)}),o&&(0,v.jsx)(`p`,{className:`alert hand-wait`,children:o===`missing`?d(`This design was made before hand editing. Press Redo once; after that it can be edited by hand.`):`${d(`Could not open the design`)}: ${o}`}),r&&(0,v.jsx)(`div`,{className:`hand-frame`,style:{width:U,height:U,transform:`scale(${z})`},children:(0,v.jsx)(`iframe`,{ref:N,title:d(`Design`),srcDoc:r,sandbox:`allow-scripts`,width:U,height:U})}),r&&!h&&(0,v.jsx)(`p`,{className:`muted hand-wait`,children:d(`Opening the design…`)}),h&&(0,v.jsx)(`div`,{className:`hand-over`,onPointerMove:Ge,onPointerUp:Ke,onPointerCancel:Ke,children:$.map(e=>{let t=Ie(e);if(!t)return null;let n=K(t,J(e)),r=e===M,i=typeof e!=`number`;return(0,v.jsx)(`div`,{className:`hand-box${r?` on`:``}${i?` text`:``}`,onPointerDown:We(`move`,e),style:{left:(n.cx-n.w/2)*z,top:(n.cy-n.h/2)*z,width:n.w*z,height:n.h*z,transform:`rotate(${n.r}deg)`,zIndex:r?20:i?19:1+Be.indexOf(e+1)},children:r&&(0,v.jsxs)(v.Fragment,{children:[(0,v.jsx)(`span`,{className:`hand-size`,onPointerDown:We(`size`,e),"aria-label":d(`Bigger or smaller`)}),!i&&(0,v.jsx)(`span`,{className:`hand-turn`,onPointerDown:We(`turn`,e),"aria-label":d(`Turn`)})]})},e)})})]}),(0,v.jsxs)(`div`,{className:`hand-tools form`,children:[(0,v.jsx)(`p`,{className:`hint`,children:d(`Drag anything on the poster to move it and pull its corner to make it bigger or smaller. The round handle turns a product. Arrow keys move it a little.`)}),$.length>1&&(0,v.jsxs)(`label`,{children:[(0,v.jsx)(`span`,{children:d(`Selected`)}),(0,v.jsxs)(`select`,{value:M,onChange:e=>fe(/^\d+$/.test(e.target.value)?Number(e.target.value):e.target.value),children:[et.map((e,t)=>(0,v.jsx)(`option`,{value:t,children:e},t)),$.includes(`name`)&&(0,v.jsx)(`option`,{value:`name`,children:d(`Name text`)}),$.includes(`price`)&&(0,v.jsx)(`option`,{value:`price`,children:d(`Price`)})]})]}),L&&R>1&&tt&&(0,v.jsxs)(`div`,{className:`actions`,children:[(0,v.jsxs)(`button`,{className:`btn`,disabled:!Z,onClick:()=>Z&&w(Z),children:[(0,v.jsx)(i,{name:`up`,size:18}),d(`Bring forward`)]}),(0,v.jsxs)(`button`,{className:`btn`,disabled:!He,onClick:()=>He&&w(He),children:[(0,v.jsx)(i,{name:`down`,size:18}),d(`Send backward`)]})]}),I&&tt&&(0,v.jsxs)(`label`,{children:[(0,v.jsx)(`span`,{children:d(`Show as a gift`)}),(0,v.jsxs)(`select`,{value:x[G(M)]??``,disabled:!h,onChange:e=>Le(M,e.target.value),children:[(0,v.jsx)(`option`,{value:``,children:d(`None`)}),(0,v.jsx)(`option`,{value:`ribbon`,children:d(`Red ribbon (big products)`)}),(0,v.jsx)(`option`,{value:`box`,children:d(`In a gift box (small products)`)})]})]}),(0,v.jsxs)(`div`,{className:`hand-pad`,role:`group`,"aria-label":d(`Move`),children:[(0,v.jsx)(`button`,{className:`icon-btn`,disabled:!h,onClick:()=>X(e=>({...e,y:e.y-W})),"aria-label":d(`Move up`),children:(0,v.jsx)(i,{name:`up`})}),(0,v.jsx)(`button`,{className:`icon-btn`,disabled:!h,onClick:()=>X(e=>({...e,x:e.x-W})),"aria-label":d(`Move left`),children:(0,v.jsx)(i,{name:`left`})}),(0,v.jsx)(`button`,{className:`icon-btn`,disabled:!h,onClick:()=>X(e=>({...e,x:e.x+W})),"aria-label":d(`Move right`),children:(0,v.jsx)(i,{name:`right`})}),(0,v.jsx)(`button`,{className:`icon-btn`,disabled:!h,onClick:()=>X(e=>({...e,y:e.y+W})),"aria-label":d(`Move down`),children:(0,v.jsx)(i,{name:`down`})})]}),(0,v.jsxs)(`div`,{className:`actions`,children:[(0,v.jsxs)(`button`,{className:`btn`,disabled:!h,onClick:()=>ze(-.04),children:[(0,v.jsx)(i,{name:`minus`,size:18}),d(`Smaller`)]}),(0,v.jsxs)(`button`,{className:`btn`,disabled:!h,onClick:()=>ze(Te),children:[(0,v.jsx)(i,{name:`plus`,size:18}),d(`Bigger`)]})]}),tt&&(0,v.jsxs)(`div`,{className:`actions`,children:[(0,v.jsxs)(`button`,{className:`btn`,disabled:!h,onClick:()=>X(e=>({...e,r:e.r-Ee})),children:[(0,v.jsx)(i,{name:`turnl`,size:18}),d(`Turn left`)]}),(0,v.jsxs)(`button`,{className:`btn`,disabled:!h,onClick:()=>X(e=>({...e,r:e.r+Ee})),children:[(0,v.jsx)(i,{name:`redo`,size:18}),d(`Turn right`)]})]}),h&&(0,v.jsxs)(`p`,{className:`muted small`,dir:`ltr`,children:[Math.round(Q.s*100),`% · `,Q.r,`° · `,Math.round(Q.x),`, `,Math.round(Q.y)]}),be&&T.length>0&&h&&(0,v.jsxs)(`div`,{className:`hand-names`,children:[(0,v.jsx)(`span`,{className:`hand-head`,children:d(e.build?`Lines on the poster`:T.length>1?`Names on the poster`:`Name on the poster`)}),T.map((e,t)=>(0,v.jsxs)(`div`,{className:`hand-name`,children:[(0,v.jsx)(`input`,{dir:`auto`,maxLength:100,"aria-label":`${d(`Name on the poster`)} ${t+1}`,value:A[t]??Ne(t),placeholder:Me(t),onChange:e=>j(n=>({...n,[t]:e.target.value}))}),Ne(t)!==Me(t)&&(0,v.jsx)(`button`,{type:`button`,className:`icon-btn`,title:d(`Use the automatic name`),"aria-label":`${d(`Use the automatic name`)}: ${e}`,onClick:()=>j(e=>({...e,[t]:``})),children:(0,v.jsx)(i,{name:`redo`,size:16})})]},t))]}),(0,v.jsxs)(`div`,{className:`actions`,children:[(0,v.jsx)(`button`,{className:`btn btn-ghost`,disabled:!h||!nt(M),onClick:()=>{Y(M,we),I&&typeof M==`number`&&Le(M,``)},children:d(`Put this one back`)}),(0,v.jsx)(`button`,{className:`btn btn-ghost`,disabled:!h,onClick:rt,children:d(`Put all back`)})]}),(0,v.jsx)(`p`,{className:`hint`,children:d(`Make all your changes first, then save once: the poster is made again with all of them. They stay for later redos too.`)})]})]})})}export{xe as a,x as c,ne as d,te as f,R as i,C as l,V as n,Se as o,y as p,Ce as r,w as s,q as t,b as u};