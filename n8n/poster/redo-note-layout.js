// Redo note: Apply to layout (2026-12-04), right after 'Multi Item Layout'. Puts the settings Claude made from the person's
// redo note (post.tweaks.parts, carried on every job by Build Prompt Per Item: tweaks + tweak_keys) into the poster page:
// - one product: the product (and its reflection) is sized / moved inside its box, anchored at the bottom middle;
// - 2-4 products: the page's LAY list gets the front / back choice, and each product is sized / moved after the layout;
// - PC build: the part settings are merged with the AI check's fixes (window.__BUILD_FIX) in buildPlan: sizes multiply,
//   moves add, the person's layer wins; a size on the middle (hero) part makes it bigger than the others.
// - photo cut 'main' on a product (builds and 2-4 products): the page's cut keeps only the biggest object of its photo
//   (for example the case without the power supply that stands next to it in the photo).
// It edits the page script that Multi Item Layout wrote, so every edit checks that its anchor is there; when one is
// missing (Multi Item Layout changed) that edit is skipped and noted in redo_layout_note.
const item = JSON.parse(JSON.stringify($input.first().json));
const info = $('Merge Photo Paths').first().json;
const TW = (info.tweaks && info.tweaks.parts && typeof info.tweaks.parts === 'object') ? info.tweaks.parts : {};
if (!Object.keys(TW).length || !item.screenshot_request || !item.screenshot_request.html) return [{ json: item }];
const products = Array.isArray(info.products) ? info.products : [];
const n = products.length;
const TKEYS = Array.isArray(info.tweak_keys) ? info.tweak_keys : [];
const twOf = i => TW[TKEYS[i] || ('item' + (i + 1))] || null;
const num = (v, a, b, d) => { v = Number(v); return isFinite(v) ? Math.min(b, Math.max(a, v)) : d; };
let h = item.screenshot_request.html;
const notes = [];
const swap = (from, to, what) => { if (typeof from === 'string' ? h.includes(from) : from.test(h)) { h = h.replace(from, to); return true; } notes.push(what + ' not found'); return false; };
const bm = h.match(/BUILD=(\{[^\n]*?\});\n/);
let build = null;
if (bm) { try { build = JSON.parse(bm[1]); } catch (e) {} }

if (n <= 1) {
  const f = twOf(0);
  if (f) {
    const sc = num(f.s, 0.5, 1.8, 1), dx = num(f.dx, -0.6, 0.6, 0), dy = num(f.dy, -0.5, 0.5, 0);
    if (sc !== 1 || dx || dy) {
      const tr = 'translate(' + (dx * 100).toFixed(1) + '%,' + (-dy * 100).toFixed(1) + '%) scale(' + sc + ')';
      const css = '.stage>*{transform:' + tr + ' !important;transform-origin:50% 100% !important}'
        + (dy > 0.02 ? '.reflclip{display:none !important}' : '.reflbox{transform:translateX(' + (dx * 100).toFixed(1) + '%) scale(' + sc + ');transform-origin:50% 0}');
      swap('</style>', css + '</style>', 'style end');
    }
  }
} else {
  // Size / move per product: builds by part kind, others by position in the products list.
  const uf = {};
  if (build && Array.isArray(build.roles)) {
    build.roles.forEach((role, i) => {
      const f = twOf(i);
      if (!role || !f) return;
      const o = {};
      if (f.s) o.s = num(f.s, 0.5, 1.8, 1);
      if (f.dx) o.dx = num(f.dx, -0.6, 0.6, 0);
      if (f.dy) o.dy = num(f.dy, -0.5, 0.5, 0);
      if (f.layer === 'front') o.z = 9; else if (f.layer === 'back') o.z = 1;
      if (f.r) o.r = 1;
      if (f.cut === 'main') o.m = 1;
      if (Object.keys(o).length) uf[role] = o;
    });
  } else {
    products.forEach((p, i) => { const f = twOf(i); if (f && (f.s || f.dx || f.dy || f.cut === 'main')) uf[i] = { s: num(f.s, 0.5, 1.8, 1), dx: num(f.dx, -0.6, 0.6, 0), dy: num(f.dy, -0.5, 0.5, 0), ...(f.cut === 'main' ? { m: 1 } : {}) }; });
    // Front / back choice: the page's LAY list (0 back, 1 middle, 2 front, -1 the layout decides).
    const lm = h.match(/LAY=(\[[-\d,]*\])/);
    if (lm) {
      const lay = JSON.parse(lm[1]);
      products.forEach((p, i) => { const f = twOf(i); if (f && f.layer) lay[i] = f.layer === 'front' ? 2 : 0; });
      h = h.replace(lm[0], 'LAY=' + JSON.stringify(lay));
    } else notes.push('LAY not found');
  }
  if (Object.keys(uf).length) {
    // Its own line before the DIMS line, so AI Check: Prepare still reads BUILD=...;\n.
    const hasUF = swap('var DIMS=', 'var UF=' + JSON.stringify(uf).replace(/</g, '\\u003c') + ';\n'
      + 'function onlyBig(el){try{var pi=el.closest(".pitem"),ix=pi?Array.prototype.indexOf.call(pi.parentNode.querySelectorAll(".pitem"),pi):-1;var u=(BUILD&&BUILD.roles)?UF[BUILD.roles[ix]]:UF[ix];return !!(u&&u.m);}catch(e){return false;}}\n'
      + 'var DIMS=', 'DIMS line');
    // Photo cut 'main': the page's cut keeps only the biggest object of that product's photo.
    if (hasUF && Object.keys(uf).some(k => uf[k].m)) {
      swap('var keep=[],X0=W,Y0=H,X1=-1,Y1=-1;', 'var ONLY=onlyBig(el),keep=[],X0=W,Y0=H,X1=-1,Y1=-1;', 'cut keep list')
        && swap('if(v===big||(o.area>=minArea&&!corner)){keep[v]=1;', 'if(v===big||(!ONLY&&o.area>=minArea&&!corner)){keep[v]=1;', 'cut keep rule');
    }
    if (hasUF && build) {
      swap('function buildPlan(){var hb=BUILD.hero,T=BT[BUILD.kind]||BT.case,x=[],y=[],z=[],R=[],W=w[hb],H=h[hb],fr=[],j,FX=window.__BUILD_FIX||{};',
        'function fixes(){var AF=window.__BUILD_FIX||{},F={},kk,u,a;for(kk in UF){F[kk]=Object.assign({},UF[kk]);}'
        + 'for(kk in AF){a=AF[kk]||{};u=F[kk]||{};F[kk]={s:(u.s||1)*(a.s||1),dx:(u.dx||0)+(a.dx||0),dy:(u.dy||0)+(a.dy||0),z:(u.z!=null&&u.z!==0)?u.z:a.z,r:u.r||a.r};}return F;}\n'
        + 'function buildPlan(){var FX=fixes(),hs=(FX[BUILD.roles[BUILD.hero]]||{}).s;if(hs&&hs!==1){w[BUILD.hero]*=hs;h[BUILD.hero]*=hs;}\n'
        + 'var hb=BUILD.hero,T=BT[BUILD.kind]||BT.case,x=[],y=[],z=[],R=[],W=w[hb],H=h[hb],fr=[],j;', 'buildPlan start');
    } else if (hasUF) {
      swap("else its[i].style.cssText='position:absolute;flex:none;min-width:0;margin:0;left:'+(cxp-w[i]*k/2)+'px;bottom:'+byp+'px;width:'+(w[i]*k)+'px;height:'+(h[i]*k)+'px;z-index:'+P.z[i];}",
        "else{var u=UF[i]||{},sc=u.s||1,ww=w[i]*k*sc,hh=h[i]*k*sc;if(u.dx)cxp+=u.dx*BOXW;if(u.dy)byp=Math.max(0,byp+u.dy*BOXH);\n"
        + "its[i].style.cssText='position:absolute;flex:none;min-width:0;margin:0;left:'+(cxp-ww/2)+'px;bottom:'+byp+'px;width:'+ww+'px;height:'+hh+'px;z-index:'+P.z[i];}}", 'item placement');
    }
  }
}
item.screenshot_request.html = h;
return [{ json: { ...item, redo_layout_note: notes.join('; ') } }];
