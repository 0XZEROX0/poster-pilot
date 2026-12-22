// "Combo photo first" Code node of "Static OS - Website page edit": the rendered case + power supply photo (when it
// worked) goes first, as the main photo, then every ticked photo in the ticked order.
const files = $('Link photo files').all();
const p = $('Get Product').first().json || {};
const base = String(p.slug || 'product').replace(/__trashed$/, '').slice(0, 80);
let combo = null;
try {
  const buf = await this.helpers.getBinaryDataBuffer(0, 'data');
  if (buf && buf.length > 5000 && buf[0] === 0xff && buf[1] === 0xd8) {
    const fileName = base + '-combo-' + Date.now() + '.jpg';
    combo = { json: { n: -1, fileName, mime: 'image/jpeg', combo: true }, binary: { data: { ...$input.first().binary.data, mimeType: 'image/jpeg', fileName } } };
  }
} catch (e) {}
return combo ? [combo, ...files] : files;
