// "SEO for Rank Math" Code node (after Attach Images, before Create Product). Adds what Rank Math scores a page on:
// the URL (slug with the product name), an SEO title with the name first and a positive power word, a meta description
// that starts with the name, the primary category, and a links paragraph (category + brand pages on static-eg.com and
// the maker's official page) put before the Specifications.
const safeAll = (name) => { try { return $(name).all(); } catch (e) { return []; } };
// Category pages on static-eg.com (WooCommerce keeps the parent in the address).
const CAT_PATH = { 19: 'pc-components', 35: 'pc-components/motherboard', 38: 'pc-components/processors', 36: 'pc-components/graphic-card',
  37: 'pc-components/ram', 40: 'pc-components/power-supply', 59: 'pc-components/cpu-cooling', 801: 'pc-components/cpu-cooling/air-cooler',
  802: 'pc-components/cpu-cooling/liquide-cooler', 102: 'pc-components/fan', 130: 'pc-components/case', 23: 'monitors', 28: 'accessories',
  61: 'accessories/mouse', 62: 'accessories/headphones', 64: 'accessories/mouse-pad', 68: 'accessories/microphones', 74: 'accessories/thermal-paste',
  129: 'accessories/keyboards', 803: 'accessories/fan-hub', 817: 'accessories/gamepad', 818: 'accessories/stand-and-arms', 819: 'accessories/speakers',
  665: 'pcs/builds', 673: 'pcs/bundles', 304: 'accessories/cpu-frame', 666: 'storage', 50: 'storage/ssd', 680: 'laptops', 674: 'pcs' };
const CAT_LABEL = { motherboard: 'motherboards', processors: 'processors', 'graphic card': 'graphics cards', ram: 'RAM kits', 'power supply': 'power supplies',
  'cpu cooling': 'CPU coolers', fan: 'case fans', case: 'PC cases', monitors: 'gaming monitors', ssd: 'SSDs', storage: 'storage drives', keyboards: 'keyboards',
  mouse: 'gaming mice', 'mouse pad': 'mouse pads', headphones: 'headsets', microphones: 'microphones', 'thermal paste': 'thermal pastes', accessories: 'PC accessories',
  laptops: 'laptops', pcs: 'PCs', 'pc components': 'PC components', 'cpu frame': 'CPU frames' };
// for categories the AI has no name for
const ID_LABEL = { 801: 'air coolers', 802: 'liquid coolers', 803: 'fan hubs', 817: 'gamepads', 818: 'monitor stands and arms', 819: 'speakers', 665: 'PC builds', 673: 'bundles' };
const slugOf = (t) => String(t || 'product').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'product';
const esc = (t) => String(t || '').replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
const plainFirst = (html) => String(((String(html || '').match(/<p[^>]*>([\s\S]*?)<\/p>/i) || [])[1]) || '').replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ').trim();
const cut = (t, n) => { t = String(t || '').trim(); if (t.length <= n) return t; const c = t.slice(0, n - 1); return c.slice(0, c.lastIndexOf(' ') > 40 ? c.lastIndexOf(' ') : c.length).replace(/[,;:.\s]+$/, '') + '…'; };
const metaFor = (title, first) => { const lead = 'Buy ' + title + ' at the best price in Egypt from Static. '; return lead.length >= 150 ? cut(lead, 160) : lead + cut(first, 160 - lead.length); };
function seoFor(title, brand, category, categoryId, productPage) {
  const catPath = CAT_PATH[categoryId];
  const catLabel = ID_LABEL[categoryId] || CAT_LABEL[String(category || '').toLowerCase()] || String(category || 'products').toLowerCase();
  const brandName = String(brand || '').trim();
  const links = [];
  if (catPath) links.push('Browse more <a href="https://static-eg.com/product-category/' + catPath + '/">' + esc(catLabel) + '</a>');
  if (brandName) links.push((links.length ? 'see the full range of ' : 'Browse the full range of ') + '<a href="https://static-eg.com/product-brand/' + slugOf(brandName) + '/">' + esc(brandName) + ' products</a> at Static');
  let p = links.length ? links.join(' or ') + '.' : '';
  if (/^https?:\/\//.test(String(productPage || ''))) p += (p ? ' ' : '') + 'For every detail from the maker, read the <a href="' + esc(productPage) + '" target="_blank" rel="noopener">official ' + esc(brandName || 'product') + ' product page</a>.';
  return { slug: slugOf(title), seoTitle: title + ' - Best Price in Egypt | Static', linksHtml: p ? '<p>' + p + '</p>' : '' };
}

const bd = (safeAll('Brand Data')[0] || {}).json || {};
return $input.all().map((it, i) => {
  const j = it.json;
  const seo = seoFor(j.title, j.brand, j.category, j.categoryId, bd.productPage);
  let description = String(j.description || '');
  if (seo.linksHtml && !description.includes('product-brand/') ) {
    // before the photo that leads the Specifications, or before the heading itself, else at the end
    const specs = description.search(/(<p><a [^>]*><img [^>]*><\/a><\/p>\s*)?<h[1-6][^>]*>\s*Specifications\s*<\/h[1-6]>/i);
    description = specs >= 0 ? description.slice(0, specs) + seo.linksHtml + '\n' + description.slice(specs) : description + '\n' + seo.linksHtml;
  }
  const first = plainFirst(description.replace(/^\s*<h[1-6][^>]*>[\s\S]*?<\/h[1-6]>/i, ''));
  return { json: { ...j, description, slug: seo.slug, seoTitle: seo.seoTitle, metaDescription: metaFor(j.title, first) }, pairedItem: { item: i } };
});
