// "Link Photos" Code node of "Static OS - Website page edit" (action linkread): the photos on a page a person pasted in
// the Fix website page box, to pick which ones to add. Same photo finder as link_data.js (the maker's gallery, WooCommerce
// and zoom galleries, schema.org Product photos, og:image; every big <img> when there is no gallery), without the page text.
const link = String($('Check request').first().json.link || '');
// the page HTML: plain GET ("Link HTML"), or when the site blocks that (Cloudflare 520/403), a real browser ("Link Render")
const g = $('Link HTML').first().json || {};
const b = $input.first().json || {};
const html = typeof g.data === 'string' && g.data.length > 2000 ? g.data : String(typeof b.result === 'string' ? b.result : '');
const host = (u) => ((String(u).match(/^https?:\/\/([^\/?#]+)/i) || [])[1] || '').toLowerCase();
const site = host(link).split('.').slice(-2).join('.');
const NOT_PHOTO = /(logo|icon|sprite|avatar|flag|badge|award|favicon|payment|visa|mastercard|banner|placeholder|loading|spinner|\.svg|\.gif|facebook|twitter|youtube|instagram|whatsapp|tiktok|where_to_buy|wheretobuy|retailer|promo)/i;
const unesc = (s) => String(s).replace(/&amp;/g, '&').replace(/&#0?38;/g, '&').replace(/\\\//g, '/').trim();
const abs = (u) => {
  u = unesc(u);
  if (!u || /^data:/i.test(u)) return '';
  if (u.startsWith('//')) return 'https:' + u;
  if (u.startsWith('/')) { const m = link.match(/^https?:\/\/[^\/?#]+/i); return m ? m[0] + u : ''; }
  return /^https?:/i.test(u) ? u : '';
};
// WordPress resized copies (photo-300x300.jpg) -> the full size photo
const full = (u) => u.replace(/-\d{2,4}x\d{2,4}(\.(jpe?g|png|webp|avif))(\?|$)/i, '$1$3');
const bigOf = (srcset) => { let best = '', w = 0; for (const part of String(srcset).split(',')) { const [u, d] = part.trim().split(/\s+/); const n = parseInt(d, 10) || 1; if (u && n >= w) { w = n; best = u; } } return best; };
const okPhoto = (u) => u && !NOT_PHOTO.test(u) && (/\.(jpe?g|png|webp|avif)(\?|$)/i.test(u) || /(img|image|cdn|media|gain|upload|product)/i.test(u))
  // the shop's own photos (its domain or its CDN), not photos of other products from ads or other sites
  // or the maker's own asset host (xpg.com keeps its photos on assets.adata.com)
  && (host(u).endsWith(site) || /cdn|shopify|cloudfront|akamai|imgix|wp-content|assets?\.|static\.|images?\.|img\.|media\.|storage\./i.test(host(u)));
const attr = (tag, name) => { const m = tag.match(new RegExp('\\s' + name + '\\s*=\\s*("([^"]*)"|\'([^\']*)\')', 'i')); return m ? (m[2] != null ? m[2] : m[3]) : ''; };

// 1) the product gallery itself (WooCommerce and common zoom galleries): only these when found
let gallery = [];
for (const m of html.matchAll(/<(?:div|a|img|figure|li)\b[^>]*(?:data-large_image|data-zoom-image|data-zoom|data-full|data-src-large|data-image-large)\s*=[^>]*>/gi)) {
  const t = m[0];
  gallery.push(attr(t, 'data-large_image') || attr(t, 'data-zoom-image') || attr(t, 'data-zoom') || attr(t, 'data-full') || attr(t, 'data-src-large') || attr(t, 'data-image-large'));
}
for (const m of html.matchAll(/<div[^>]*class="[^"]*(?:woocommerce-product-gallery__image|product-gallery|product__media)[^"]*"[^>]*>\s*<a[^>]*href="([^"]+)"/gi)) gallery.push(m[1]);
// Enfold/avia galleries (e.g. arktekco.com): gallery tiles carry data-avia-tooltip
for (const m of html.matchAll(/<img\b[^>]*data-avia-tooltip[^>]*>/gi)) gallery.push(attr(m[0], 'src'));
// schema.org Product photos (<script type="application/ld+json">), e.g. gskill.com lists the product's own photos there as
// relative links (/_upload/images/...) and has no other gallery markup in the HTML
const ldBlocks = [];
for (const m of html.matchAll(/<script[^>]*application\/ld\+json[^>]*>([\s\S]*?)<\/script>/gi)) { try { ldBlocks.push(JSON.parse(m[1].trim())); } catch (e) {} }
const ldPhotos = [];
const ldImg = (v) => { if (!v) return; if (typeof v === 'string') ldPhotos.push(v); else if (Array.isArray(v)) v.forEach(ldImg); else if (typeof v === 'object') ldImg(v.url || v.contentUrl); };
const walk = (o, depth) => {
  if (!o || typeof o !== 'object' || depth > 6) return;
  if (Array.isArray(o)) { o.forEach((x) => walk(x, depth + 1)); return; }
  if (/Product/i.test(String([].concat(o['@type'] || []).join(' ')))) ldImg(o.image);
  // an ItemList holds OTHER products (asus.com lists related boards and graphics cards there), not this one's photos
  for (const k of Object.keys(o)) if (k !== 'image' && k !== 'itemListElement' && o[k] && typeof o[k] === 'object') walk(o[k], depth + 1);
};
ldBlocks.forEach((b) => walk(b, 0));
gallery.push(...ldPhotos);
gallery = gallery.map(abs).map(full).filter(okPhoto);

// 2) the page's main photo (og:image, schema.org image)
const lead = [];
for (const m of html.matchAll(/<meta[^>]*property="og:image(?::secure_url)?"[^>]*>/gi)) lead.push(attr(m[0], 'content'));

// 3) every other photo on the page (markdown + <img>), used when there is no real gallery (fewer than 3 photos: a
// schema.org Product often names only one hero photo, e.g. xpg.com)
const rest = [];
if (gallery.length < 3) {
  for (const m of html.matchAll(/<img\b[^>]*>/gi)) {
    const t = m[0];
    // other products' cards (related / recently viewed) and tiny thumbnails are not this product's photos
    if (/size-(shop_catalog|thumbnail|woocommerce_thumbnail)|attachment-(shop_catalog|thumbnail|woocommerce_thumbnail)/i.test(t)) continue;
    const wd = parseInt(attr(t, 'width'), 10);
    if (wd && wd < 200) continue;
    rest.push(bigOf(attr(t, 'data-srcset') || attr(t, 'srcset')) || attr(t, 'data-src') || attr(t, 'data-lazy-src') || attr(t, 'src'));
  }
}
// the maker's main product picture at the top of the page, often the board with its box (asus.com: kvSummary
// "OPProductMainImage", a gain photo with a size like /w692 that is dropped for the full photo); it goes first so it can be
// the main photo
const hero = [];
for (const m of html.matchAll(/class="[^"]*ProductMainImage[^"]*"[\s\S]{0,800}?(?:srcset|src)="([^" ]+)/gi)) hero.push(m[1].replace(/(\/gain\/[0-9a-f-]{36})\/[^"]*$/i, '$1/'));
const pick = gallery.length >= 3 ? [...hero, ...lead, ...gallery] : [...hero, ...lead, ...gallery, ...rest];
const photos = [...new Set(pick.map(abs).map(full).filter(okPhoto))];
return [{ json: { link, found: photos.slice(0, 30), gallery: gallery.length > 0, read: html.length > 0 } }];
