// "Combo photo page" Code node of "Static OS - Website page edit" (action linkadd, combo): the main photo of a case sold
// with a power supply shows both in one picture (Static, 12-22): the case's first ticked photo, and the power supply photo
// the person picked, standing on the same floor to the LEFT of the case and covering its left edge a little (the same
// look as the page maker's combo photo), on a plain WHITE square (no Static background). Cloudflare's online browser
// renders this page to a JPEG ("Render Combo Photo"); "Combo photo first" puts it first in the list to upload.
const c = $('Check request').first().json;
const files = $input.all();
const list = $('Link photo list').all().map((x) => x.json.url);
const at = (url) => files.find((f) => f.json && list[f.json.n] === url);
const caseItem = files.find((f) => f.json && f.json.fileName && list[f.json.n] !== c.mix);
const psuItem = at(c.mix);
const dataUrl = async (item) => {
  const i = files.indexOf(item);
  const buf = await this.helpers.getBinaryDataBuffer(i, 'data');
  return buf && buf.length > 1000 && buf.length < 8000000 ? 'data:' + item.json.mime + ';base64,' + buf.toString('base64') : '';
};
let caseSrc = '', psuSrc = '';
try { if (caseItem) caseSrc = await dataUrl(caseItem); } catch (e) {}
try { if (psuItem) psuSrc = await dataUrl(psuItem); } catch (e) {}
if (!caseSrc || !psuSrc) return [{ json: { skip: true, why: !caseSrc ? 'no case photo' : 'no power supply photo' } }];
const S = 2000, PAD = 110;
const script = `
const S = ${S}, PAD = ${PAD};
const loaded = (img) => img.complete && img.naturalWidth ? Promise.resolve() : new Promise((ok) => { img.onload = ok; img.onerror = ok; });
// the part of a photo that is not background (transparent, or near-white touching nothing)
const box = (img) => {
  const t = document.createElement('canvas'); t.width = img.naturalWidth; t.height = img.naturalHeight;
  const x = t.getContext('2d'); x.drawImage(img, 0, 0);
  const d = x.getImageData(0, 0, t.width, t.height).data;
  let a0 = t.width, b0 = t.height, a1 = -1, b1 = -1;
  for (let y = 0; y < t.height; y += 2) for (let q = 0; q < t.width; q += 2) {
    const p = (y * t.width + q) * 4;
    const bg = d[p + 3] < 16 || (d[p] > 244 && d[p + 1] > 244 && d[p + 2] > 244);
    if (!bg) { if (q < a0) a0 = q; if (q > a1) a1 = q; if (y < b0) b0 = y; if (y > b1) b1 = y; }
  }
  return a1 > a0 && b1 > b0 ? { x: a0, y: b0, w: a1 - a0 + 1, h: b1 - b0 + 1 } : { x: 0, y: 0, w: t.width, h: t.height };
};
// a copy of the photo's part inside the box, with near-white touching the border made transparent (flood fill)
const clearWhite = (img, b) => {
  const t = document.createElement('canvas'); t.width = b.w; t.height = b.h;
  const x = t.getContext('2d'); x.drawImage(img, b.x, b.y, b.w, b.h, 0, 0, b.w, b.h);
  const id = x.getImageData(0, 0, b.w, b.h), a = id.data, W1 = b.w, H1 = b.h;
  const isBg = (q) => a[q * 4 + 3] < 16 || (Math.min(a[q * 4], a[q * 4 + 1], a[q * 4 + 2]) >= 240 && Math.max(a[q * 4], a[q * 4 + 1], a[q * 4 + 2]) - Math.min(a[q * 4], a[q * 4 + 1], a[q * 4 + 2]) <= 10);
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
  x.putImageData(id, 0, 0);
  return t;
};
const cImg = document.getElementById('case'), pImg = document.getElementById('psu');
Promise.all([loaded(cImg), loaded(pImg)]).then(() => {
  const cb = box(cImg), pb = box(pImg);
  // the power supply is 40% of the case's height, to the LEFT, covering the case's left edge by a quarter of its width
  const PSU_H = 0.4, OVERLAP = 0.25;
  const psuW = cb.h * PSU_H * (pb.w / pb.h);
  const groupW = cb.w + psuW * (1 - OVERLAP);
  const k = Math.min((S - 2 * PAD) / groupW, (S - 2 * PAD) / cb.h);
  const cw = cb.w * k, ch = cb.h * k, pw = psuW * k, ph = cb.h * PSU_H * k;
  const left = (S - groupW * k) / 2, top = (S - ch) / 2;
  const out = document.getElementById('out'); const g = out.getContext('2d');
  g.fillStyle = '#fff'; g.fillRect(0, 0, S, S);
  g.imageSmoothingQuality = 'high';
  g.drawImage(cImg, cb.x, cb.y, cb.w, cb.h, left + pw * (1 - OVERLAP), top, cw, ch);
  // the power supply photo's own white background is cleared (white joined to the photo's border), so it stands
  // solid in front of the case with a soft shadow
  const ps = clearWhite(pImg, pb);
  g.save();
  g.shadowColor = 'rgba(0,0,0,0.30)'; g.shadowBlur = 36; g.shadowOffsetX = 14; g.shadowOffsetY = 10;
  g.drawImage(ps, 0, 0, ps.width, ps.height, left, top + ch - ph, pw, ph);
  g.restore();
  const ready = document.createElement('i'); ready.id = 'ready'; ready.style.cssText = 'display:block;width:2px;height:2px'; document.body.appendChild(ready);
});`;
const html = '<!doctype html><html><head><style>html,body{margin:0;padding:0;background:#fff}#case,#psu{display:none}canvas{display:block}</style></head><body>'
  + '<canvas id="out" width="' + S + '" height="' + S + '"></canvas><img id="case" src="' + caseSrc + '"><img id="psu" src="' + psuSrc + '"><script>' + script + '</script></body></html>';
return [{ json: {
  skip: false,
  screenshot_request: {
    html,
    viewport: { width: S, height: S, deviceScaleFactor: 1 },
    gotoOptions: { waitUntil: 'load', timeout: 45000 },
    waitForSelector: { selector: '#ready', timeout: 30000 },
    screenshotOptions: { type: 'jpeg', quality: 90 },
  },
} }];
