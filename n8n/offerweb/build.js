// "Build" Code node of "Static OS - Offer to website": the website call for each post this run claimed (a claim
// that failed its precondition, because the post changed meanwhile, is left for the next run).
// The product is made like the Static Friday bundle offers added by hand (product 13040, 2026-11-23): simple product,
// name = the product (a PC build or bundle: setName), Price before crossed out (regular price) and Price after (sale price), in
// stock, reviews off, the categories chosen in the app or its own one (see categoriesOf), the brands of its products, the poster as its one photo,
// description = the name as a centred heading and, for a PC build or bundle, every product on its own line, Rank Math focus keyword = the name, primary category = the first of them.
// A product with a date in the future is held by WordPress as "scheduled" and goes live by itself at that minute.
// Category: a PC build goes in Builds, more than one product in Bundles, one product (or versions of one) in its own
// category. web_category.js (in front of this code) has the table; the accessories all have the category "Acc" on an
// offer, so the price list says which kind it is. A category made in the app is matched by name with the website's.
const BUILDS = 665, BUNDLES = 673;
const rowsOf = n => { try { return $(n).all().map(i => i.json); } catch (e) { return []; } };
const webCats = rowsOf('Read website categories').filter(c => c && c.id && c.name);
const same = s => String(s || '').toLowerCase().replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim();
const accessory = {};
for (const r of rowsOf('Read accessory lists')) {
  const d = r && r.found;
  const items = d && d.fields && d.fields.items && d.fields.items.mapValue && d.fields.items.mapValue.fields || {};
  for (const k of Object.keys(items)) {
    const nm = ((items[k].mapValue || {}).fields || {}).name;
    if (nm && nm.stringValue) accessory[same(nm.stringValue)] = d.name.split('/').pop();
  }
}
// A PC build or bundle has the name typed in the app (post.webName), else the name it was given in the price list, else a
// usual one: "Static PC Build | <CPU> + <motherboard> + <graphics card>" or "Static Bundle | <its main product>" (2026-12-30, from
// the user). Same rule as webSet, buildMain, bundleMain and webNameOf in src/data/logic.ts.
const AUTO_SET_NAME = /^(pc build|bundle)\s*:/i;
const isBuild = p => p.build || (p.items.length === 1 && (/^(pc|pc builds?)$/i.test(p.items[0].category) || /^pc build\s*:/i.test(p.items[0].name)));
const isSet = p => !p.variants && (isBuild(p) || p.items.length > 1 || (p.items.length === 1 && (/bundle/i.test(p.items[0].category) || AUTO_SET_NAME.test(p.items[0].name))));
// The product a bundle is named after: the laptop, else the processor, graphics card, motherboard or monitor, else the first one.
const MAIN_FIRST = ['laptop', 'cpu', 'vga', 'mb', 'monitor'];
const bundleMain = items => {
  // A bundle from the price list is one item, "Bundle: A + B".
  if (items.length === 1) return items[0].name.replace(AUTO_SET_NAME, '').split(' + ')[0].trim();
  const named = items.filter(x => x.name.trim());
  const cat = MAIN_FIRST.find(c => named.some(x => x.category.trim().toLowerCase() === c));
  const main = named.find(x => x.category.trim().toLowerCase() === cat) || named[0];
  return main ? main.name.trim() : '';
};
// The processor, motherboard and graphics card of a PC build, those it has.
const buildMain = p => {
  const find = (slot, cat) => p.parts.find(x => x.slot === slot) || p.items.find(x => x.category.trim().toLowerCase() === cat);
  const main = [find('cpu', 'cpu'), find('mb', 'mb'), find('gpu', 'vga')].map(x => x ? x.name.trim() : '').filter(Boolean);
  if (main.length) return main.join(' + ');
  // A build from the price list without its parts: the products in its name there, "PC build: A + B".
  return p.items.length === 1 && AUTO_SET_NAME.test(p.items[0].name) ? p.items[0].name.replace(AUTO_SET_NAME, '').trim() : '';
};
const setName = p => {
  const one = p.items.length === 1 ? p.items[0] : null;
  const listed = one && (p.parts.length ? !p.parts.some(x => x.name === one.name) : /^(pc|pc builds?)$|bundle/i.test(one.category));
  return p.webName || (listed && one.name && !AUTO_SET_NAME.test(one.name) ? one.name : (isBuild(p) ? ['Static PC Build', buildMain(p)] : ['Static Bundle', bundleMain(p.items)]).filter(Boolean).join(' | '));
};
// Every product of it: all the parts of a PC build (the items hold at most its first 3), else the items.
const linesOf = p => p.parts.length > p.items.length || (p.parts.length && p.items.length === 1)
  ? p.parts.map(x => (x.qty > 1 ? x.qty + 'x ' : '') + x.name)
  : p.items.map(it => [it.name, it.label].filter(Boolean).join(' ')).filter(Boolean);
const categoryOf = p => {
  const one = p.items[0] || {};
  const single = p.variants || p.items.length === 1;
  let id = 0, label = '';
  if (p.build || (single && /^(pc|pc builds?)$/i.test(one.category)) || (single && /^pc build\s*:/i.test(one.name))) { id = BUILDS; label = 'builds'; }
  else if (!single || /bundle/i.test(one.category) || /^bundle\s*:/i.test(one.name)) { id = BUNDLES; label = 'bundles'; }
  else {
    label = same(one.category);
    id = webCategoryOf(/^acc$/i.test(one.category) ? accessory[same(one.name)] || 'acc' : one.category, one.name);
  }
  // A category that was deleted on the website (or one made in the app): the website's category with that name.
  if (id && (!webCats.length || webCats.some(c => c.id === id))) return webCats.find(c => c.id === id) || { id, name: '' };
  return webCats.find(c => same(c.name) === label) || null;
};
// The categories chosen in the app (post.webCats), those the website still has; else the one from categoryOf.
const categoriesOf = p => {
  const chosen = (p.webCats || []).map(id => webCats.find(c => c.id === id) || (webCats.length ? null : { id, name: '' })).filter(Boolean);
  const auto = chosen.length ? null : categoryOf(p);
  return auto ? [auto] : chosen;
};
// The website takes a photo only from a link that ends in .jpg, so the poster is served by this workflow's own
// webhook (it checks that the post is being added right now, and that the file is that post's poster).
const POSTER = 'https://static-server.tail0ea3a8.ts.net/webhook/d4c1dd09-58b2-4dce-8b84-26010d881e3b/offer-poster/';
const API = 'https://static-eg.com/wp-json/wc/v3/products';
const clean = v => (v === undefined || v === null) ? '' : String(v).trim();
const plan = $('Plan').first().json;
const claim = $('Claim posts').first().json || {};
const status = claim.status || [];
const brands = $('Read brands').all().map(i => i.json).filter(b => b && b.id && b.name);
const num = s => Number(clean(s).replace(/[^\d.]/g, '')) || 0;
const words = s => ' ' + clean(s).toLowerCase().replace(/[^a-z0-9]+/g, ' ') + ' ';
const slug = s => clean(s).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 80) || 'offer';
const esc = s => clean(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const out = [];
plan.posts.forEach((p, i) => {
  if (status[i] && status[i].code) return;
  const job = { id: p.id, name: p.name, kind: p.kind, state: p.state || '', note: p.note || '', at: p.at || '', productId: p.productId, posterUrl: p.posterUrl, noComment: p.noComment === true, title: '' };
  const full = p.items.map(it => [it.name, it.label].filter(Boolean).join(' ')).filter(Boolean).join(' + ');
  const set = isSet(p) && !!full;
  const name = (set ? setName(p) : (p.variants && p.title) ? p.title : full).slice(0, 200);
  job.title = name;
  if (p.kind === 'clear') return out.push({ json: Object.assign(job, { call: false }) });
  if (p.kind === 'hide') return out.push({ json: Object.assign(job, { call: true, url: API + '/' + p.productId, body: { status: 'draft' } }) });
  // A finished offer: its page stays public, and nobody can buy it any more. The status is left as it is.
  if (p.kind === 'soldout') return out.push({ json: Object.assign(job, { call: true, url: API + '/' + p.productId, body: { manage_stock: false, stock_status: 'outofstock' } }) });
  if (p.kind === 'publish') return out.push({ json: Object.assign(job, { call: true, url: API + '/' + p.productId, body: { status: 'publish' } }) });
  // upsert
  const before = num(p.priceBefore), after = num(p.priceAfter);
  if (!name || !(before || after)) return out.push({ json: Object.assign(job, { kind: 'clear', state: 'failed', note: !name ? 'The offer has no products.' : 'The offer has no price.', call: false }) });
  const sale = after && before > after;
  // Brands: the companies of its products (from the price list), else any brand name found in the product names.
  const companies = p.company.split('+').map(c => words(c).trim()).filter(Boolean);
  const hay = words([full].concat(p.parts.map(x => x.name)).join(' '));
  const picked = brands.filter(b => companies.includes(words(b.name).trim()) || companies.includes(words(b.slug).trim()) || hay.includes(words(b.name)));
  const categories = categoriesOf(p);
  job.category = categories.map(c => String(c.name).replace(/&amp;/g, '&')).filter(Boolean).join(', ');
  const body = {
    name, type: 'simple', status: 'publish', catalog_visibility: 'visible',
    regular_price: String(sale ? before : (after || before)), sale_price: sale ? String(after) : '',
    description: '<h4 style="text-align: center">' + esc(name) + '</h4>'
      + (set ? '\n<ul>\n' + linesOf(p).map(l => '<li>' + esc(l) + '</li>').join('\n') + '\n</ul>' : ''), short_description: '',
    brands: picked.map(b => ({ id: b.id })),
    stock_status: p.ended ? 'outofstock' : 'instock', manage_stock: false, reviews_allowed: false,
    meta_data: [{ key: 'rank_math_focus_keyword', value: name }, { key: 'rank_math_primary_product_cat', value: categories.length ? String(categories[0].id) : '' }],
  };
  // Not known: the website puts a new product in its Uncategorized, and an old one stays where it is.
  if (categories.length) body.categories = categories.map(c => ({ id: c.id }));
  // A new photo only for a new product or a new poster (each upload adds a file to the website's media library).
  if (!p.productId || p.webPoster !== p.posterUrl) body.images = [{ src: POSTER + p.id + '-' + p.driveId.replace(/[^A-Za-z0-9]/g, '').slice(-8) + '-' + slug(name) + '.jpg', name, alt: name }];
  // Not live yet: it goes live at the post's time (WordPress holds it as scheduled), or now.
  if (!p.live) {
    const when = p.at ? DateTime.fromFormat(p.at, 'yyyy-MM-dd HH:mm', { zone: 'Africa/Cairo' }) : DateTime.now();
    body.date_created_gmt = when.toUTC().toFormat("yyyy-MM-dd'T'HH:mm:ss");
  }
  out.push({ json: Object.assign(job, { call: true, url: p.productId ? API + '/' + p.productId : API, body }) });
});
return out;
