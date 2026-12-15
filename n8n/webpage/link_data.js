// "Link Data" Code node of "Static OS - Make product pages": the product page a person pasted in Static OS (perm
// 'prices.webpage.link', used when the official specs were not found) read by "Link Page" (Serper's page reader).
// Gives the same fields as a brand workflow: the page text as the specs, its product photos as the official photos.
const row = $('Detect Brand').first().json;
const link = String(row.Link || '').trim();
const r = $input.first().json || {};
const text = String(r.text || '').replace(/[ \t]+/g, ' ').replace(/\n\s*\n+/g, '\n').trim();
const md = String(r.markdown || '');
const host = (u) => ((String(u).match(/^https?:\/\/([^\/?#]+)/i) || [])[1] || '').toLowerCase();
const site = host(link).split('.').slice(-2).join('.');
const NOT_PHOTO = /(logo|icon|sprite|avatar|flag|badge|award|favicon|payment|visa|mastercard|banner|placeholder|loading|spinner|\.svg|\.gif|facebook|twitter|youtube|instagram|whatsapp|tiktok)/i;
const photos = [...new Set([...md.matchAll(/!\[[^\]]*\]\((https?:[^)\s]+)\)/g)].map((m) => m[1]))]
  .filter((u) => !NOT_PHOTO.test(u) && (/\.(jpe?g|png|webp|avif)(\?|$)/i.test(u) || /(img|image|cdn|media|gain|upload|product)/i.test(u)))
  // the shop's own photos (its domain or its CDN), not photos of other products from ads or other sites
  .filter((u) => host(u).endsWith(site) || /cdn|shopify|cloudfront|akamai|imgix|wp-content/i.test(host(u)));
return [{ json: {
  brandWorkflow: 'Link',
  name: row['Name Product'] || '',
  brand: row.brandName || '',
  specs: text.slice(0, 15000),
  specsSource: 'product page link given in Static OS',
  specsPage: link,
  productPage: link,
  officialPhotos: photos.slice(0, 18),
  otherPhotos: [],
  photoSource: 'product page link (' + photos.length + ' photos)',
} }];
