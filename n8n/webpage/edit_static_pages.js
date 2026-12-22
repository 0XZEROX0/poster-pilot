// "Static photo pages" Code node of "Static OS - Website page edit" (action linkadd): every photo taken from a link is put
// on the STATIC background (1899 x 1440), the same look as every photo the page maker makes (Static, 12-22: "where's the
// static background that's used behind all the product images?"). Below the logo (top 300 px), at most 80% of the width,
// 70 px free at the bottom, centred, at most 2.5x enlarged. A photo on a plain white background has the white around the
// product cleared first; a photo that is already see-through is used as it is.
// Combo (case + power supply, mix = the power supply photo): the first case photo also gets the power supply standing to
// its LEFT, on the same floor, covering the case's left edge a little, and becomes the main photo.
// Cloudflare's online browser renders each page to a JPEG ("Render Static Photo"); "Static photos ready" uses the render,
// or the photo as it came when a render failed.
const c = $('Check request').first().json;
const files = $input.all();
if (!files.length || files[0].json.none) return files;
const list = $('Link photo list').all().map((x) => x.json.url);
// the background, sent inside each page (the website only serves Egypt, so Cloudflare cannot load it by link)
let BG = '';
try {
  const got = await this.helpers.httpRequest({ method: 'GET', url: 'https://static-eg.com/wp-content/uploads/2026/11/background.png', encoding: 'arraybuffer', timeout: 30000 });
  const b = Buffer.from(got);
  if (b.length > 1000) BG = 'data:image/png;base64,' + b.toString('base64');
} catch (e) {}
if (!BG) return files.map((f) => ({ json: { ...f.json, skip: true, why: 'no background' }, binary: f.binary }));
const dataUrl = async (i) => {
  const buf = await this.helpers.getBinaryDataBuffer(i, 'data');
  return buf && buf.length > 1000 && buf.length < 8000000 ? 'data:' + files[i].json.mime + ';base64,' + buf.toString('base64') : '';
};
const mixAt = c.mix ? files.findIndex((f) => list[f.json.n] === c.mix) : -1;
const caseAt = mixAt >= 0 ? files.findIndex((f, i) => i !== mixAt) : -1;
let psuSrc = '';
try { if (mixAt >= 0) psuSrc = await dataUrl(mixAt); } catch (e) {}
const W = 1899, H = 1440, BOX_W = Math.round(W * 0.8), TOP = 300, BOTTOM = 70, MAX_UPSCALE = 2.5;
const BOX_H = H - TOP - BOTTOM;
const script = `
const W = ${W}, TOP = ${TOP}, BOX_W = ${BOX_W}, BOX_H = ${BOX_H}, MAX = ${MAX_UPSCALE};
const loaded = (img) => img.complete && img.naturalWidth ? Promise.resolve() : new Promise((ok) => { img.onload = ok; img.onerror = ok; });
// the photo on a canvas, trimmed to the product: a see-through photo as it is; on a plain light background, the
// background joined to the photo's border is cleared (everything joined to the product stays)
const cut = (img) => {
  const t = document.createElement('canvas'); t.width = img.naturalWidth; t.height = img.naturalHeight;
  const x = t.getContext('2d'); x.drawImage(img, 0, 0);
  const W1 = t.width, H1 = t.height, id = x.getImageData(0, 0, W1, H1), a = id.data;
  let clear = 0; for (let k = 3; k < a.length; k += 4) if (a[k] < 10) clear++;
  if (clear / (W1 * H1) < 0.05) {
    const isBg = (q) => { const r = a[q * 4], g = a[q * 4 + 1], b = a[q * 4 + 2]; const mn = Math.min(r, g, b), mx = Math.max(r, g, b); return mn >= 236 && mx - mn <= 14; };
    let edge = 0, white = 0;
    for (let q = 0; q < W1; q++) { edge += 2; if (isBg(q)) white++; if (isBg((H1 - 1) * W1 + q)) white++; }
    for (let y = 0; y < H1; y++) { edge += 2; if (isBg(y * W1)) white++; if (isBg(y * W1 + W1 - 1)) white++; }
    if (white / edge < 0.9) return null;
    const seen = new Uint8Array(W1 * H1), st = [];
    for (let q = 0; q < W1; q++) { st.push(q); st.push((H1 - 1) * W1 + q); }
    for (let y = 0; y < H1; y++) { st.push(y * W1); st.push(y * W1 + W1 - 1); }
    while (st.length) {
      const q = st.pop();
      if (seen[q]) continue; seen[q] = 1;
      if (!isBg(q)) continue;
      a[q * 4 + 3] = 0;
      const qx = q % W1;
      if (qx > 0) st.push(q - 1); if (qx < W1 - 1) st.push(q + 1);
      if (q >= W1) st.push(q - W1); if (q < W1 * (H1 - 1)) st.push(q + W1);
    }
    // a soft edge: pixels next to the cleared background keep half their strength, so no white rim shows
    for (let q = 0; q < W1 * H1; q++) {
      if (!a[q * 4 + 3]) continue;
      const qx = q % W1;
      const near = (qx > 0 && !a[(q - 1) * 4 + 3]) || (qx < W1 - 1 && !a[(q + 1) * 4 + 3]) || (q >= W1 && !a[(q - W1) * 4 + 3]) || (q < W1 * (H1 - 1) && !a[(q + W1) * 4 + 3]);
      if (near) { const mn = Math.min(a[q * 4], a[q * 4 + 1], a[q * 4 + 2]); if (mn > 200) a[q * 4 + 3] = 110; }
    }
    x.putImageData(id, 0, 0);
  }
  let a0 = W1, b0 = H1, a1 = -1, b1 = -1;
  for (let y = 0; y < H1; y++) for (let q = 0; q < W1; q++) if (a[(y * W1 + q) * 4 + 3] > 16) { if (q < a0) a0 = q; if (q > a1) a1 = q; if (y < b0) b0 = y; if (y > b1) b1 = y; }
  if (a1 < a0 || b1 < b0) return null;
  return { c: t, x: a0, y: b0, w: a1 - a0 + 1, h: b1 - b0 + 1 };
};
const whole = (img) => {
  const t = document.createElement('canvas'); t.width = img.naturalWidth || 1; t.height = img.naturalHeight || 1;
  t.getContext('2d').drawImage(img, 0, 0);
  return { c: t, x: 0, y: 0, w: t.width, h: t.height };
};
const pImg = document.getElementById('p'), psuImg = document.getElementById('psu');
Promise.all([loaded(document.getElementById('bg')), loaded(pImg)].concat(psuImg ? [loaded(psuImg)] : [])).then(() => {
  const out = document.getElementById('out'), g = out.getContext('2d');
  g.drawImage(document.getElementById('bg'), 0, 0, W, ${H});
  g.imageSmoothingQuality = 'high';
  // a photo that is not on a plain background (a room, a dark studio) is placed whole
  const p = cut(pImg) || whole(pImg);
  const s = psuImg && psuImg.naturalWidth ? cut(psuImg) : null;
  // the power supply is 40% of the case's height, to the LEFT, covering the case's left edge by a quarter of its width
  const PSU_H = 0.4, OVERLAP = 0.25;
  const psuW = s ? p.h * PSU_H * (s.w / s.h) : 0;
  const groupW = p.w + psuW * (1 - OVERLAP);
  const k = Math.min(BOX_W / groupW, BOX_H / p.h, MAX);
  const cw = p.w * k, ch = p.h * k;
  const groupLeft = (W - groupW * k) / 2, top = TOP + (BOX_H - ch) / 2;
  g.drawImage(p.c, p.x, p.y, p.w, p.h, groupLeft + psuW * (1 - OVERLAP) * k, top, cw, ch);
  if (s) {
    const pw = psuW * k, ph = p.h * PSU_H * k;
    g.save();
    g.shadowColor = 'rgba(0,0,0,0.35)'; g.shadowBlur = 18; g.shadowOffsetX = 12; g.shadowOffsetY = 10;
    g.drawImage(s.c, s.x, s.y, s.w, s.h, groupLeft, top + ch - ph, pw, ph);
    g.restore();
  }
  const r = document.createElement('i'); r.id = 'ready'; r.style.cssText = 'display:block;width:2px;height:2px'; document.body.appendChild(r);
});`;
const out = [];
for (let i = 0; i < files.length; i++) {
  const f = files[i];
  let src = '';
  try { src = await dataUrl(i); } catch (e) {}
  const combo = i === caseAt && !!psuSrc;
  if (!src) { out.push({ json: { ...f.json, skip: true, why: 'photo too big or empty' } }); continue; }
  const html = '<!doctype html><html><head><style>html,body{margin:0;padding:0}#bg,#p,#psu{display:none}canvas{display:block}</style></head><body>'
    + '<canvas id="out" width="' + W + '" height="' + H + '"></canvas><img id="bg" src="' + BG + '"><img id="p" src="' + src + '">'
    + (combo ? '<img id="psu" src="' + psuSrc + '">' : '') + '<script>' + script + '</script></body></html>';
  out.push({ json: { ...f.json, combo, skip: false, screenshot_request: {
    html,
    viewport: { width: W, height: H, deviceScaleFactor: 1 },
    gotoOptions: { waitUntil: 'load', timeout: 45000 },
    waitForSelector: { selector: '#ready', timeout: 30000 },
    screenshotOptions: { type: 'jpeg', quality: 90 },
  } } });
}
return out;
