// "Static photo pages" Code node of "Static OS - Website page edit" (action linkadd): every photo taken from a link is put
// on the STATIC background (1899 x 1440), the same look as every photo the page maker makes (Static, 12-22: "where's the
// static background that's used behind all the product images?"). Below the logo (top 300 px), at most 80% of the width,
// 70 px free at the bottom, centred, at most 2.5x enlarged. A photo on a plain white background has the white around the
// product cleared first; a photo that is already see-through is used as it is.
// Combo (case + power supply, mix = the power supply photo): the first case photo also gets the power supply standing to
// its LEFT, on the same floor, covering the case's left edge a little, and becomes the main photo.
// Cloudflare's online browser runs each page (3 photos) and sends it back with the photos in it ("Render Static Photo");
// "Static photos ready" uses those, or the photo as it came when every try failed.
const c = $('Check request').first().json;
// the photos, each joined with Claude's answer about a reflection under it ("Photos and reflections")
const files = $input.all();
const raw = $('Link photo files').all();
if (!files.length || !raw.length || raw[0].json.none) return raw;
const floorOf = (i) => {
  try {
    const r = $input.all()[i].json || {};
    const text = (r.content || []).filter((b) => b && b.type === 'text').map((b) => b.text || '').join('');
    const j = JSON.parse((text.match(/\{[\s\S]*\}/) || ['{}'])[0]);
    const line = Array.isArray(j.line) ? j.line.filter((p) => Array.isArray(p) && p.length === 2 && p.every((v) => typeof v === 'number' && v >= 0 && v <= 1)).sort((a, b) => a[0] - b[0]) : [];
    return j.reflection === true && line.length >= 2 && line.every((p) => p[1] > 0.35) ? line : null;
  } catch (e) { return null; }
};
const list = $('Link photo list').all().map((x) => x.json.url);
// the background, sent inside each page (the website only serves Egypt, so Cloudflare cannot load it by link)
let BG = '';
try {
  const got = await this.helpers.httpRequest({ method: 'GET', url: 'https://static-eg.com/wp-content/uploads/2026/11/background.png', encoding: 'arraybuffer', timeout: 30000 });
  const b = Buffer.from(got);
  if (b.length > 1000) BG = 'data:image/png;base64,' + b.toString('base64');
} catch (e) {}
if (!BG) return raw;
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
// a reflection under the product: everything below the floor line Claude gave (fractions of the photo) is cleared
const dropBelow = (img, line) => {
  if (!line) return null;
  const t = document.createElement('canvas'); t.width = img.naturalWidth; t.height = img.naturalHeight;
  const x = t.getContext('2d'); x.drawImage(img, 0, 0);
  const W1 = t.width, H1 = t.height, id = x.getImageData(0, 0, W1, H1), a = id.data;
  const at = (fx) => { if (fx <= line[0][0]) return line[0][1]; for (let k = 1; k < line.length; k++) if (fx <= line[k][0]) { const p = line[k - 1], q = line[k]; return p[1] + (q[1] - p[1]) * ((fx - p[0]) / Math.max(1e-6, q[0] - p[0])); } return line[line.length - 1][1]; };
  // a see-through photo gets clear pixels there; a photo on a light background gets white (cleared later with the background)
  let clear = 0; for (let k = 3; k < a.length; k += 4) if (a[k] < 10) clear++;
  const seeThrough = clear / (W1 * H1) >= 0.05;
  // Claude's line is checked against the photo before anything is cut (12-26: on the PRIME H610M-K D4 ARGB box photo,
  // which has no reflection at all, a wrong line cut the box in half). Under a real floor line there is only reflection:
  // on a see-through photo that is faint (half see-through) pixels, never solid ones; on a white photo it is much lighter
  // than the product just over the line. The photo is cut in 40 strips; when more than a quarter of the strips that
  // have product over the line fail, the line is wrong and nothing is cut.
  const lum = (p) => { const al = a[p + 3] / 255; return 255 * (1 - al) + al * (0.3 * a[p] + 0.59 * a[p + 1] + 0.11 * a[p + 2]); };
  const D = Math.max(8, Math.round(H1 * 0.03)), BINS = 40, pass = [];
  let tried = 0, failed = 0;
  for (let b = 0; b < BINS; b++) {
    const q0 = Math.floor(b * W1 / BINS), q1 = Math.floor((b + 1) * W1 / BINS);
    let n = 0, nb = 0, no = 0, up = 0, dn = 0;
    for (let q = q0; q < q1; q += 2) {
      const y0 = Math.round(at(q / W1) * H1) + 2;
      if (y0 - D < 0 || y0 + D >= H1) continue;
      let u = 0, v = 0;
      for (let d = 0; d < D; d++) {
        const pb = ((y0 + d) * W1 + q) * 4, pa = ((y0 - 1 - d) * W1 + q) * 4;
        if (a[pb + 3] > 10) nb++; if (a[pb + 3] >= 240) no++;
        v += lum(pb); u += lum(pa);
      }
      up += u / D; dn += v / D; n++;
    }
    let ok = false;
    if (n) {
      ok = seeThrough ? (nb < 0.1 * D * n || no < 0.3 * nb) : (dn / n >= 235 || dn / n - up / n >= 25);
      tried++; if (!ok) failed++;
    }
    pass.push(ok);
  }
  if (!tried || failed > tried * 0.25) return null;
  for (let q = 0; q < W1; q++) {
    if (!pass[Math.min(BINS - 1, Math.floor(q * BINS / W1))]) continue;
    const y0 = Math.round(at(q / W1) * H1) + 2;
    for (let y = Math.max(0, y0); y < H1; y++) { const p = (y * W1 + q) * 4; a[p] = 255; a[p + 1] = 255; a[p + 2] = 255; a[p + 3] = seeThrough ? 0 : 255; }
  }
  x.putImageData(id, 0, 0);
  const out = new Image(); out.src = t.toDataURL('image/png');
  return out;
};
// one page makes up to 3 photos; each finished photo is written into the page as a JPEG data link (<pre id="r<n>">),
// read back by "Static photos to redo" from the page Cloudflare returns ("Render Static Photo", /content)
const compose = async (pImg0, psuImg, LINE) => {
  // below the floor line becomes plain white, so the white cut below removes the reflection with the background
  const fixed = dropBelow(pImg0, LINE);
  if (fixed) await loaded(fixed);
  const pImg = fixed || pImg0;
  const out = document.createElement('canvas'); out.width = W; out.height = ${H};
  const g = out.getContext('2d');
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
  return out.toDataURL('image/jpeg', 0.9);
};
(async () => {
  const psuImg = document.getElementById('psu');
  await Promise.all([loaded(document.getElementById('bg'))].concat(psuImg ? [loaded(psuImg)] : []));
  for (const job of window.__JOBS || []) {
    const img = document.getElementById('p' + job.n);
    const r = document.createElement('pre'); r.id = 'r' + job.n;
    try { await loaded(img); if (img.naturalWidth) r.textContent = await compose(img, job.combo ? psuImg : null, job.line); } catch (e) {}
    document.body.appendChild(r);
  }
  // the photos sent in are taken out, so the page that comes back holds only the finished photos
  document.querySelectorAll('img').forEach((im) => im.remove());
  const d = document.createElement('i'); d.id = 'ready'; document.body.appendChild(d);
})();`;
// the photos, 3 to a page (Cloudflare takes only a few pages a minute)
const jobs = [];
const out = [];
for (let i = 0; i < files.length; i++) {
  const f = files[i];
  let src = '';
  try { src = await dataUrl(i); } catch (e) {}
  if (!src) continue;
  const line = floorOf(i);
  jobs.push({ n: f.json.n, src, line, combo: i === caseAt && !!psuSrc });
}
for (let j = 0; j < jobs.length; j += 3) {
  const part = jobs.slice(j, j + 3);
  const psu = part.some((x) => x.combo);
  const html = '<!doctype html><html><head><style>html,body{margin:0;padding:0}img,pre{display:none}</style></head><body>'
    + '<img id="bg" src="' + BG + '">' + part.map((x) => '<img id="p' + x.n + '" src="' + x.src + '">').join('')
    + (psu ? '<img id="psu" src="' + psuSrc + '">' : '')
    + '<script>window.__JOBS = ' + JSON.stringify(part.map((x) => ({ n: x.n, line: x.line, combo: x.combo }))) + ';' + script + '</script></body></html>';
  out.push({ json: {
    ns: part.map((x) => x.n), combos: part.filter((x) => x.combo).map((x) => x.n), reflections: part.filter((x) => x.line).map((x) => x.n), skip: false,
    content_request: {
      html,
      viewport: { width: 800, height: 600, deviceScaleFactor: 1 },
      gotoOptions: { waitUntil: 'load', timeout: 45000 },
      waitForSelector: { selector: '#ready', timeout: 45000 },
    },
  } });
}
return out.length ? out : raw;
