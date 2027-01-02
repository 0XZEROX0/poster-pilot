// After the AI cut-out: a photo on a plain, even background (studio white or grey) is passed on UNCUT instead,
// because the poster page then removes that background exactly by its colour. The AI guesses the shape and eats light edges (a white keyboard case came out with
// bites and a grey rim). The AI result stays the referee, and is kept whenever the exact cut is not clearly safe.
// zlib is not allowed in this n8n, so the PNG data is unpacked by a small inflate written out here.
function inflate(src, start) {
  const out = []; let pos = start + 2, bit = 0, buf = 0, total = 0;
  let chunk = Buffer.alloc(1 << 20), cp = 0;
  const all = () => Buffer.concat(out.concat([chunk.slice(0, cp)]));
  const emit = v => { if (cp === chunk.length) { out.push(chunk); chunk = Buffer.alloc(1 << 20); cp = 0; } chunk[cp++] = v; total++; };
  const back = dist => { // byte at distance dist behind the write position
    let i = cp - dist; if (i >= 0) return chunk[i];
    for (let k = out.length - 1; k >= 0; k--) { i += out[k].length; if (i >= 0) return out[k][i]; }
    throw new Error('bad distance');
  };
  const bits = n => { while (bit < n) { if (pos >= src.length) throw new Error('short data'); buf |= src[pos++] << bit; bit += 8; } const v = buf & ((1 << n) - 1); buf >>>= n; bit -= n; return v; };
  const build = lens => { const count = new Uint16Array(16), offs = new Uint16Array(16), sym = new Uint16Array(lens.length);
    for (let i = 0; i < lens.length; i++) count[lens[i]]++; count[0] = 0;
    for (let i = 1; i < 16; i++) offs[i] = offs[i - 1] + count[i - 1];
    for (let i = 0; i < lens.length; i++) if (lens[i]) sym[offs[lens[i]]++] = i;
    return { count, sym }; };
  const decode = t => { let code = 0, first = 0, index = 0;
    for (let len = 1; len < 16; len++) { code |= bits(1); const c = t.count[len]; if (code - c < first) return t.sym[index + (code - first)]; index += c; first += c; first <<= 1; code <<= 1; }
    throw new Error('bad code'); };
  const LB = [3,4,5,6,7,8,9,10,11,13,15,17,19,23,27,31,35,43,51,59,67,83,99,115,131,163,195,227,258], LE = [0,0,0,0,0,0,0,0,1,1,1,1,2,2,2,2,3,3,3,3,4,4,4,4,5,5,5,5,0];
  const DB = [1,2,3,4,5,7,9,13,17,25,33,49,65,97,129,193,257,385,513,769,1025,1537,2049,3073,4097,6145,8193,12289,16385,24577], DE = [0,0,0,0,1,1,2,2,3,3,4,4,5,5,6,6,7,7,8,8,9,9,10,10,11,11,12,12,13,13];
  const ORD = [16,17,18,0,8,7,9,6,10,5,11,4,12,3,13,2,14,1,15];
  let fixL = null, fixD = null, last = 0;
  while (!last) {
    last = bits(1); const type = bits(2);
    if (type === 0) { bit = 0; buf = 0; const len = src[pos] | (src[pos + 1] << 8); pos += 4; for (let i = 0; i < len; i++) emit(src[pos++]); continue; }
    let tl, td;
    if (type === 1) {
      if (!fixL) { const l = new Uint8Array(288); l.fill(8, 0, 144); l.fill(9, 144, 256); l.fill(7, 256, 280); l.fill(8, 280, 288); fixL = build(l); fixD = build(new Uint8Array(30).fill(5)); }
      tl = fixL; td = fixD;
    } else if (type === 2) {
      const hl = bits(5) + 257, hd = bits(5) + 1, hc = bits(4) + 4, cl = new Uint8Array(19);
      for (let i = 0; i < hc; i++) cl[ORD[i]] = bits(3);
      const tc = build(cl), lens = new Uint8Array(hl + hd); let i = 0;
      while (i < hl + hd) { const s = decode(tc);
        if (s < 16) lens[i++] = s;
        else { let rep = 0, v = 0; if (s === 16) { v = lens[i - 1]; rep = 3 + bits(2); } else if (s === 17) rep = 3 + bits(3); else rep = 11 + bits(7); while (rep--) lens[i++] = v; } }
      tl = build(lens.subarray(0, hl)); td = build(lens.subarray(hl));
    } else throw new Error('bad block');
    for (;;) { const s = decode(tl);
      if (s < 256) emit(s);
      else if (s === 256) break;
      else { const len = LB[s - 257] + bits(LE[s - 257]); const ds = decode(td); const dist = DB[ds] + bits(DE[ds]);
        if (dist > total) throw new Error('bad distance');
        if (dist <= cp && cp + len <= chunk.length) { for (let i = 0; i < len; i++, cp++) chunk[cp] = chunk[cp - dist]; total += len; }
        else for (let i = 0; i < len; i++) emit(back(dist)); } }
  }
  return all();
}
function pngDecode(buf) {
  if (!buf || buf.length < 60 || buf[0] !== 0x89 || buf.toString('latin1', 1, 4) !== 'PNG') return null;
  let p = 8, W = 0, H = 0, depth = 0, ct = 0, il = 0, pal = null, trns = null; const idat = [];
  while (p + 8 <= buf.length) {
    const len = buf.readUInt32BE(p), type = buf.toString('latin1', p + 4, p + 8), s = p + 8;
    if (type === 'IHDR') { W = buf.readUInt32BE(s); H = buf.readUInt32BE(s + 4); depth = buf[s + 8]; ct = buf[s + 9]; il = buf[s + 12]; }
    else if (type === 'PLTE') pal = buf.slice(s, s + len);
    else if (type === 'tRNS') trns = buf.slice(s, s + len);
    else if (type === 'IDAT') idat.push(buf.slice(s, s + len));
    else if (type === 'IEND') break;
    p = s + len + 4;
  }
  const ch = { 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 }[ct];
  if (!W || !H || depth !== 8 || il !== 0 || !ch || W * H > 6000000) return null;
  const raw = inflate(Buffer.concat(idat), 0);
  const bpp = ch, stride = W * bpp;
  if (raw.length < (stride + 1) * H) return null;
  const px = Buffer.alloc(stride * H);
  for (let y = 0; y < H; y++) {
    const f = raw[y * (stride + 1)], ro = y * (stride + 1) + 1, o = y * stride, up = o - stride;
    for (let i = 0; i < stride; i++) {
      const a = i >= bpp ? px[o + i - bpp] : 0, b = y ? px[up + i] : 0, c = (y && i >= bpp) ? px[up + i - bpp] : 0;
      let v = raw[ro + i];
      if (f === 1) v += a; else if (f === 2) v += b; else if (f === 3) v += (a + b) >> 1;
      else if (f === 4) { const pp = a + b - c, pa = Math.abs(pp - a), pb = Math.abs(pp - b), pc = Math.abs(pp - c); v += (pa <= pb && pa <= pc) ? a : (pb <= pc ? b : c); }
      px[o + i] = v & 255;
    }
  }
  const out = Buffer.alloc(W * H * 4);
  for (let k = 0, q = 0, n = W * H; k < n; k++, q += 4) {
    if (ct === 6) { out[q] = px[q]; out[q + 1] = px[q + 1]; out[q + 2] = px[q + 2]; out[q + 3] = px[q + 3]; }
    else if (ct === 2) { out[q] = px[k * 3]; out[q + 1] = px[k * 3 + 1]; out[q + 2] = px[k * 3 + 2]; out[q + 3] = 255; }
    else if (ct === 0) { out[q] = out[q + 1] = out[q + 2] = px[k]; out[q + 3] = 255; }
    else if (ct === 4) { out[q] = out[q + 1] = out[q + 2] = px[k * 2]; out[q + 3] = px[k * 2 + 1]; }
    else { const i = px[k]; if (!pal) return null; out[q] = pal[i * 3]; out[q + 1] = pal[i * 3 + 1]; out[q + 2] = pal[i * 3 + 2]; out[q + 3] = trns && i < trns.length ? trns[i] : 255; }
  }
  return { W, H, d: out };
}
// A photo on a plain, even background (studio white/grey) is cut out exactly by its background colour.
// The AI cut-out guesses the shape and eats light edges (a white keyboard case on a light backdrop), so here the
// exact cut is preferred, and the AI result is only used as a referee: the exact cut must keep what the AI kept.
function cleanCut(origBuf, aiBuf) {
  const o = pngDecode(origBuf); if (!o) return { why: 'photo is not a simple PNG' };
  const W = o.W, H = o.H, d = o.d, N = W * H, T = 22;
  const rs = [], gs = [], bs = [];
  const samp = (x, y) => { const k = (y * W + x) * 4; if (d[k + 3] > 250) { rs.push(d[k]); gs.push(d[k + 1]); bs.push(d[k + 2]); } };
  let n = 0; for (let i = 0; i < W; i += 2) { samp(i, 0); samp(i, H - 1); n += 2; } for (let j = 0; j < H; j += 2) { samp(0, j); samp(W - 1, j); n += 2; }
  if (rs.length < n * 0.98) return { why: 'photo already has see-through parts' };
  const med = a => { const s = a.slice().sort((p, q) => p - q); return s[s.length >> 1]; };
  const br = med(rs), bg = med(gs), bb = med(bs);
  let ok = 0; for (let m = 0; m < rs.length; m++) if (Math.abs(rs[m] - br) + Math.abs(gs[m] - bg) + Math.abs(bs[m] - bb) <= T) ok++;
  if (ok < rs.length * 0.97) return { why: 'background is not plain' };
  const dist = k => { const q = k * 4; return Math.abs(d[q] - br) + Math.abs(d[q + 1] - bg) + Math.abs(d[q + 2] - bb); };
  const bgm = new Uint8Array(N), st = new Int32Array(N); let sp = 0;
  const push = k => { if (!bgm[k] && dist(k) <= T) { bgm[k] = 1; st[sp++] = k; } };
  for (let a = 0; a < W; a++) { push(a); push((H - 1) * W + a); } for (let b = 0; b < H; b++) { push(b * W); push(b * W + W - 1); }
  while (sp > 0) { const k = st[--sp], kx = k % W, ky = (k - kx) / W; if (kx > 0) push(k - 1); if (kx < W - 1) push(k + 1); if (ky > 0) push(k - W); if (ky < H - 1) push(k + W); }
  const lab = new Int32Array(N), comps = [null]; let cid = 0;
  for (let q = 0; q < N; q++) {
    if (bgm[q] || lab[q]) continue;
    cid++; let area = 0, x0 = W, y0 = H, x1 = -1, y1 = -1; lab[q] = cid; sp = 0; st[sp++] = q;
    while (sp > 0) { const k2 = st[--sp], cx = k2 % W, cy = (k2 - cx) / W; area++; if (cx < x0) x0 = cx; if (cx > x1) x1 = cx; if (cy < y0) y0 = cy; if (cy > y1) y1 = cy;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { const nx = cx + dx, ny = cy + dy; if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue; const nk = ny * W + nx; if (!bgm[nk] && !lab[nk]) { lab[nk] = cid; st[sp++] = nk; } } }
    comps.push({ area, x0, y0, x1, y1 });
  }
  let big = 0; for (let u = 1; u <= cid; u++) if (!big || comps[u].area > comps[big].area) big = u;
  if (!big) return { why: 'nothing left after the cut' };
  const B = comps[big];
  if (B.x0 <= 1 || B.y0 <= 1 || B.x1 >= W - 2 || B.y1 >= H - 2) return { why: 'product touches the edge of the photo' };
  // referee: the AI cut-out (same photo). Only parts the AI also saw as product are kept, the rest (logo, text, shadow specks) goes.
  const ai = aiBuf ? pngDecode(aiBuf) : null;
  if (!ai || ai.W !== W || ai.H !== H) return { why: 'no AI cut-out of the same size to compare with' };
  const aiOn = k => ai.d[k * 4 + 3] > 128;
  const hit = new Int32Array(cid + 1); let aiAll = 0, aiKept = 0;
  for (let k = 0; k < N; k++) if (aiOn(k)) { aiAll++; if (lab[k]) hit[lab[k]]++; }
  if (aiAll < N * 0.005) return { why: 'AI cut-out is empty' };
  const keep = new Uint8Array(cid + 1); let kept = 0;
  for (let v = 1; v <= cid; v++) if (v === big || hit[v] >= comps[v].area * 0.5) { keep[v] = 1; kept += comps[v].area; aiKept += hit[v]; }
  if (aiKept < aiAll * 0.93) return { why: 'the plain cut would lose part of the product (' + Math.round(100 * aiKept / aiAll) + '% kept)' };
  if (kept > aiAll * 1.5 || kept > N * 0.85) return { why: 'the plain cut keeps too much around the product' };
  // the poster page removes a plain background itself, and keeps every part that is big enough and not in the logo corner.
  // If that would keep parts the AI did not see as product (text, a second object), the AI cut-out stays.
  const minArea = Math.max(20, N * 0.00004); let extra = 0;
  for (let v = 1; v <= cid; v++) { const c = comps[v]; const corner = c.x1 < W * 0.35 && c.y1 < H * 0.28; if (!keep[v] && c.area >= minArea && !corner) extra += c.area; }
  if (extra > aiAll * 0.02) return { why: 'other things in the photo besides the product' };
  return { ok: true, kept: Math.round(100 * aiKept / aiAll), more: Math.round(100 * kept / aiAll) };
}

const base = $('Loop Over Items').first().json;
const j = { ...$json };
let binary = $input.item.binary;
try {
  const ai = await this.helpers.getBinaryDataBuffer($itemIndex, 'data');
  const url = String(base.product_image_url || '');
  let origin = 'https://www.google.com/'; try { origin = new URL(url).origin + '/'; } catch (e) {}
  const got = await this.helpers.httpRequest({ method: 'GET', url, encoding: 'arraybuffer', timeout: 30000, headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36', Accept: 'image/png,image/jpeg,image/*;q=0.9,*/*;q=0.8', Referer: origin } });
  const orig = Buffer.from(got);
  const r = cleanCut(orig, ai);
  if (r.ok) {
    binary = { ...(binary || {}), data: await this.helpers.prepareBinaryData(orig, 'photo.png', 'image/png') };
    j.cutout_kind = 'exact'; j.cutout_note = 'plain background: keeps ' + r.kept + '% of the AI cut-out, ' + r.more + '% of its size';
  } else { j.cutout_kind = 'ai'; j.cutout_note = r.why; }
} catch (e) { j.cutout_kind = 'ai'; j.cutout_note = 'exact cut failed: ' + String(e && e.message || e).slice(0, 200); }
return { json: j, binary };