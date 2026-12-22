// "Check request" Code node of "Static OS - Website page edit" (static-os-webpage-edit).
// Only a member whose role has the right permission may read or change a product page on static-eg.com:
//   read            any of prices.webpage.photos / .seo / .text
//   photos, upload, linkread, linkadd  prices.webpage.photos  ("Change website photos")
//   seo             prices.webpage.seo     ("Change website title and SEO")
//   rewrite         prices.webpage.text    ("Rewrite website text")
// and Edit prices (prices.edit) for every change. The owner may do everything.
const m = $('Member').first().json || {};
const f = m.fields || {};
const role = (f.role && f.role.stringValue) || '';
let perms = [];
try { perms = ((($('Role').first().json.fields || {}).perms || {}).arrayValue || {}).values || []; perms = perms.map((v) => v.stringValue); } catch (e) { perms = []; }
const owner = role === 'owner';
const has = (p) => owner || perms.includes(p);
const body = $('Page from the app').first().json.body || {};
const action = String(body.action || '');
const id = Number(body.id);
const NEED = { read: ['prices.webpage.photos', 'prices.webpage.seo', 'prices.webpage.text'], photos: ['prices.webpage.photos'], upload: ['prices.webpage.photos'], linkread: ['prices.webpage.photos'], linkadd: ['prices.webpage.photos'], seo: ['prices.webpage.seo'], rewrite: ['prices.webpage.text'] };
const str = (v, max) => String(v == null ? '' : v).replace(/\s+/g, ' ').trim().slice(0, max);
let error = '';
if (!f.name || m.error) error = 'Not a member';
else if (!NEED[action]) error = 'Unknown action';
else if (!(Number.isInteger(id) && id > 0)) error = 'Bad product';
else if (!NEED[action].some(has)) error = 'Your role may not do this';
else if (action !== 'read' && action !== 'linkread' && !has('prices.edit')) error = 'Your role may not edit prices';
const out = { ok: !error, error, action, id, who: (f.name && f.name.stringValue) || '' };
if (!error && action === 'seo') {
  out.name = str(body.name, 200);
  out.slug = String(body.slug || '').toLowerCase().replace(/[^a-z0-9-]+/g, '-').replace(/-+/g, '-').replace(/^-|-$/g, '').slice(0, 190);
  out.focus = str(body.focus, 200);
  out.seoTitle = str(body.seoTitle, 200);
  out.metaDesc = str(body.metaDesc, 320);
  if (!out.name) { out.ok = false; out.error = 'The title is empty'; }
}
if (!error && action === 'photos') {
  out.order = String(body.order || '').split(',').map(Number).filter((n) => Number.isInteger(n) && n > 0).slice(0, 30);
  if (!out.order.length) { out.ok = false; out.error = 'Keep at least one photo'; }
}
if (!error && action === 'upload') {
  const mt = String(body.file || '').match(/^data:image\/(jpeg|png|webp);base64,([A-Za-z0-9+/=]+)$/);
  if (!mt || mt[2].length > 14000000) { out.ok = false; out.error = 'Not a photo, or too big'; }
  else { out.mime = 'image/' + mt[1]; out.ext = mt[1] === 'jpeg' ? 'jpg' : mt[1]; out.main = String(body.main) === '1'; }
}
// a page with new photos: read it (linkread), then add the photos the person ticked (linkadd, the website downloads them)
const httpUrl = (u) => { const v = String(u || '').trim(); return /^https?:\/\/[^\s"'<>]+\.[^\s"'<>]+$/i.test(v) && v.length <= 2000 && !/^https?:\/\/(localhost|127\.|10\.|192\.168\.|169\.254\.|\[)/i.test(v) ? v : ''; };
if (!error && action === 'linkread') {
  out.link = httpUrl(body.link);
  if (!out.link) { out.ok = false; out.error = 'Not a page link'; }
}
if (!error && action === 'linkadd') {
  out.urls = [...new Set(String(body.urls || '').split('\n').map(httpUrl).filter(Boolean))].slice(0, 20);
  out.main = String(body.main) === '1';
  // replace = the ticked photos become the page's only photos (the old ones leave the page, they stay in the media library)
  out.replace = String(body.replace) === '1';
  // combo: this ticked power supply photo is put into the main photo beside the case (the first ticked case photo)
  out.mix = httpUrl(body.mix);
  if (out.mix && !out.urls.includes(out.mix)) out.mix = '';
  // onStatic = each photo is put on the Static background (default; the app sends onStatic=0 to keep the photos as they are)
  out.onStatic = String(body.onStatic) !== '0';
  if (!out.urls.length) { out.ok = false; out.error = 'Pick at least one photo'; }
}
if (!error && action === 'rewrite') out.note = str(body.note, 1000);
return [{ json: out }];
