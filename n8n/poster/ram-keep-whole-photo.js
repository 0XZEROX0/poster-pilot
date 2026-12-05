// RAM: Keep Whole Photo (user, 2026-12-01). The AI cut-out bites into a silver / white RAM heat spreader on a white photo
// (Patriot Viper Elite 5 came out with a big missing piece). For a RAM stick the whole photo is passed on uncut instead,
// and the poster page cuts it by its background colour and keeps everything inside the bar (Multi Item Layout, RAM rule).
// Not for a photo that is already see-through, and not for a motherboard or graphics card whose name says DDR5 / GDDR, or a laptop with its RAM in the name.
const base = $('Loop Over Items').first().json;
const j = { ...$json };
let binary = $input.item.binary;
const name = String(base.item_name || j.item_name || '');
const isRam = /\b(?:ddr[345]|dimm|ram)\b|\d\s*(?:mhz|mt\/s)\b/i.test(name)
  && !/\b(?:ssd|nvme|m\.2|gddr\d|rtx|gtx|radeon|rx\s?\d|arc)\b/i.test(name)
  && !/\b[abhxz]\d{3}[a-z]?\b/i.test(name)
  && !/laptop|notebook|\bcore\b|ryzen|\d{2,3}\s*hz\b|monitor/i.test(name);
// Redo with instructions (2026-12-04): a product whose note asked to keep the whole photo (cut_mode 'whole', e.g. a case sold
// with its power supply where the AI cut-out kept only one of them) is passed on uncut the same way.
// 'main' (keep only the biggest object, e.g. the case without the power supply in its photo) starts from the whole photo too;
// the poster page then keeps only the biggest object ('Redo note: Apply to layout').
const cm = String(base.cut_mode || j.cut_mode || '');
const whole = cm === 'whole' || cm === 'main';
if ((isRam || whole) && j.cutout_kind !== 'exact') {
  try {
    const url = String(base.product_image_url || '');
    let origin = 'https://www.google.com/'; try { origin = new URL(url).origin + '/'; } catch (e) {}
    const got = await this.helpers.httpRequest({ method: 'GET', url, encoding: 'arraybuffer', timeout: 30000, headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36', Accept: 'image/png,image/jpeg,image/*;q=0.9,*/*;q=0.8', Referer: origin } });
    const orig = Buffer.from(got);
    const png = orig[0] === 0x89 && orig.toString('latin1', 1, 4) === 'PNG', jpg = orig[0] === 0xff && orig[1] === 0xd8;
    if (orig.length > 1000 && (png || jpg)) {
      binary = { ...(binary || {}), data: await this.helpers.prepareBinaryData(orig, png ? 'photo.png' : 'photo.jpg', png ? 'image/png' : 'image/jpeg') };
      j.cutout_kind = isRam ? 'ram-whole' : 'whole'; j.cutout_note = isRam ? 'RAM: whole photo, cut in the page' : cm === 'main' ? 'Whole photo (redo note), the page keeps only the biggest object' : 'Whole photo (redo note), cut in the page';
    }
  } catch (e) { j.cutout_note = String(j.cutout_note || '') + ' (whole photo failed: ' + String(e && e.message || e).slice(0, 120) + ')'; }
}
return { json: j, binary };
