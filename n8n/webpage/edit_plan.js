// "Plan" Code node of "Static OS - Website page edit": what to send to WooCommerce for this change (PUT products/<id>).
// read -> nothing. photos -> the images in the new order (first = main photo), the rest leave the page (they stay in
// the media library). upload -> the new photo added (as main when asked). seo -> title, link, Rank Math fields (and the
// title heading at the top of the description). rewrite -> Claude's new description (spec values checked, links paragraph and empty Rank Math fields filled, Asus -> ASUS name spelling), only when it kept every photo and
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
  if (old && c.name !== old) description = description.replace(new RegExp('(<h([2-4])[^>]*>)\\s*' + esc + '\\s*(</h\\2>)', 'i'), '$1' + c.name + '$3');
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
  let meta = '';
  const mi = html.lastIndexOf('<<<META>>>');
  if (mi >= 0) { meta = html.slice(mi + 10).replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim(); html = html.slice(0, mi).trim(); }
  html = html.replace(/<!--[\s\S]*?-->\s*/g, '').trim();
  const before = String(p.description || '');
  const srcs = [...before.matchAll(/<img[^>]+src="([^"]+)"/gi)].map((x) => x[1]);
  // every spec value that has a number in it must still be there (the Specifications may be reformatted, never cut)
  const plain = (t) => String(t || '').replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/\s+/g, ' ');
  const specsOf = (t) => { const i = t.search(/<h[1-6][^>]*>\s*Specifications/i); return i >= 0 ? t.slice(i) : (/<p[\s>]/i.test(t) ? '' : t); };
  const tokens = [...new Set(plain(specsOf(before)).split(' ').filter((w) => /\d/.test(w)))];
  const newSpecs = plain(specsOf(html));
  const lost = tokens.filter((w) => !newSpecs.includes(w));
  if (!html) error = 'The AI gave no text' + (r.error ? ': ' + (r.error.message || r.error.type || '') : '');
  else if (r.stop_reason === 'max_tokens') error = 'The new text was cut off. Try again.';
  else if (html.length < before.length * 0.4) error = 'The new text was much shorter than the old one, so it was not saved.';
  else if (srcs.some((s) => !html.includes(s))) error = 'The new text lost a photo, so it was not saved.';
  else if (!/<h[1-6][^>]*>\s*Specifications/i.test(html) && (/<h[1-6][^>]*>\s*Specifications/i.test(before) || tokens.length)) error = 'The new text lost the Specifications, so it was not saved.';
  else if (tokens.length && lost.length > Math.max(1, tokens.length * 0.03)) error = 'The new text lost some specifications (' + lost.slice(0, 4).join(', ') + '), so it was not saved.';
  else {
    // photos between the sections (like the MSI MAG 276QE27 page): when the text has none, the first two gallery photos
    // go before "Why Choose" and before "Specifications"
    if (!/<img\s/i.test(html) && (p.images || []).length) {
      const g = p.images;
      const nm = String(p.name || '').replace(/"/g, '&quot;');
      const pic = (im) => '<p><a href="' + im.src + '"><img class="aligncenter size-full wp-image-' + im.id + '" src="' + im.src + '" alt="' + nm + '" /></a></p>\n';
      const put = (re, im) => { const at = html.search(re); if (at >= 0) html = html.slice(0, at) + pic(im) + html.slice(at); };
      put(/<h[1-6][^>]*>\s*Why Choose/i, g[0]);
      put(/<h[1-6][^>]*>\s*Specifications/i, g[1] || g[0]);
    }
    // links paragraph (category + brand pages on static-eg.com) before the Specifications, like new pages get
    const CAT_PATH = { 35: 'pc-components/motherboard', 38: 'pc-components/processors', 36: 'pc-components/graphic-card', 37: 'pc-components/ram', 40: 'pc-components/power-supply', 59: 'pc-components/cpu-cooling', 801: 'pc-components/cpu-cooling/air-cooler', 802: 'pc-components/cpu-cooling/liquide-cooler', 102: 'pc-components/fan', 130: 'pc-components/case', 23: 'monitors', 61: 'accessories/mouse', 62: 'accessories/headphones', 64: 'accessories/mouse-pad', 68: 'accessories/microphones', 74: 'accessories/thermal-paste', 129: 'accessories/keyboards', 803: 'accessories/fan-hub', 817: 'accessories/gamepad', 818: 'accessories/stand-and-arms', 819: 'accessories/speakers', 50: 'storage/ssd', 666: 'storage', 680: 'laptops' };
    const LABEL = { 35: 'motherboards', 38: 'processors', 36: 'graphics cards', 37: 'RAM kits', 40: 'power supplies', 59: 'CPU coolers', 801: 'air coolers', 802: 'liquid coolers', 102: 'case fans', 130: 'PC cases', 23: 'gaming monitors', 61: 'gaming mice', 62: 'headsets', 64: 'mouse pads', 68: 'microphones', 74: 'thermal pastes', 129: 'keyboards', 803: 'fan hubs', 817: 'gamepads', 818: 'monitor stands and arms', 819: 'speakers', 50: 'SSDs', 666: 'storage drives', 680: 'laptops' };
    const cat = (p.categories || []).map((x) => x.id).find((id) => CAT_PATH[id]);
    const brand = (p.brands || [])[0];
    if (!/product-brand\/|product-category\//.test(html) && (cat || brand)) {
      const links = [];
      if (cat) links.push('Browse more <a href="https://static-eg.com/product-category/' + CAT_PATH[cat] + '/">' + LABEL[cat] + '</a>');
      if (brand) links.push((links.length ? 'see the full range of ' : 'Browse the full range of ') + '<a href="https://static-eg.com/product-brand/' + brand.slug + '/">' + brand.name + ' products</a> at Static');
      const lp = '<p>' + links.join(' or ') + '.</p>\n';
      const at = html.search(/(<p><a [^>]*><img [^>]*><\/a><\/p>\s*)?<h[1-6][^>]*>\s*Specifications/i);
      html = at >= 0 ? html.slice(0, at) + lp + html.slice(at) : html + '\n' + lp;
    }
    body = { description: html };
    // the name in the new title heading: when it only fixes the spelling (Asus -> ASUS), the product name follows
    const old = String(p.name || '');
    const title = plain((html.match(/^\s*<h[1-4][^>]*>([\s\S]*?)<\/h[1-4]>/i) || [])[1] || '').trim();
    const name = title && title.toLowerCase() === old.toLowerCase() ? title : old;
    if (name !== old) body.name = name;
    // Rank Math: fill what is empty (or still the old spelling of the name); never change what someone wrote
    const m = {};
    for (const x of p.meta_data || []) m[x.key] = String(x.value == null ? '' : x.value);
    const metaOut = [];
    const same = (v) => !v || v.toLowerCase() === old.toLowerCase();
    if (same(m.rank_math_focus_keyword) && m.rank_math_focus_keyword !== name) metaOut.push({ key: 'rank_math_focus_keyword', value: name });
    if (!m.rank_math_title) metaOut.push({ key: 'rank_math_title', value: name + ' - Best Price in Egypt | Static' });
    if (!m.rank_math_description) {
      const first = plain((html.replace(/^\s*<h[1-6][^>]*>[\s\S]*?<\/h[1-6]>/i, '').match(/<p[^>]*>([\s\S]*?)<\/p>/i) || [])[1] || '').trim();
      let d = meta.length >= 80 ? meta : first;
      if (d.length > 160) { d = d.slice(0, 159); d = d.slice(0, d.lastIndexOf(' ') > 60 ? d.lastIndexOf(' ') : d.length).replace(/[,;:.\s]+$/, '') + '…'; }
      if (d) metaOut.push({ key: 'rank_math_description', value: d });
    }
    if (metaOut.length) body.meta_data = metaOut;
    if (name !== old) body.images = images.map((im) => ({ id: im.id, alt: im.alt === old ? name : im.alt }));
  }
}
return [{ json: { ok: !error, error, hasBody: !!body && !error, body: body || {} } }];
