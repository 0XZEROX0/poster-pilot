// "Static photos ready" Code node of "Static OS - Website page edit" (action linkadd): each photo made on the Static
// background (carried by "Static photos to redo" as JPEG text), or the photo as it came when every pass was refused.
// A combo's case + power supply photo goes first, as the main photo; the rest keep the ticked order.
const pages = $input.all().map((x) => x.json || {});
const files = $('Link photo files').all();
const p = $('Get Product').first().json || {};
const base = String(p.slug || 'product').replace(/__trashed$/, '').slice(0, 80);
const made = {}, combos = new Set();
for (const pg of pages) {
  for (const n of Object.keys(pg.got || {})) made[n] = pg.got[n];
  for (const n of pg.combos || []) combos.add(n);
}
const out = [];
for (let i = 0; i < files.length; i++) {
  const f = files[i];
  const n = f.json.n;
  if (made[n]) {
    const fileName = base + '-' + Date.now() + '-' + (n + 1) + '.jpg';
    const data = await this.helpers.prepareBinaryData(Buffer.from(made[n], 'base64'), fileName, 'image/jpeg');
    out.push({ json: { n, fileName, mime: 'image/jpeg', combo: combos.has(n), onStatic: true }, binary: { data } });
  } else out.push(f);
}
out.sort((a, b) => (b.json.combo ? 1 : 0) - (a.json.combo ? 1 : 0));
return out.length ? out : files;
