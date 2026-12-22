// "Link photo files" Code node of "Static OS - Website page edit" (action linkadd): the downloaded photos, named for the
// website (<slug>-<time>-<n>.<ext>). A link that did not give a photo is left out (and counted in "skipped").
const list = $('Link photo list').all();
const p = $('Get Product').first().json || {};
const base = String(p.slug || 'product').replace(/__trashed$/, '').slice(0, 80);
const EXT = { 'image/jpeg': 'jpg', 'image/jpg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'image/avif': 'avif', 'image/gif': 'gif' };
const out = [];
$input.all().forEach((item, i) => {
  const bin = item.binary && item.binary.data;
  const mime = bin ? String(bin.mimeType || '').toLowerCase().split(';')[0] : '';
  const fromUrl = (String((list[i] || {}).json.url || '').match(/\.(jpe?g|png|webp|avif)(\?|$)/i) || [])[1];
  const ext = EXT[mime] || (fromUrl ? fromUrl.toLowerCase().replace('jpeg', 'jpg') : '');
  if (!bin || !ext || item.json.error) return;
  const type = mime && EXT[mime] ? mime : 'image/' + (ext === 'jpg' ? 'jpeg' : ext);
  const fileName = base + '-' + Date.now() + '-' + (i + 1) + '.' + ext;
  out.push({ json: { n: i, fileName, mime: type }, binary: { data: { ...bin, mimeType: type, fileName } } });
});
return out.length ? out : [{ json: { none: true } }];
