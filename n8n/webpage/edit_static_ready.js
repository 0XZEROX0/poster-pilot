// "Static photos ready" Code node of "Static OS - Website page edit" (action linkadd): each photo rendered on the Static
// background (a JPEG from "Render Static Photo", or from "Render Static Photo again" when the first try was refused), or
// the photo as it came when both failed. A combo's case + power supply photo goes first, as the main photo; the rest keep
// the ticked order.
const pages = $('Static photos to redo').all();
const files = $('Link photo files').all();
const p = $('Get Product').first().json || {};
const base = String(p.slug || 'product').replace(/__trashed$/, '').slice(0, 80);
const isJpeg = (buf) => !!(buf && buf.length > 5000 && buf[0] === 0xff && buf[1] === 0xd8);
const out = [];
for (let i = 0; i < pages.length; i++) {
  const pg = pages[i].json || {};
  const orig = files.find((f) => f.json.n === pg.n) || files[i];
  let bin = null;
  if (pg.ok1) bin = pages[i].binary && pages[i].binary.data;
  else if (!pg.skip) {
    try { if (isJpeg(await this.helpers.getBinaryDataBuffer(i, 'data'))) bin = $input.all()[i].binary.data; } catch (e) {}
  }
  if (bin) {
    const fileName = base + '-' + Date.now() + '-' + (pg.n + 1) + '.jpg';
    out.push({ json: { n: pg.n, fileName, mime: 'image/jpeg', combo: !!pg.combo, onStatic: true }, binary: { data: { ...bin, mimeType: 'image/jpeg', fileName } } });
  } else if (orig) out.push(orig);
}
out.sort((a, b) => (b.json.combo ? 1 : 0) - (a.json.combo ? 1 : 0));
return out.length ? out : files;
