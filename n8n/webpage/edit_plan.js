// "Plan" Code node of "Static OS - Website page edit": what to send to WooCommerce for this change (PUT products/<id>).
// read -> nothing. photos -> the images in the new order (first = main photo), the rest leave the page (they stay in
// the media library). upload -> the new photo added (as main when asked). seo -> title, link, Rank Math fields (and the
// title heading at the top of the description). rewrite -> Claude's new description, only when it kept every photo and
// the Specifications.
const safe = (n) => { try { return $(n).first().json; } catch (e) { return null; } };
const c = $('Check request').first().json;
const p = $('Get Product').first().json || {};
const images = (p.images || []).map((im) => ({ id: im.id, alt: im.alt || p.name }));
let body = null;
let error = '';
if (c.action === 'photos') {
  const known = new Map(images.map((im) => [im.id, im]));
  const order = c.order.filter((n) => known.has(n));
  if (!order.length) error = 'Keep at least one photo';
  else body = { images: order.map((n) => known.get(n)) };
}
if (c.action === 'upload') {
  const up = safe('Upload Media') || {};
  if (!up.id) error = 'The website did not take the photo' + (up.message ? ': ' + up.message : '');
  else {
    const added = { id: up.id, alt: p.name };
    body = { images: c.main ? [added, ...images] : [...images, added] };
  }
}
if (c.action === 'linkadd') {
  // n8n downloaded each ticked photo and uploaded it to the media library ("Upload Link Media"), in the ticked order
  let ups = [];
  try { ups = $('Upload Link Media').all().map((x) => x.json); } catch (e) { ups = []; }
  const added = ups.filter((u) => u && u.id).map((u) => ({ id: u.id, alt: p.name }));
  if (!added.length) error = 'The photos could not be downloaded from that site' + (ups[0] && ups[0].error ? ' (' + String(ups[0].error.message || '').slice(0, 120) + ')' : '');
  else body = { images: c.replace ? added : c.main ? [...added, ...images] : [...images, ...added] };
}
if (c.action === 'seo') {
  const old = String(p.name || '');
  const esc = old.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  let description = String(p.description || '');
  if (old && c.name !== old) description = description.replace(new RegExp('(<h4[^>]*>)\\s*' + esc + '\\s*(</h4>)'), '$1' + c.name + '$2');
  body = {
    name: c.name,
    meta_data: [
      { key: 'rank_math_focus_keyword', value: c.focus },
      { key: 'rank_math_title', value: c.seoTitle },
      { key: 'rank_math_description', value: c.metaDesc },
    ],
    images: images.map((im) => ({ id: im.id, alt: im.alt === old ? c.name : im.alt })),
  };
  if (c.slug) body.slug = c.slug;
  if (description !== String(p.description || '')) body.description = description;
}
if (c.action === 'rewrite') {
  const r = safe('Rewrite Ask') || {};
  let html = (r.content || []).filter((b) => b && b.type === 'text').map((b) => b.text || '').join('').trim();
  html = html.replace(/^```(?:html)?\s*/i, '').replace(/\s*```$/, '').trim();
  const before = String(p.description || '');
  const srcs = [...before.matchAll(/<img[^>]+src="([^"]+)"/gi)].map((x) => x[1]);
  if (!html) error = 'The AI gave no text' + (r.error ? ': ' + (r.error.message || r.error.type || '') : '');
  else if (r.stop_reason === 'max_tokens') error = 'The new text was cut off. Try again.';
  else if (html.length < before.length * 0.4) error = 'The new text was much shorter than the old one, so it was not saved.';
  else if (srcs.some((s) => !html.includes(s))) error = 'The new text lost a photo, so it was not saved.';
  else if (/<h3>\s*Specifications/i.test(before) && !/<h3>\s*Specifications/i.test(html)) error = 'The new text lost the Specifications, so it was not saved.';
  else body = { description: html };
}
return [{ json: { ok: !error, error, hasBody: !!body && !error, body: body || {} } }];
