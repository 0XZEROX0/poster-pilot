// A photo that is already cut out (it has a transparent background) is used as it is.
// Sending it to the AI cut-out again damaged it: see-through parts such as a glass side panel came out grey and smeared.
// Only for a photo link you pasted yourself, a photo from the items folder, or a link that says it is a background-removed image (e.g. ...ProductRemoveBg...).
// Photos the workflow finds on its own are still cut out as before.
const base = $('Loop Over Items').first().json;
let buf = null;
try { buf = await this.helpers.getBinaryDataBuffer($itemIndex, 'data'); } catch (e) {}
const ascii = (b, s, e) => b.slice(s, e).toString('latin1');
let alpha = false;
let kind = '';
if (buf && buf.length > 40) {
  if (buf[0] === 0x89 && ascii(buf, 1, 4) === 'PNG') {
    kind = 'png';
    const colorType = buf[25];
    alpha = colorType === 4 || colorType === 6;
    if (!alpha) { const idat = buf.indexOf('IDAT', 8, 'latin1'); const trns = buf.indexOf('tRNS', 8, 'latin1'); alpha = trns > 0 && (idat < 0 || trns < idat); }
  } else if (ascii(buf, 0, 4) === 'RIFF' && ascii(buf, 8, 12) === 'WEBP') {
    const chunk = ascii(buf, 12, 16);
    kind = 'webp ' + chunk.trim();
    if (chunk === 'VP8X') alpha = (buf[20] & 0x10) !== 0;
    else if (chunk === 'VP8L') alpha = ((buf.readUInt32LE(21) >>> 28) & 1) === 1;
  }
}
const url = String(base.product_image_url || '');
// A see-through PNG you put in the items folder yourself (2026-12-22, e.g. a clean cut-out of a white RAM on a white photo)
// is used as it is too, instead of being cut out again.
const fromItemsFolder = !!base.item_photo_file_id && !base.item_photo_from_cache;
const trusted = !!base.manual_link_input || fromItemsFolder || /remove-?bg|nobg|no-bg|transparent|cutout|cut-out/i.test(url);
return { json: { ...$json, photo_kind: kind, photo_has_alpha: alpha, already_cut_out: alpha && trusted }, binary: $input.item.binary };
