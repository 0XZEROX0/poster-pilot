// The texts of a poster page in "Edit by hand" (perms designs.editor and posters.names). Runs in the poster page: the app's editor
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
