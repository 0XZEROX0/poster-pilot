import{r as e}from"./rolldown-runtime-XKyaHtl9.js";import{a as t,t as n}from"./react-C2ZZQvfb.js";import{tt as r}from"./prices-BAh3SBz-.js";import{A as i,In as a,Ln as o,Tn as s,V as c,Vn as l,Wn as u,Yt as d,an as f,c as p,n as m,q as h,s as g,t as _}from"./store-BL8S0pWn.js";import{n as v}from"./PostRow-Sl0GTP46.js";import{t as ee}from"./Sheet-DQN0Lb7p.js";import{r as y}from"./SendTo-_ZVs-AbC.js";import{h as b}from"./bundles-2oiOKEzS.js";var x=e(t(),1),S=n(),C=()=>d.some(e=>_(e)),w=e=>m.updatePost(e.id,{priceIgnored:u(e)}).then(()=>c(h(`Ignored. Undo it from the post.`))),T=e=>m.updatePost(e.id,{priceIgnored:``}).then(()=>c(h(`The warning shows again`)));function te({data:e,onOpen:t,open:n=!1}){let[r,a]=(0,x.useState)(n),o=l(e.posts,e.products);if(!o.length)return null;let s=C();return(0,S.jsxs)(`section`,{className:`alert price-check`,role:`status`,children:[(0,S.jsxs)(`b`,{children:[(0,S.jsx)(i,{name:`fix`,size:18}),o.length===1?h(`1 post has no Price before`):h(`{n} posts have no Price before`).replace(`{n}`,String(o.length)),(0,S.jsx)(`button`,{className:`link price-check-toggle`,onClick:()=>a(!r),children:h(r?`Hide`:`Show`)})]}),(0,S.jsx)(`p`,{children:h(`An item in it is not in the price list under that exact name, so the old price cannot show on the poster. Open it to pick the right product.`)}),r&&(0,S.jsx)(`div`,{className:`list`,children:o.map(e=>(0,S.jsxs)(`div`,{className:`price-check-row`,children:[(0,S.jsx)(v,{post:e,onOpen:t}),s&&(0,S.jsxs)(`button`,{className:`btn btn-ghost btn-small`,onClick:()=>w(e),title:h(`Fine without a Price before`),children:[(0,S.jsx)(i,{name:`close`,size:16}),h(`Ignore`)]})]},e.id))})]})}var E=e=>!e.kind&&_(`designs.redonote`)&&!y(e),ne=(e,t)=>({redoAsk:{note:t.trim().slice(0,1e3),at:Date.now(),by:g(),byName:p()},feedback:`Redo`,...e.offer===`Rejected`?{offer:``}:{}});function D(e,t,{label:n=`Redo`,className:r=`btn`,plainOk:a=!0}={}){let[o,s]=(0,x.useState)(!1),[c,l]=(0,x.useState)(``),[u,d]=(0,x.useState)(!1),f=E(e),p=e=>{d(!0),Promise.resolve(t(e)).then(()=>{s(!1),l(``)},()=>{}).finally(()=>d(!1))};if(!f)return{button:a?(0,S.jsxs)(`button`,{className:r,onClick:()=>p(),children:[(0,S.jsx)(i,{name:`redo`,size:18}),h(n)]}):null,form:null};let m=(0,S.jsxs)(`button`,{className:r,onClick:()=>{l(``),s(!0)},children:[(0,S.jsx)(i,{name:`redo`,size:18}),h(n)]}),g=!c.trim();return{button:m,form:o&&(0,S.jsxs)(`div`,{className:`form send-to`,children:[(0,S.jsxs)(`label`,{children:[(0,S.jsx)(`span`,{children:h(`What should change in the design? (optional)`)}),(0,S.jsx)(`textarea`,{dir:`auto`,rows:3,maxLength:1e3,value:c,autoFocus:!0,placeholder:h(`For example: scale the CPU up a little`),onChange:e=>l(e.target.value)})]}),(0,S.jsx)(`p`,{className:`hint`,children:h(g?a?`Leave it empty to just make the design again.`:`Type what should change.`:`Claude reads your note and the poster, and the design is made again with it.`)}),(0,S.jsxs)(`div`,{className:`actions`,children:[(0,S.jsxs)(`button`,{className:`btn btn-primary`,disabled:u||g&&!a,onClick:()=>p(g?void 0:ne(e,c)),children:[(0,S.jsx)(i,{name:`redo`,size:18}),h(g?`Redo`:`Redo with instructions`)]}),(0,S.jsx)(`button`,{className:`btn btn-ghost`,onClick:()=>s(!1),children:h(`Cancel`)})]})]})}}function O({post:e}){let t=e.redoAsk,[n]=(0,x.useState)(()=>Date.now());if(!t||!t.note||n-Number(t.at||0)>2592e5)return null;let r=e.tweaks,i=r&&String(r.askAt??``)===String(t.at);return(0,S.jsxs)(`div`,{className:`hint redo-note-result`,dir:`auto`,children:[(0,S.jsxs)(`b`,{children:[h(`Your note`),`:`]}),` `,t.note,!i&&(0,S.jsxs)(S.Fragment,{children:[(0,S.jsx)(`br`,{}),(0,S.jsx)(`span`,{className:`muted`,children:h(`Waiting for the design to be made again…`)})]}),i&&r.summary&&(0,S.jsxs)(S.Fragment,{children:[(0,S.jsx)(`br`,{}),(0,S.jsxs)(`b`,{children:[h(`What was changed`),`:`]}),` `,r.summary]}),i&&r.cannot&&(0,S.jsxs)(S.Fragment,{children:[(0,S.jsx)(`br`,{}),(0,S.jsxs)(`b`,{children:[h(`What could not be done`),`:`]}),` `,r.cannot]})]})}var re=`// "Gift" for a product (Edit by hand, perm designs.gift): a red ribbon tied around it, or an open gift box it comes out of.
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
// __handLines() gives the lines of the name block as the poster made them (the smaller line under a shared name last); __handText([{ for: line, name: text }]) shows typed lines
// instead of them, and fits the name into its area again. A moved or resized name or price (CSS under body.hand-text) is shown
// only after the page has placed its texts and products, because those steps measure the texts; __plain(el) measures without it.
(function () {
  var base = null, small = '', done = false, changed = false;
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
    var hl = !!document.querySelector('.name.bspec'), mon = window.__monLines || [], html = (small ? b.slice(0, -1) : b).map(function (l, i) {
      var t = own[l.toLowerCase()] || l;
      if (t !== l) any = true;
      if (window.__monLine && mon.indexOf(i) >= 0) return window.__monLine(t); // a monitor: its specs under the model (Apply Fixed Layout)
      return hl ? esc(t).split(' ').map(function (w) { return /\\d/.test(w) ? '<span class="hl">' + w + '</span>' : w; }).join(' ') : esc(t);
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
`,ae={move:1e3,sMin:.2,sMax:3,turn:180},k=(e,t,n,r)=>{let i=Number(e);return Number.isFinite(i)?Math.min(n,Math.max(t,i)):r};function A(e){if(!e||typeof e!=`object`)return null;let t=ae,n=Math.round(k(e.x,-t.move,t.move,0)*10)/10,r=Math.round(k(e.y,-t.move,t.move,0)*10)/10,i=Math.round(k(e.s,t.sMin,t.sMax,1)*1e3)/1e3,a=Math.round(k(e.r,-t.turn,t.turn,0)*10)/10;return!n&&!r&&i===1&&!a?null:{x:n,y:r,s:i,r:a}}function oe(e){let t={};for(let n=1;n<=8;n++){let r=A(e[String(n)]);r&&(t[String(n)]=r)}return t}function se(e){let t={};for(let n=1;n<=8;n++){let r=e?.[String(n)];(r===`ribbon`||r===`box`)&&(t[String(n)]=r)}return t}function ce(e,t){if(t<2||t>8||!Array.isArray(e)||e.length!==t)return[];let n=e.map(Number);return n.every(e=>Number.isInteger(e)&&e>=1&&e<=t)&&new Set(n).size===t?n:[]}function j(e){let t={};for(let n of[`name`,`price`]){let r=A(e?.[n]?{...e[n],r:0}:null);r&&(t[n]=r)}return t}var le=e=>String(e??``).replace(/\s+/g,` `).trim();function ue(e){let t=[];for(let n of e??[]){let e=le(n?.for).slice(0,300),r=le(n?.name).slice(0,200);e&&r&&e!==r&&t.length<10&&!t.some(t=>t.for===e)&&t.push({for:e,name:r})}return t}function de(e,t,n,r){let i=e.indexOf(t+1);if(i<0)return null;for(let a=i+n;a>=0&&a<e.length;a+=n){if(!r(e[a]-1))continue;let n=e.filter(e=>e!==t+1);return n.splice(a,0,t+1),n}return null}function fe(e,t,n,r){let i=e||{},a=e=>`translate:`+e.x+`px `+e.y+`px !important;scale:`+e.s+` !important;rotate:`+e.r+`deg !important;`,o=``;if(t<=1){let e=A(i[1]);e&&(o+=`.stage:not(.mstage)>*{`+a(e)+`transform-origin:50% 100% !important}`,o+=e.y<-2||e.r?`.reflclip{display:none !important}`:`.reflbox{translate:`+e.x+`px `+e.y+`px !important;scale:`+e.s+` !important;transform-origin:50% 0 !important}`,o+=`.shadow{translate:`+e.x+`px 0px !important;scale:`+e.s+` !important}`)}else{for(let e=1;e<=Math.min(8,t);e++){let t=A(i[String(e)]);t&&(o+=`.mstage .pitem:nth-child(`+e+` of .pitem){`+a(t)+`}`)}ce(n,t).forEach((e,t)=>{o+=`.mstage .pitem:nth-child(`+e+` of .pitem){z-index:`+(t+1)+` !important}`})}let s=j(r);return s.name&&(o+=`body.hand-text .name{`+a(s.name)+`}`),s.price&&(o+=`body.hand-text .prices{`+a(s.price)+`}`),o}var M=`<script>(function(){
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
function swap(i,src){var el=targets()[i],im=el&&el.querySelector('img.product');if(!im)return;
if(!im.__own)im.__own={src:im.getAttribute('src'),data:im.getAttribute('data-src')};
im.setAttribute('src',src||im.__own.src);if(!src&&im.__own.data)im.setAttribute('data-src',im.__own.data);else im.removeAttribute('data-src');
var rest=Array.prototype.slice.call(document.querySelectorAll('img.mp')).filter(function(m){return m!==im;}),mark='function sync'+'()';
rest.forEach(function(m){m.classList.remove('mp');});
Array.prototype.slice.call(document.scripts).forEach(function(s){if(s.textContent.indexOf(mark)<0)return;var n=document.createElement('script');n.textContent=s.textContent;document.body.appendChild(n);n.remove();});
rest.forEach(function(m){m.classList.add('mp');});}
window.addEventListener('message',function(e){var d=e.data||{};
if(d.type==='photo'){swap(Number(d.i),String(d.src||''));}
if(d.type==='css'){st.textContent=String(d.css||'');}
if(d.type==='gifts'&&window.__gift){window.__gift(d.gifts||{});}
if(d.type==='lines'&&window.__handText){window.__handText(d.lines||[]);}
if(d.type==='boxes'||d.type==='lines'){var t=targets(),one=!document.querySelector('.mstage .pitem');parent.postMessage({type:'boxes',n:t.length,boxes:t.map(function(el){return box(el,one);}),texts:{name:textBox('.name'),price:textBox('.prices')},lines:window.__handLines?window.__handLines():[],fix:window.__BUILD_FIX?JSON.stringify(window.__BUILD_FIX):'',ready:document.readyState==='complete'},'*');}
});
parent.postMessage({type:'hello'},'*');
})();<\/script>`,pe=e=>e.replace(`r2=sp.getBoundingClientRect()`,`r2=(window.__plain?window.__plain(sp):sp.getBoundingClientRect())`),me=e=>{let t=pe(e.replace(/<script id="(?:gift|hand-text)-code">[\s\S]*?<\/script>/g,``)),n=`<script id="gift-code">${re}<\/script><script id="hand-text-code">${ie}<\/script>${M}`;return t.includes(`</body>`)?t.replace(`</body>`,()=>n+`</body>`):t+n},N=`https://static-server.tail0ea3a8.ts.net/webhook/static-os-nudge`,P=N.replace(/static-os-nudge$/,`static-os-design-page`),F=()=>!!P&&!!r;async function he(e){if(!P)throw Error(`no-engine`);let t=r?.currentUser;if(!t)throw Error(`signed-out`);let n=await fetch(P,{method:`POST`,body:new URLSearchParams({token:await t.getIdToken(),id:e})}),i=await n.text();if(n.status===404)throw Error(`missing`);if(!n.ok||!/<html/i.test(i.slice(0,400))){let e=``;try{e=String(JSON.parse(i).error||``)}catch{}throw Error(e||`engine ${n.status}`)}return i}var I=N.replace(/static-os-nudge$/,`static-os-cut-photo`),L=new Map;function ge(e,t,n=``){let i=[e,t,n].join(`
`),a=L.get(i);if(a)return a;let o=(async()=>{let i=r?.currentUser;if(!I||!i)throw Error(`no-engine`);let a=await fetch(I,{method:`POST`,body:new URLSearchParams({token:await i.getIdToken(),url:e,name:t,cut:n}),signal:AbortSignal.timeout(9e4)}),o=await a.blob();if(!a.ok||!/^image\//.test(o.type)||o.size<1e3)throw Error(`engine ${a.status}`);return new Promise((e,t)=>{let n=new FileReader;n.onload=()=>e(String(n.result)),n.onerror=()=>t(Error(`read`)),n.readAsDataURL(o)})})();return L.set(i,o),o.catch(()=>L.delete(i)),o}var _e=e=>e.build?b(e.build).map(e=>({name:e.name,slot:e.slot})):e.items.map(e=>({name:e.name}));function ve(e,t){let n=e.tweaks?.parts?.[_e(e)[t]?.slot??`item${t+1}`];return typeof n?.cut==`string`?n.cut:``}function ye(e,t){let n=e=>t[String(e+1)],r=_e(e);return r.some((e,t)=>n(t))?e.build?{partPhotos:{...e.partPhotos,...Object.fromEntries(r.flatMap((e,t)=>n(t)?[[e.slot,n(t)]]:[]))}}:{items:e.items.map((e,t)=>n(t)?{...e,manualPhoto:n(t),nextPhoto:!1}:e)}:{}}function be(e,t,n,r,i,a={}){let o=se(a.gifts),s=ce(a.order,t),c=j(a.texts),l=ue(a.lines);return{parts:oe(e),...Object.keys(o).length?{gifts:o}:{},...s.length?{order:s}:{},...Object.keys(c).length?{texts:c}:{},...l.length?{lines:l}:{},n:Math.max(1,Math.min(8,Math.round(t))),fix:n.slice(0,2e3),at:Date.now(),by:r,byName:i.slice(0,200)}}var xe=/^(?:\d{2}(?:\.\d)?(?:″|”|"|''|in|inch)|\d{2,3}hz|\d+(?:\.\d+)?ms|qhd|fhd|uhd|wqhd|uwqhd|4k|2k|ips|va|tn|oled|qd-oled|w-?oled)$/i,R=e=>/\b(?:rtx|gtx|rx|arc|geforce|radeon)\b/i.test(e)&&!/\b(?:laptop|notebook|ssd|nvme|ddr[345]|ryzen|core)\b/i.test(e),Se=/^(?:rtx|gtx|rx|arc|ti|xt|xtx|gre|super|[ab]?\d{3,4}(?:ti|xt|xtx)?|[([]?\d{1,2}GB?[)\]]?,?)$/i,Ce=[/^[([]?G?DDR\d\w*[)\]]?,?$/i,/^(?:graphics?|video|vga|cards?|edition)$/i];function we(e,t){if(e.length<=t||!R(e.join(` `)))return e.slice(0,t);let n=e.join(` `).replace(/\b(\d{1,2})\s+(GB?)\b/gi,`$1$2`).split(` `);for(let e of Ce)n.length>t&&(n=n.filter(t=>!e.test(t)));for(let e=n.length-1;e>0&&n.length>t;e--)Se.test(n[e])||n.splice(e,1);return n.slice(0,t)}function Te(e){return we(e.replace(/\bfast\s+ips\b/gi,`IPS`).replace(/\s+/g,` `).trim().split(` `).filter((e,t)=>!(t>=2&&xe.test(e))),7).join(` `).replace(/[\s,\-/|+]+$/,``).replace(/(?:[\s,\-\u2013\u2014/|]+(?:up|to|with|for|and|of)?)+$/i,``)}function Ee(e){let t=e.replace(/^\s*(?:pc\s*builds?|bundles?|تجميعة|باندل)(?=[\s:\-\u2013\u2014|]|$)\s*[:\-\u2013\u2014|]*\s*/i,``);return t.trim()?t:e}var De=[/(?<![\d.])\d{2}(?:\.\d)?\s*-?\s*(?:″|”|"|''|′′|inch\b|in\b)/gi,/\b(?:UWQHD|WQHD|QHD|2K|4K|UHD|FHD|Full\s?HD)\b/gi,/\b(?:(?:SS|Fast|Rapid|Nano)[\s-]+)?(?:QD[\s-]?OLED|W-?OLED|OLED|Mini[\s-]?LED|IPS|VA|TN)\b/gi,/\b\d{2,3}\s*hz\b/gi,/\b\d+(?:\.\d+)?\s*ms\b/gi],Oe=/\b(?:\d{3,4}\s*[x×]\s*\d{3,4}|(?:1080|1440|2160)p)\b/gi,ke=[e=>`${parseFloat(e)}"`,e=>/^full/i.test(e)?`FHD`:e.replace(/\s/g,``).toUpperCase().replace(/[X×]/,`x`).replace(/P$/,`p`),e=>e.toUpperCase().replace(/^(FAST|RAPID|NANO)\b/,e=>e[0]+e.slice(1).toLowerCase()).replace(/^MINI/,`Mini`).replace(/^QD OLED/,`QD-OLED`),e=>`${parseInt(e,10)}Hz`,e=>`${parseFloat(e)}ms`];function Ae(e){let t=e.replace(/\s+/g,` `).trim(),n=e=>{let n=t.match(e)??[];return t=t.replace(e,` `),[...n]},r=De.map(n),i=n(Oe);r[1].length||(r[1]=i.slice(0,1));let a=r.map((e,t)=>(t===2?e:e.slice(0,1)).map(ke[t]).join(` `)).filter(Boolean).join(` `);return t=t.replace(/[([]\s*[)\]]/g,` `).replace(/\s+/g,` `).replace(/(?:[\s,\-\u2013\u2014/|]+(?:up|to|with|for|and|of)?)+$/i,``).trim(),{model:t,specs:a}}var z=e=>/monitor/i.test(e.category)&&!/\b(?:arm|stand|mount|holder)\b/i.test(e.name),B=e=>e.replace(/\s+/g,` `).trim(),V=e=>B(e).toLowerCase(),je=(e,t)=>{let n=B(s(e[t]));if(z(e[t])){let t=Ae(e.length>1?n:Ee(n));return B(`${e.length>1?Te(t.model):t.model} ${t.specs}`)}return e.length>1?Te(n):B(Ee(n))},H=(e,t)=>e.posterNames?.find(n=>V(n.for)===V(s(e.items[t])))?.name??je(e.items,t);function Me(e,t,n){let r=B(s(e.items[t])),i=(e.posterNames??[]).filter(e=>V(e.for)!==V(r));return n===null?i:[...i,{for:r,name:n}]}function Ne(e){let t=[];return e.items.forEach((n,r)=>{let i=B(s(n)),a=B(e.posterNames?.find(e=>V(e.for)===V(i))?.name??``);a&&a!==je(e.items,r)&&!t.some(e=>V(e.for)===V(i))&&t.push({for:i,name:a})}),t}var U=12e4;function Pe({post:e,index:t,current:n,chosen:r,onPick:a}){let[o,s]=(0,x.useState)(!1),[c,l]=(0,x.useState)(0),[,u]=(0,x.useState)(0),d=f(e,t),p=!!e.photoChoices&&e.photoChoices.asked>=c&&!e.photoAsk,g=c>0&&!p,_=g&&Date.now()-c>U;(0,x.useEffect)(()=>{if(!g)return;let e=setInterval(()=>u(e=>e+1),5e3);return()=>clearInterval(e)},[g]);async function v(){let t=Date.now();l(t),await m.updatePost(e.id,{photoAsk:t})}function ee(){let t=!o;s(t);let n=!!e.photoAsk&&Date.now()-e.photoAsk<U;t&&!d&&!g&&!n&&v()}let y=e=>(0,S.jsx)(`div`,{className:`photo-grid`,children:e.map(e=>(0,S.jsxs)(`button`,{type:`button`,className:`photo-pick${r===e.src?` chosen`:``}${n===e.src?` current`:``}`,onClick:()=>a(r===e.src?``:e.src),"aria-pressed":r===e.src,children:[(0,S.jsx)(`img`,{src:e.thumb||e.src,alt:``,loading:`lazy`,referrerPolicy:`no-referrer`}),n===e.src&&(0,S.jsx)(`span`,{className:`photo-tag`,children:h(`In use`)})]},e.src))}),b=null;return o&&(b=g||!d&&!p?(0,S.jsx)(`p`,{className:`hint`,children:h(_?`The website check is taking longer than usual. It will show up here when it is done.`:`Looking for this product on the website…`)}):d?.error?(0,S.jsxs)(`p`,{className:`hint`,children:[h(`The website did not answer. Try again in a minute.`),` `,(0,S.jsx)(`button`,{type:`button`,className:`link`,onClick:v,children:h(`Retry`)})]}):d&&d.photos.length?(0,S.jsxs)(S.Fragment,{children:[(0,S.jsxs)(`p`,{className:`hint`,children:[d.photos.length===1?h(`The website has one photo of this product.`):`${h(`Photos on the website`)}: ${d.photos.length}`,d.page&&(0,S.jsxs)(S.Fragment,{children:[` · `,(0,S.jsx)(`a`,{href:d.page,target:`_blank`,rel:`noreferrer`,children:d.product||h(`Open on the website`)})]})]}),y(d.photos)]}):d&&d.near?.length?(0,S.jsxs)(S.Fragment,{children:[(0,S.jsx)(`p`,{className:`hint`,children:h(`This exact product is not on the website. These are the closest ones:`)}),d.near.map(e=>(0,S.jsxs)(`div`,{className:`photo-near`,children:[(0,S.jsx)(`p`,{className:`small`,dir:`auto`,children:e.page?(0,S.jsx)(`a`,{href:e.page,target:`_blank`,rel:`noreferrer`,children:e.product}):e.product}),y(e.photos)]},e.page||e.product))]}):(0,S.jsx)(`p`,{className:`hint`,children:h(`The website has no photos of this product.`)})),(0,S.jsxs)(`div`,{className:`photo-picker`,children:[(0,S.jsxs)(`button`,{type:`button`,className:`btn btn-ghost btn-small`,onClick:ee,"aria-expanded":o,children:[(0,S.jsx)(i,{name:`image`,size:16}),h(o?`Hide website photos`:`Choose a photo from the website`)]}),b,o&&p&&d&&!d.error&&(0,S.jsx)(`button`,{type:`button`,className:`link small`,onClick:v,children:h(`Look again`)})]})}function Fe({name:e,current:t,chosen:n,onPick:r}){let[a,o]=(0,x.useState)(!1),[s,c]=(0,x.useState)(0),[l,u]=(0,x.useState)(null),[d,f]=(0,x.useState)(``),[,p]=(0,x.useState)(0);(0,x.useEffect)(()=>{if(a&&s&&m.versionPhotos)return u(null),f(``),m.versionPhotos(e,u,f)},[a,s,e]);let g=!!l&&l.answered>=l.asked&&!!l.choice,_=a&&!g&&!d,v=_&&s>0&&Date.now()-s>U;if((0,x.useEffect)(()=>{if(!_)return;let e=setInterval(()=>p(e=>e+1),5e3);return()=>clearInterval(e)},[_]),!m.versionPhotos)return null;function ee(){let e=!a;o(e),e&&!g&&c(Date.now())}let y=e=>(0,S.jsx)(`div`,{className:`photo-grid`,children:e.map(e=>(0,S.jsxs)(`button`,{type:`button`,className:`photo-pick${n===e.src?` chosen`:``}${t===e.src?` current`:``}`,onClick:()=>r(n===e.src?``:e.src),"aria-pressed":n===e.src,children:[(0,S.jsx)(`img`,{src:e.thumb||e.src,alt:``,loading:`lazy`,referrerPolicy:`no-referrer`}),t===e.src&&(0,S.jsx)(`span`,{className:`photo-tag`,children:h(`In use`)})]},e.src))}),b=e=>e.map(e=>(0,S.jsxs)(`div`,{className:`photo-near`,children:[(0,S.jsx)(`p`,{className:`small`,dir:`auto`,children:e.page?(0,S.jsx)(`a`,{href:e.page,target:`_blank`,rel:`noreferrer`,children:e.product}):e.product}),y(e.photos)]},e.page||e.product)),C=l?.choice,w=null;return a&&(w=d?(0,S.jsx)(`p`,{className:`hint bad`,children:d}):_?(0,S.jsx)(`p`,{className:`hint`,children:h(v?`The website check is taking longer than usual. It will show up here when it is done.`:`Looking for this product on the website…`)}):C?.error?(0,S.jsxs)(`p`,{className:`hint`,children:[h(`The website did not answer. Try again in a minute.`),` `,(0,S.jsx)(`button`,{type:`button`,className:`link`,onClick:()=>c(Date.now()),children:h(`Retry`)})]}):C&&C.photos.length?(0,S.jsxs)(S.Fragment,{children:[(0,S.jsxs)(`p`,{className:`hint`,children:[C.photos.length===1?h(`The website has one photo of this product.`):`${h(`Photos on the website`)}: ${C.photos.length}`,C.page&&(0,S.jsxs)(S.Fragment,{children:[` · `,(0,S.jsx)(`a`,{href:C.page,target:`_blank`,rel:`noreferrer`,children:C.product||h(`Open on the website`)})]})]}),y(C.photos)]}):C&&C.near?.length?(0,S.jsxs)(S.Fragment,{children:[(0,S.jsx)(`p`,{className:`hint`,children:h(`This exact product is not on the website. These are the closest ones:`)}),b(C.near)]}):(0,S.jsx)(`p`,{className:`hint`,children:h(`The website has no photos of this product.`)})),(0,S.jsxs)(`div`,{className:`photo-picker`,children:[(0,S.jsxs)(`button`,{type:`button`,className:`btn btn-ghost btn-small`,onClick:ee,"aria-expanded":a,children:[(0,S.jsx)(i,{name:`image`,size:16}),h(a?`Hide website photos`:`Choose a photo from the website`)]}),w,a&&g&&C&&!C.error&&(0,S.jsx)(`button`,{type:`button`,className:`link small`,onClick:()=>c(Date.now()),children:h(`Look again`)})]})}var W=e=>!e.kind&&_(`designs.hand`)&&!y(e)&&!!e.posterUrl&&F(),G=1e3,Ie={x:0,y:0,s:1,r:0},Le=5,Re=.04,ze=2,K=e=>typeof e==`number`?String(e+1):e;function q(e,t){let n=t.r*Math.PI/180,r=e.left+e.width/2-e.ox,i=e.top+e.height/2-e.oy;return{cx:e.ox+t.s*(r*Math.cos(n)-i*Math.sin(n))+t.x,cy:e.oy+t.s*(r*Math.sin(n)+i*Math.cos(n))+t.y,w:e.width*t.s,h:e.height*t.s,r:t.r}}function Be(e,t,n){let r=q(e,t),i=q(e,n);return{...n,x:n.x+r.cx-i.cx,y:n.y+r.cy-i.cy}}function Ve(e,t){let n=e=>{let t=e.r*Math.PI/180,n=Math.abs(Math.cos(t)),r=Math.abs(Math.sin(t));return{x:(e.w*n+e.h*r)/2,y:(e.w*r+e.h*n)/2}},r=n(e),i=n(t);return Math.abs(e.cx-t.cx)<r.x+i.x&&Math.abs(e.cy-t.cy)<r.y+i.y}function He({post:e,className:t=`btn`}){let[n,r]=(0,x.useState)(!1);return W(e)?(0,S.jsxs)(S.Fragment,{children:[(0,S.jsxs)(`button`,{className:t,onClick:()=>r(!0),children:[(0,S.jsx)(i,{name:`move`,size:18}),h(`Edit by hand`)]}),n&&(0,S.jsx)(J,{post:e,onClose:()=>r(!1)})]}):null}function Ue(e,t){let n=_e(e).map(e=>e.name).filter(Boolean);return Array.from({length:t},(r,i)=>`${i+1}. ${n.length===t?n[i]:`${h(e.build?`Part`:`Product`)} ${i+1}`}`)}function J({post:e,onClose:t,load:n=he,cut:r=ge}){let[l,u]=(0,x.useState)(null),[d,v]=(0,x.useState)(``),[y,b]=(0,x.useState)(null),[C,w]=(0,x.useState)(``),[T,te]=(0,x.useState)({}),[E,ne]=(0,x.useState)({}),[D,O]=(0,x.useState)([]),[re,ie]=(0,x.useState)({}),[k,le]=(0,x.useState)([]),[M,pe]=(0,x.useState)({}),[N,P]=(0,x.useState)({}),[F,I]=(0,x.useState)({}),L=(0,x.useRef)({}),xe=(0,x.useRef)(0),[R,Se]=(0,x.useState)(0),[Ce,we]=(0,x.useState)(!1),[Te,Ee]=(0,x.useState)(560),De=(0,x.useRef)(null),Oe=(0,x.useRef)(null),ke=(0,x.useRef)(null),Ae=(0,x.useRef)(!1),z=_(`designs.gift`),B=_(`designs.editor`),V=_(`posters.names`),H=y?.length??0,U=Te/G;(0,x.useEffect)(()=>{let t=!0;return n(e.id).then(e=>t&&u(me(e)),e=>t&&v(e.message||`error`)),()=>{t=!1}},[e.id,n]),(0,x.useEffect)(()=>{let e=Oe.current;if(!e)return;let t=()=>Ee(Math.max(240,Math.min(640,e.clientWidth)));t();let n=new ResizeObserver(t);return n.observe(e),()=>n.disconnect()},[l]);let W=(0,x.useCallback)(e=>De.current?.contentWindow?.postMessage(e,`*`),[]);(0,x.useEffect)(()=>{if(!l)return;xe.current=0;let t=t=>{if(t.source!==De.current?.contentWindow)return;let n=t.data||{};if(n.type===`hello`&&W({type:`boxes`}),n.type===`boxes`&&Array.isArray(n.boxes)&&n.boxes.length&&(b(n.boxes),w(String(n.fix||``)),ie(n.texts??{}),le(e=>JSON.stringify(e)===JSON.stringify(n.lines??[])?e:n.lines??[]),!Ae.current)){Ae.current=!0;let t=e.hand;t&&t.n===n.boxes.length&&(te({...oe(t.parts||{}),...j(t.texts)}),O(ce(t.order,t.n)),ne(se(t.gifts)))}};window.addEventListener(`message`,t);let n=setInterval(()=>{++xe.current<=20&&W({type:`boxes`})},400);return()=>{window.removeEventListener(`message`,t),clearInterval(n)}},[l,W,e.hand]);let He=(0,x.useMemo)(()=>fe(T,Math.max(1,H),D,T),[T,H,D]);(0,x.useEffect)(()=>{y&&W({type:`css`,css:He})},[He,y,W]),(0,x.useEffect)(()=>{y&&W({type:`gifts`,gifts:E})},[E,y,W]);let J=!e.build&&!(e.variants&&e.title)&&k.length===e.items.length,We=e.hand&&e.hand.n===H?e.hand:null,Ge=(e,t)=>e.replace(/\s+/g,` `).trim().toLowerCase()===t.replace(/\s+/g,` `).trim().toLowerCase(),Ke=t=>(J?e.posterNames?.find(n=>Ge(n.for,s(e.items[t])))?.name:We?.lines?.find(e=>Ge(e.for,k[t]))?.name)??``,qe=t=>J&&Ke(t)?je(e.items,t):k[t],Je=e=>(M[e]??Ke(e))||qe(e),Ye=k.map((e,t)=>({for:e,name:Je(t)})),Xe=JSON.stringify(Ye);(0,x.useEffect)(()=>{Xe!==`[]`&&W({type:`lines`,lines:JSON.parse(Xe)})},[Xe,W]);let Ze=e=>(typeof e==`number`?y?.[e]:re[e])??null,Y=e=>T[K(e)]??Ie,X=(e,t)=>{let n=A(typeof e==`number`?t:{...t,r:0});te(t=>{let r={...t};return n?r[K(e)]=n:delete r[K(e)],r})},Z=_e(e),Qe=_(`designs.photos`)&&Z.length===H,$e=t=>{let n=Z[t]?.slot;return n?e.partPhotos?.[n]||o(e,t):a(e,t)},et=(e,t)=>{W({type:`photo`,i:e,src:t}),xe.current=0},tt=(e,t)=>{let n={...e};return delete n[t],n},nt=(t,n)=>{let i=K(t),a=L.current[i]=(L.current[i]??0)+1;!n||n===$e(t)?(I(e=>tt(e,i)),N[i]&&(P(e=>tt(e,i)),et(t,``))):(I(e=>({...e,[i]:n})),r(n,Z[t].name,ve(e,t)).then(e=>{L.current[i]===a&&(P(e=>({...e,[i]:n})),et(t,e))},()=>{L.current[i]===a&&c(h(`Could not cut out this photo. Try again or choose another one.`))}).finally(()=>{L.current[i]===a&&I(e=>tt(e,i))}))},rt=(0,x.useRef)(!1);(0,x.useEffect)(()=>{!Qe||e.build||rt.current||(rt.current=!0,e.items.every((t,n)=>f(e,n))||e.photoAsk&&Date.now()-e.photoAsk<12e4||m.updatePost(e.id,{photoAsk:Date.now()}).catch(()=>{}))},[Qe,e]);let it=(e,t)=>ne(n=>se({...n,[String(e+1)]:t})),at=(e,t,n)=>{let r={...t,s:Math.min(ae.sMax,Math.max(ae.sMin,n))},i=Ze(e);return typeof e==`number`||!i?r:Be(i,t,r)},Q=e=>y&&X(R,e(Y(R))),ot=e=>Q(t=>at(R,t,t.s+e)),st=(0,x.useMemo)(()=>{let e=(y??[]).map((e,t)=>t+1).sort((e,t)=>y[e-1].z-y[t-1].z||e-t);return D.length===e.length?D:e},[y,D]),ct=e=>{if(!y||typeof R!=`number`)return null;let t=q(y[R],Y(R));return de(st,R,e,e=>Ve(t,q(y[e],Y(e))))},lt=ct(1),ut=ct(-1),dt=e=>{let t=Oe.current.getBoundingClientRect();return{x:(e.clientX-t.left)/U,y:(e.clientY-t.top)/U}},ft=(e,t)=>n=>{let r=Ze(t);if(!r)return;n.preventDefault(),n.stopPropagation(),n.currentTarget.setPointerCapture?.(n.pointerId),Se(t);let i=dt(n),a=Y(t),o=q(r,a);ke.current={kind:e,i:t,px:i.x,py:i.y,cx:o.cx,cy:o.cy,q:a}},pt=e=>{let t=ke.current;if(!t)return;let n=dt(e);if(t.kind===`move`)X(t.i,{...t.q,x:t.q.x+n.x-t.px,y:t.q.y+n.y-t.py});else if(t.kind===`size`){let e=Math.hypot(t.px-t.cx,t.py-t.cy)||1;X(t.i,at(t.i,t.q,t.q.s*(Math.hypot(n.x-t.cx,n.y-t.cy)/e)))}else{let e=(Math.atan2(n.y-t.cy,n.x-t.cx)-Math.atan2(t.py-t.cy,t.px-t.cx))*(180/Math.PI),r=t.q.r+e;for(;r>180;)r-=360;for(;r<-180;)r+=360;X(t.i,{...t.q,r:Math.abs(r)<1.5?0:r})}},mt=()=>{ke.current=null},ht=e=>{let t=e.key,n=e.shiftKey?20:1;if(t===`ArrowLeft`)Q(e=>({...e,x:e.x-n}));else if(t===`ArrowRight`)Q(e=>({...e,x:e.x+n}));else if(t===`ArrowUp`)Q(e=>({...e,y:e.y-n}));else if(t===`ArrowDown`)Q(e=>({...e,y:e.y+n}));else return;e.preventDefault()},gt={gifts:E,order:D,texts:T,lines:J||!k.length?We?.lines??[]:k.map((e,t)=>({for:e,name:M[t]??Ke(t)}))},_t=J?Ne({items:e.items,posterNames:Object.entries(M).reduce((t,[n,r])=>Me({items:e.items,posterNames:t},Number(n),r.trim()?r:null),e.posterNames??[])}):e.posterNames??[],vt=J&&JSON.stringify(_t)!==JSON.stringify(Ne(e)),yt=(e,t)=>JSON.stringify([oe(e),se(t.gifts),ce(t.order,H),j(t.texts),ue(t.lines)]),bt=!!y&&(vt||Object.keys(N).length>0||yt(T,gt)!==yt(We?.parts??{},We??{})),xt=()=>{if(!y)return;we(!0);let n=be(T,H,C,g(),p(),gt);m.updatePost(e.id,{hand:n,...vt?{posterNames:_t}:{},...ye(e,N),feedback:`Redo`,...e.offer===`Rejected`?{offer:``}:{}}).then(()=>{c(h(`Making the design again with your changes`)),t()},e=>c(e?.code===`permission-denied`?h(`The database refused this save. The newest rules file may not be published in Firebase yet.`):h(`Could not save. Try again.`))).finally(()=>we(!1))},St=Ue(e,H),Ct=Y(R),$=typeof R==`number`,wt=[...(y??[]).map((e,t)=>t),...B?[`name`,`price`].filter(e=>re[e]):[]],Tt=e=>!!T[K(e)]||!!N[K(e)]||z&&!!E[K(e)],Et=()=>{te(e=>B?{}:{...j(e)}),B&&O([]),z&&ne({}),Z.forEach((e,t)=>nt(t,``)),V&&pe(Object.fromEntries(k.map((e,t)=>[t,``])))},Dt=(0,S.jsxs)(S.Fragment,{children:[(0,S.jsxs)(`button`,{className:`btn btn-primary`,disabled:!bt||Ce||Object.keys(F).length>0,onClick:xt,children:[(0,S.jsx)(i,{name:`check`,size:18}),h(`Save and make the design`)]}),(0,S.jsx)(`button`,{className:`btn btn-ghost`,onClick:t,children:h(`Cancel`)})]});return(0,S.jsx)(ee,{title:h(`Edit by hand`),onClose:t,footer:Dt,wide:!0,children:(0,S.jsxs)(`div`,{className:`hand-edit`,children:[(0,S.jsxs)(`div`,{className:`hand-stage`,ref:Oe,style:{height:Te},tabIndex:0,onKeyDown:ht,"aria-label":h(`Design`),children:[!l&&!d&&(0,S.jsx)(`p`,{className:`muted hand-wait`,children:h(`Opening the design…`)}),d&&(0,S.jsx)(`p`,{className:`alert hand-wait`,children:d===`missing`?h(`This design was made before hand editing. Press Redo once; after that it can be edited by hand.`):`${h(`Could not open the design`)}: ${d}`}),l&&(0,S.jsx)(`div`,{className:`hand-frame`,style:{width:G,height:G,transform:`scale(${U})`},children:(0,S.jsx)(`iframe`,{ref:De,title:h(`Design`),srcDoc:l,sandbox:`allow-scripts`,width:G,height:G})}),l&&!y&&(0,S.jsx)(`p`,{className:`muted hand-wait`,children:h(`Opening the design…`)}),y&&(0,S.jsx)(`div`,{className:`hand-over`,onPointerMove:pt,onPointerUp:mt,onPointerCancel:mt,children:wt.map(e=>{let t=Ze(e);if(!t)return null;let n=q(t,Y(e)),r=e===R,i=typeof e!=`number`;return(0,S.jsxs)(`div`,{className:`hand-box${r?` on`:``}${i?` text`:``}${F[K(e)]?` cutting`:``}`,onPointerDown:ft(`move`,e),style:{left:(n.cx-n.w/2)*U,top:(n.cy-n.h/2)*U,width:n.w*U,height:n.h*U,transform:`rotate(${n.r}deg)`,zIndex:r?20:i?19:1+st.indexOf(e+1)},children:[F[K(e)]&&(0,S.jsx)(`b`,{children:h(`Cutting out the photo…`)}),r&&(0,S.jsxs)(S.Fragment,{children:[(0,S.jsx)(`span`,{className:`hand-size`,onPointerDown:ft(`size`,e),"aria-label":h(`Bigger or smaller`)}),!i&&(0,S.jsx)(`span`,{className:`hand-turn`,onPointerDown:ft(`turn`,e),"aria-label":h(`Turn`)})]})]},e)})})]}),(0,S.jsxs)(`div`,{className:`hand-tools form`,children:[(0,S.jsx)(`p`,{className:`hint`,children:h(`Drag anything on the poster to move it and pull its corner to make it bigger or smaller. The round handle turns a product. Arrow keys move it a little.`)}),wt.length>1&&(0,S.jsxs)(`label`,{children:[(0,S.jsx)(`span`,{children:h(`Selected`)}),(0,S.jsxs)(`select`,{value:R,onChange:e=>Se(/^\d+$/.test(e.target.value)?Number(e.target.value):e.target.value),children:[St.map((e,t)=>(0,S.jsx)(`option`,{value:t,children:e},t)),wt.includes(`name`)&&(0,S.jsx)(`option`,{value:`name`,children:h(`Name text`)}),wt.includes(`price`)&&(0,S.jsx)(`option`,{value:`price`,children:h(`Price`)})]})]}),Qe&&$&&(Z[R].slot?(0,S.jsx)(Fe,{name:Z[R].name,current:$e(R),chosen:F[K(R)]??N[K(R)]??``,onPick:e=>nt(R,e)},R):(0,S.jsx)(Pe,{post:e,index:R,current:$e(R),chosen:F[K(R)]??N[K(R)]??``,onPick:e=>nt(R,e)},R)),B&&H>1&&$&&(0,S.jsxs)(`div`,{className:`actions`,children:[(0,S.jsxs)(`button`,{className:`btn`,disabled:!lt,onClick:()=>lt&&O(lt),children:[(0,S.jsx)(i,{name:`up`,size:18}),h(`Bring forward`)]}),(0,S.jsxs)(`button`,{className:`btn`,disabled:!ut,onClick:()=>ut&&O(ut),children:[(0,S.jsx)(i,{name:`down`,size:18}),h(`Send backward`)]})]}),z&&$&&(0,S.jsxs)(`label`,{children:[(0,S.jsx)(`span`,{children:h(`Show as a gift`)}),(0,S.jsxs)(`select`,{value:E[K(R)]??``,disabled:!y,onChange:e=>it(R,e.target.value),children:[(0,S.jsx)(`option`,{value:``,children:h(`None`)}),(0,S.jsx)(`option`,{value:`ribbon`,children:h(`Red ribbon (big products)`)}),(0,S.jsx)(`option`,{value:`box`,children:h(`In a gift box (small products)`)})]})]}),(0,S.jsxs)(`div`,{className:`hand-pad`,role:`group`,"aria-label":h(`Move`),children:[(0,S.jsx)(`button`,{className:`icon-btn`,disabled:!y,onClick:()=>Q(e=>({...e,y:e.y-Le})),"aria-label":h(`Move up`),children:(0,S.jsx)(i,{name:`up`})}),(0,S.jsx)(`button`,{className:`icon-btn`,disabled:!y,onClick:()=>Q(e=>({...e,x:e.x-Le})),"aria-label":h(`Move left`),children:(0,S.jsx)(i,{name:`left`})}),(0,S.jsx)(`button`,{className:`icon-btn`,disabled:!y,onClick:()=>Q(e=>({...e,x:e.x+Le})),"aria-label":h(`Move right`),children:(0,S.jsx)(i,{name:`right`})}),(0,S.jsx)(`button`,{className:`icon-btn`,disabled:!y,onClick:()=>Q(e=>({...e,y:e.y+Le})),"aria-label":h(`Move down`),children:(0,S.jsx)(i,{name:`down`})})]}),(0,S.jsxs)(`div`,{className:`actions`,children:[(0,S.jsxs)(`button`,{className:`btn`,disabled:!y,onClick:()=>ot(-.04),children:[(0,S.jsx)(i,{name:`minus`,size:18}),h(`Smaller`)]}),(0,S.jsxs)(`button`,{className:`btn`,disabled:!y,onClick:()=>ot(Re),children:[(0,S.jsx)(i,{name:`plus`,size:18}),h(`Bigger`)]})]}),$&&(0,S.jsxs)(`div`,{className:`actions`,children:[(0,S.jsxs)(`button`,{className:`btn`,disabled:!y,onClick:()=>Q(e=>({...e,r:e.r-ze})),children:[(0,S.jsx)(i,{name:`turnl`,size:18}),h(`Turn left`)]}),(0,S.jsxs)(`button`,{className:`btn`,disabled:!y,onClick:()=>Q(e=>({...e,r:e.r+ze})),children:[(0,S.jsx)(i,{name:`redo`,size:18}),h(`Turn right`)]})]}),y&&(0,S.jsxs)(`p`,{className:`muted small`,dir:`ltr`,children:[Math.round(Ct.s*100),`% · `,Ct.r,`° · `,Math.round(Ct.x),`, `,Math.round(Ct.y)]}),V&&k.length>0&&y&&(0,S.jsxs)(`div`,{className:`hand-names`,children:[(0,S.jsx)(`span`,{className:`hand-head`,children:h(e.build||k.length>1&&!J?`Lines on the poster`:k.length>1?`Names on the poster`:`Name on the poster`)}),k.map((e,t)=>(0,S.jsxs)(`div`,{className:`hand-name`,children:[(0,S.jsx)(`input`,{dir:`auto`,maxLength:J?100:200,"aria-label":`${h(`Name on the poster`)} ${t+1}`,value:M[t]??Je(t),placeholder:qe(t),onChange:e=>pe(n=>({...n,[t]:e.target.value}))}),Je(t)!==qe(t)&&(0,S.jsx)(`button`,{type:`button`,className:`icon-btn`,title:h(`Use the automatic name`),"aria-label":`${h(`Use the automatic name`)}: ${e}`,onClick:()=>pe(e=>({...e,[t]:``})),children:(0,S.jsx)(i,{name:`redo`,size:16})})]},t))]}),(0,S.jsxs)(`div`,{className:`actions`,children:[(0,S.jsx)(`button`,{className:`btn btn-ghost`,disabled:!y||!Tt(R),onClick:()=>{X(R,Ie),$&&nt(R,``),z&&typeof R==`number`&&it(R,``)},children:h(`Put this one back`)}),(0,S.jsx)(`button`,{className:`btn btn-ghost`,disabled:!y,onClick:Et,children:h(`Put all back`)})]}),(0,S.jsx)(`p`,{className:`hint`,children:h(`Make all your changes first, then save once: the poster is made again with all of them. They stay for later redos too.`)})]})]})})}export{Ne as a,Me as c,D as d,te as f,T as h,je as i,O as l,C as m,Fe as n,z as o,w as p,Pe as r,H as s,He as t,E as u};