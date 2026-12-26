// ---------- the competitor shop list ----------
// The list is kept in the app (Prices > Competitor shops) in catalog/shops:
//   { shops: { [id]: { name, url, on, n, builtin?, testAsk?, test? } }, at, byName }
// The 8 first shops keep their own readers (`builtin`). A shop added in the app is read by `auto`, which finds out once
// how the shop's website can be read and remembers it (static data `kinds`, 3 days):
//   shopify   Shopify's public product search (/search/suggest.json), like the shop's own search box
//   wooapi    WooCommerce's public Store API (/wp-json/wc/store/v1/products?search=)
//   opencart  OpenCart's search page (index.php?route=product/search)
//   woo       a WooCommerce search page (/?s=...&post_type=product)
//   html      the shop's own search page (common addresses, or a link with {q} typed in the app), read from the
//             page's product data (JSON-LD, Next.js/Nuxt data, product cards with a price)
//   sitemap   for a shop whose search is built by JavaScript or sits behind a bot check: the product list in its
//             public sitemap (the one made for Google), then each product page's own price data. This is how Sigma is read.
// Bot checks (Cloudflare challenge, captcha) are never solved or got around. A shop that shows one everywhere is
// marked blocked in the app.
// Needs from match.js: get, isChallenge, sleep, num, dec, judge, keyTokens, hasTok, shopify, opencart, woo, puzzle, sigma.

const DEFAULT_SHOPS = [
  { id: 'compumarts', name: 'Compumarts', url: 'https://www.compumarts.com', builtin: 'compumarts' },
  { id: 'elnekhely', name: 'Elnekhely', url: 'https://www.elnekhelytechnology.com', builtin: 'elnekhely' },
  { id: 'elbadr', name: 'Elbadr', url: 'https://elbadrgroupeg.store', builtin: 'elbadr' },
  { id: 'sigma', name: 'Sigma', url: 'https://sigma-computer.com', builtin: 'sigma' },
  { id: 'quantum', name: 'Quantum', url: 'https://quantumtechnologyeg.com', builtin: 'quantum' },
  { id: 'recovery', name: 'Recovery', url: 'https://recoverytrading.org', builtin: 'recovery' },
  { id: 'puzzle', name: 'Puzzle', url: 'https://www.puzzle-technology.com', builtin: 'puzzle' },
  { id: 'elyamama', name: 'Elyamama', url: 'https://elyamamastore.com', builtin: 'elyamama' },
];
const BUILTIN = {
  compumarts: (q, ours) => shopify('https://www.compumarts.com', q, ours),
  elnekhely: q => opencart('https://www.elnekhelytechnology.com', q),
  elbadr: q => opencart('https://elbadrgroupeg.store', q),
  sigma: (q, ours) => sigma(q, ours),
  quantum: (q, ours) => shopify('https://quantumtechnologyeg.com', q, ours),
  recovery: q => woo('https://recoverytrading.org', q),
  puzzle: q => puzzle(q),
  elyamama: (q, ours) => shopify('https://elyamamastore.com', q, ours),
};
const KIND_TTL = 3 * 24 * 3600 * 1000;
const MAP_TTL = 12 * 3600 * 1000;

// https://shop.com/anything -> https://shop.com. Only public web addresses: never this computer or the local network.
function siteOf(url) {
  const m = String(url || '').trim().match(/^(https?):\/\/([^/?#\s]+)/i);
  if (!m) return '';
  const host = m[2].toLowerCase().replace(/:\d+$/, '').replace(/^.*@/, '');
  if (!/^[a-z0-9.-]+\.[a-z]{2,}$/.test(host) || /(^|\.)(localhost|local|internal|lan|home|ts\.net)$/.test(host)) return '';
  return m[1].toLowerCase() + '://' + host;
}

// The shops to ask, from the catalog/shops document (read by the node before this one).
function shopsFrom(doc) {
  const f = doc && doc.fields && doc.fields.shops && doc.fields.shops.mapValue && doc.fields.shops.mapValue.fields;
  // Shop list not readable: stop this run (the error workflow alerts) instead of using the 8 first shops.
  if (!f) throw new Error('Read shop list failed or catalog/shops has no shops. Run stopped; nothing saved.');
  const val = v => !v ? undefined : 'stringValue' in v ? v.stringValue : 'booleanValue' in v ? v.booleanValue : 'integerValue' in v ? Number(v.integerValue) : 'doubleValue' in v ? Number(v.doubleValue) : undefined;
  return Object.entries(f).map(([id, v]) => {
    const g = (v.mapValue && v.mapValue.fields) || {};
    return { id, name: String(val(g.name) || id).slice(0, 40), url: String(val(g.url) || ''), builtin: val(g.builtin) || '', on: val(g.on) !== false, n: Number(val(g.n)) || 0, testAsk: Number(val(g.testAsk)) || 0, testAt: Number(val(g.test && g.test.mapValue && g.test.mapValue.fields && g.test.mapValue.fields.at)) || 0 };
  }).filter(s => s.name && (BUILTIN[s.builtin] || siteOf(s.url))).sort((a, b) => a.n - b.n || a.name.localeCompare(b.name));
}
const readerOf = s => (BUILTIN[s.builtin] ? BUILTIN[s.builtin] : (q, ours) => auto(s, q, ours));

// [name, reader, id] for every shop that is switched on. checkItem (match.js) asks all of them.
let SHOPS = [];
// Shops read from a sitemap: a search with the brand in front adds nothing there.
const NO_BRAND_RETRY = new Set();
// A short key of the shops in use, so saved results from another shop list are not reused.
let SHOPS_KEY = '';
function pickShops(list) {
  const on = list.filter(s => s.on !== false);
  SHOPS = on.map(s => [s.name, readerOf(s), s.id]);
  NO_BRAND_RETRY.clear();
  for (const s of on) if (s.builtin === 'sigma') NO_BRAND_RETRY.add(s.name);
  SHOPS_KEY = on.map(s => s.id + '=' + (s.builtin || s.url)).join('|');
  return on;
}

// ---------- reading a shop added in the app ----------
const kinds = () => (sd.kinds = sd.kinds || {});
async function auto(s, q, ours) {
  const site = siteOf(s.url);
  if (!site) return { err: 'not a public web address' };
  // A search link typed in the app, with {q} where the words go.
  if (/\{q\}/i.test(s.url)) return htmlSearch(s.url.replace(/\{q\}/i, encodeURIComponent(q)), site, ours);
  let k = kinds()[site];
  if (!k || Date.now() - k.at > KIND_TTL || (k.fails || 0) >= 3 || k.kind === 'none' || k.kind === 'blocked') k = await detect(site);
  if (k.kind === 'none' || k.kind === 'blocked') return { err: k.note || k.kind };
  let r = await readAs(k, site, q, ours);
  // A search page that answers with a bot check is read from the sitemap instead, as long as that is open.
  if (r.err && r.blocked && k.kind !== 'sitemap') r = await sitemapRead(site, q, ours);
  k.fails = r.err ? (k.fails || 0) + 1 : 0;
  return r;
}
function readAs(k, site, q, ours) {
  if (k.kind === 'shopify') return shopify(site, q, ours);
  if (k.kind === 'wooapi') return wooApi(site, q);
  if (k.kind === 'opencart') return opencart(site, q);
  if (k.kind === 'woo') return woo(site, q);
  if (k.kind === 'html') return htmlSearch(k.search.replace('{q}', encodeURIComponent(q)), site, ours);
  if (k.kind === 'sitemap') return sitemapRead(site, q, ours);
  return Promise.resolve({ err: k.kind });
}

const KIND_NAMES = { shopify: 'Shopify search', wooapi: 'WooCommerce Store API', opencart: 'OpenCart search', woo: 'WooCommerce search page', html: 'search page', sitemap: 'sitemap and product pages', blocked: 'blocked by a bot check', none: 'could not read' };
// Finds out once how a shop can be read: the platforms' public search first, then its search page, then its sitemap.
// Tried with a word every computer shop sells (ssd), so an empty answer means "this way does not work".
async function detect(site) {
  const probe = 'ssd';
  let challenged = 0;
  const seen = r => { if (isChallenge(r)) challenged++; return r; };
  const done = (kind, extra) => (kinds()[site] = { kind, at: Date.now(), fails: 0, note: KIND_NAMES[kind], ...(extra || {}) });
  const sh = seen(await get(site + '/search/suggest.json?resources[type]=product&resources[limit]=10&resources[options][unavailable_products]=show&q=' + probe));
  try { if (sh.status === 200 && JSON.parse(sh.body).resources) return done('shopify'); } catch (e) {}
  await sleep(500);
  const wa = seen(await get(site + '/wp-json/wc/store/v1/products?per_page=5&search=' + probe));
  try { const a = JSON.parse(wa.body); if (wa.status === 200 && Array.isArray(a) && a.length && a[0].prices) return done('wooapi'); } catch (e) {}
  await sleep(500);
  const oc = seen(await get(site + '/index.php?route=product/search&search=' + probe));
  if (oc.status === 200 && /product-layout|product-thumb/.test(oc.body) && (await opencart(site, probe)).items?.length) return done('opencart');
  await sleep(500);
  const wp = seen(await get(site + '/?s=' + probe + '&post_type=product'));
  if (wp.status === 200 && /woocommerce-loop-product__title/.test(wp.body)) return done('woo');
  // The shop's own search page, at the usual addresses.
  // A page counts only when what it shows is about the word searched for (some pages show the same products for any search).
  for (const path of ['/search?q={q}', '/en/search?q={q}', '/search?query={q}', '/en/catalogsearch/result/?q={q}', '/catalogsearch/result/?q={q}', '/search/{q}', '/products?search={q}', '/shop?search={q}', '/?s={q}']) {
    await sleep(500);
    const url = site + path;
    const r = seen(await get(url.replace('{q}', probe)));
    if (r.status !== 200 || isChallenge(r)) continue;
    const items = pageItems(r.body, site);
    if (items.filter(x => /\bssd\b|nvme|m\.2/i.test(x.title)).length >= 2) return done('html', { search: url });
  }
  await sleep(500);
  const list = await sitemapLoad(site, true);
  if (list.length >= 20) return done('sitemap');
  return challenged >= 3 ? done('blocked') : done('none');
}

// WooCommerce Store API: the same public product data the shop's own pages use. Prices come in the smallest unit.
async function wooApi(site, q) {
  const r = await get(site + '/wp-json/wc/store/v1/products?per_page=20&search=' + encodeURIComponent(q));
  if (r.status !== 200) return { err: 'HTTP ' + r.status, blocked: isChallenge(r) };
  let a; try { a = JSON.parse(r.body); } catch (e) { return { err: 'bad answer' }; }
  if (!Array.isArray(a)) return { err: 'bad answer' };
  return { items: a.map(p => {
    const pr = p.prices || {}, unit = Math.pow(10, Number(pr.currency_minor_unit) || 0);
    const price = Number(pr.sale_price || pr.price) / unit;
    return { title: dec(p.name), price: price ? Math.round(price) : null, inStock: typeof p.is_in_stock === 'boolean' ? p.is_in_stock : null, url: p.permalink || site };
  }).filter(x => x.price) };
}

// A price written any way shops write it: 10,849.00 / 10.849,00 / EGP 10849 / ١٠٬٨٤٩ ج.م
function moneyOf(s) {
  let t = String(s == null ? '' : s).replace(/[٠-٩]/g, d => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d))).replace(/[٬،]/g, ',').replace(/٫/g, '.');
  const m = t.match(/\d[\d.,\s]*\d|\d/);
  if (!m) return null;
  t = m[0].replace(/\s/g, '');
  if (/^\d{1,3}(\.\d{3})+(,\d{1,2})?$/.test(t)) t = t.replace(/\./g, '').replace(',', '.');
  else if (/^\d+,\d{1,2}$/.test(t)) t = t.replace(',', '.');
  else t = t.replace(/,/g, '');
  const n = Math.round(Number(t));
  return n > 0 ? n : null;
}
const stockOf = v => {
  if (typeof v === 'boolean') return v;
  const t = String(v == null ? '' : v).toLowerCase();
  if (/outofstock|out of stock|sold ?out|unavailable|غير متوفر|نفذ|نفدت/.test(t)) return false;
  if (/instock|in stock|available|متوفر|limitedavailability|onlineonly/.test(t)) return true;
  return null;
};
const absUrl = (u, site) => !u ? site : /^https?:\/\//i.test(u) ? u : u.startsWith('//') ? 'https:' + u : site + (u.startsWith('/') ? '' : '/') + u;

// Products in JSON-LD (schema.org Product, also inside an ItemList or @graph), as search engines read them.
function ldItems(body, site) {
  const out = [];
  const add = (p, url) => {
    if (!p || typeof p !== 'object') return;
    const types = [].concat(p['@type'] || []);
    if (types.includes('ItemList') || p.itemListElement) { for (const e of [].concat(p.itemListElement || [])) add(e.item || e, e.url); return; }
    if (!types.includes('Product') && !types.includes('ProductGroup')) return;
    const offers = [].concat(p.offers || []).flatMap(o => o && o.offers ? [].concat(o.offers) : [o]).filter(Boolean);
    const o = offers.find(x => x.price || x.lowPrice) || offers[0] || {};
    const price = moneyOf(o.price || o.lowPrice || (o.priceSpecification && [].concat(o.priceSpecification)[0].price));
    if (p.name && price) out.push({ title: dec(p.name), price, inStock: stockOf(o.availability), url: absUrl(p.url || url || o.url, site) });
  };
  for (const m of String(body).matchAll(/<script[^>]+application\/ld\+json[^>]*>([\s\S]*?)<\/script>/g)) {
    try { const g = JSON.parse(m[1].trim()); for (const x of [].concat(g['@graph'] || g)) add(x); } catch (e) {}
  }
  return out;
}
// Shops built with Next.js, Nuxt and similar send the products as data inside the page. Any object with a name and a
// price is taken (name, title or name_en; price, final_price, sale_price, special_price...).
function dataItems(body, site) {
  const out = [];
  const blobs = [];
  for (const m of String(body).matchAll(/<script[^>]*(?:id="__NEXT_DATA__"|type="application\/json")[^>]*>([\s\S]*?)<\/script>/g)) blobs.push(m[1]);
  for (const m of String(body).matchAll(/window\.__(?:NUXT|INITIAL_STATE|PRELOADED_STATE|APOLLO_STATE)__\s*=\s*(\{[\s\S]*?\});?\s*<\/script>/g)) blobs.push(m[1]);
  const pick = (o, keys) => { for (const k of keys) if (o[k] !== undefined && o[k] !== null && o[k] !== '') return o[k]; };
  const walk = (o, depth) => {
    if (!o || typeof o !== 'object' || depth > 14 || out.length > 80) return;
    if (Array.isArray(o)) { for (const x of o) walk(x, depth + 1); return; }
    const name = pick(o, ['name_en', 'nameEn', 'title_en', 'name', 'title', 'product_name']);
    let pr = pick(o, ['final_price', 'finalPrice', 'special_price', 'specialPrice', 'sale_price', 'salePrice', 'discounted_price', 'price_after_discount', 'price']);
    if (pr && typeof pr === 'object') pr = pick(pr, ['amount', 'value', 'final', 'price']);
    const price = typeof pr === 'number' ? Math.round(pr) : moneyOf(pr);
    if (typeof name === 'string' && name.length > 5 && price && price > 50) {
      const slug = pick(o, ['url', 'permalink', 'link', 'href', 'slug', 'handle', 'url_key']);
      const url = typeof slug === 'string' ? (/^(https?:)?\/\//.test(slug) || slug.startsWith('/') ? absUrl(slug, site) : site + '/product/' + slug) : site;
      const st = pick(o, ['in_stock', 'inStock', 'is_in_stock', 'available', 'availability', 'stock_status', 'stockStatus']);
      const qty = pick(o, ['quantity', 'qty', 'stock']);
      out.push({ title: dec(name), price, inStock: st !== undefined ? stockOf(st) : typeof qty === 'number' ? qty > 0 : null, url });
      return;
    }
    for (const k of Object.keys(o)) walk(o[k], depth + 1);
  };
  for (const b of blobs) { try { walk(JSON.parse(b), 0); } catch (e) {} }
  return out;
}
// Plain product cards: a link to a product page with a price close after it.
function cardItems(body, site) {
  const out = [];
  const html = String(body).replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/g, ' ');
  const PRICE = /(?:EGP|LE|L\.E\.?|ج\.?\s?م\.?|جنيه)\s*([\d٠-٩][\d٠-٩.,٬،\s]*)|([\d٠-٩][\d٠-٩.,٬،]*)\s*(?:EGP|LE\b|L\.E|ج\.?\s?م|جنيه)/i;
  const parts = html.split(/<a\s/i).slice(1);
  const seen = new Set();
  parts.forEach((p, i) => {
    const href = (p.match(/href="([^"#]+)"/) || [])[1] || '';
    if (!/\/(product|products|item|items|p|shop)\/|[?&](product_id|id)=|\.html$/i.test(href)) return;
    const url = absUrl(dec(href), site);
    if (seen.has(url)) return;
    const title = dec((p.match(/title="([^"]{6,200})"/) || [])[1] || (p.match(/^[^>]*>([\s\S]*?)<\/a>/) || [])[1] || '').replace(/\s+/g, ' ').trim();
    if (title.length < 6 || !/[a-z]/i.test(title)) return;
    const after = dec((p.slice(p.indexOf('</a>') + 4) + ' ' + (parts[i + 1] || '')).slice(0, 1600).replace(/<[^>]+>/g, ' '));
    const pm = after.match(PRICE);
    if (!pm) return;
    seen.add(url);
    out.push({ title, price: moneyOf(pm[1] || pm[2]), inStock: stockOf(after.slice(0, 400)), url });
  });
  return out.filter(x => x.price);
}
// Magento shops (2B and others): product cards with the price in data-price-amount.
function magentoItems(body, site) {
  return String(body).split(/class="[^"]*\bproduct-item-info\b/).slice(1).map(c => {
    const nm = c.match(/class="[^"]*product-item-link[^"]*"[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/) || c.match(/href="([^"]+)"[^>]*class="[^"]*product-item-link[^"]*"[^>]*>([\s\S]*?)<\/a>/);
    const pr = c.match(/data-price-type="finalPrice"[^>]*data-price-amount="([\d.]+)"/) || c.match(/data-price-amount="([\d.]+)"[^>]*data-price-type="finalPrice"/) || c.match(/data-price-amount="([\d.]+)"/);
    if (!nm || !pr) return null;
    const oos = /stock unavailable|out of stock|غير متوفر|نفذ/i.test(c.slice(0, 4000));
    return { title: dec(nm[2]).replace(/\s+/g, ' '), price: Math.round(Number(pr[1])), inStock: oos ? false : null, url: absUrl(nm[1], site) };
  }).filter(Boolean);
}
function pageItems(body, site) {
  let list = [...ldItems(body, site), ...dataItems(body, site)];
  if (!list.length) list = magentoItems(body, site);
  const items = list.length ? list : cardItems(body, site);
  const seen = new Set();
  return items.filter(x => { const k = x.title.toLowerCase() + '|' + x.price; if (seen.has(k)) return false; seen.add(k); return true; }).slice(0, 60);
}
async function htmlSearch(url, site, ours) {
  if (!siteOf(url)) return { err: 'not a public web address' };
  const r = await get(url);
  if (isChallenge(r)) return { err: 'blocked by a bot check', blocked: true };
  if (r.status !== 200) return { err: 'HTTP ' + r.status };
  return { items: pageItems(r.body, site) };
}

// ---------- the sitemap way (shops whose search cannot be read) ----------
// The sitemap is the list of pages a shop gives to Google; robots.txt says where it is. Product addresses carry the
// product's name (…/product/msi-rtx-5060-ventus-8g), so the right pages can be picked without searching.
async function sitemapLoad(site, quick) {
  sd.maps = sd.maps || {};
  const c = sd.maps[site];
  if (c && Date.now() - c.at < MAP_TTL && c.list.length) return c.list;
  const locs = body => [...String(body).matchAll(/<loc>\s*(?:<!\[CDATA\[)?([^<\]\s]+)/g)].map(m => dec(m[1]));
  let maps = [];
  const rb = await get(site + '/robots.txt');
  if (rb.status === 200) maps = [...rb.body.matchAll(/^\s*sitemap:\s*(\S+)/gim)].map(m => m[1]);
  if (!maps.length) maps = [site + '/sitemap.xml', site + '/sitemap_index.xml', site + '/product-sitemap.xml'];
  const list = [], seen = new Set(), PROD = /product|item|prod|catalog/i;
  const queue = maps.slice(0, 4);
  let opened = 0;
  while (queue.length && opened < (quick ? 6 : 14) && list.length < 8000) {
    const u = queue.shift();
    if (!siteOf(u)) continue;
    const r = await get(u); opened++; await sleep(400);
    if (r.status !== 200) continue;
    const ls = locs(r.body);
    if (/<sitemapindex/i.test(r.body)) {
      // Product sitemaps first (product-sitemap.xml, sitemap_products_1.xml, item/sitemap.xml...).
      const kids = ls.filter(x => PROD.test(x)); queue.push(...(kids.length ? kids : ls.slice(0, 3)));
      continue;
    }
    for (const url of ls) {
      if (seen.has(url) || !siteOf(url)) continue;
      const slug = safeDecode((url.match(/[?&]id=([^&]+)/) || [])[1] || url.replace(/[?#].*$/, '').replace(/\/$/, '').split('/').pop() || '').replace(/\.html?$/, '').replace(/-[a-z0-9]{12}$/, '').replace(/[-_+]+/g, ' ');
      if (slug.length < 5 || !/\d/.test(slug)) continue;
      seen.add(url); list.push([url, slug]);
    }
  }
  if (list.length) sd.maps[site] = { at: Date.now(), list };
  return list;
}
const safeDecode = s => { try { return decodeURIComponent(s); } catch (e) { return s; } };
// One product page: its JSON-LD, or the price tags made for link previews and search engines.
async function productPage(url) {
  const p = await get(url);
  if (p.status !== 200 || isChallenge(p)) return null;
  const site = siteOf(url);
  const ld = ldItems(p.body, site)[0];
  if (ld) return { ...ld, url };
  const meta = k => dec((p.body.match(new RegExp('<meta[^>]+(?:property|name|itemprop)="' + k + '"[^>]+content="([^"]+)"', 'i')) || p.body.match(new RegExp('<meta[^>]+content="([^"]+)"[^>]+(?:property|name|itemprop)="' + k + '"', 'i')) || [])[1] || '');
  const price = moneyOf(meta('product:price:amount') || meta('og:price:amount') || meta('price') || (p.body.match(/itemprop="price"[^>]*content="([^"]+)"/) || [])[1]);
  const title = meta('og:title') || dec((p.body.match(/<h1[^>]*>([\s\S]*?)<\/h1>/) || [])[1] || '');
  if (!price || !title) return null;
  return { title, price, inStock: stockOf(meta('product:availability') || meta('og:availability') || (p.body.match(/itemprop="availability"[^>]*(?:content|href)="([^"]+)"/) || [])[1]), url };
}
async function sitemapRead(site, q, ours) {
  const list = await sitemapLoad(site);
  if (!list.length) return { err: 'product list not readable' };
  // Pages whose address has our model code; the ones that already match by name are opened first. At most 3 pages.
  const cands = list.map(([url, slug]) => ({ url, slug, j: judge(ours, slug) })).filter(x => x.j.ok || x.j.capOnly || keyTokens(ours).every(k => hasTok(x.slug, k, ours)))
    .sort((a, b) => (b.j.ok && !b.j.similar) - (a.j.ok && !a.j.similar) || a.slug.length - b.slug.length).slice(0, 3);
  const items = [];
  for (const c of cands) { const it = await productPage(c.url); await sleep(700); if (it) items.push(it); }
  return { items };
}

// ---------- testing a shop (the Test button in the app) ----------
// Finds out again how the shop is read, then looks a few of our products up there. Saved in catalog/shops.<id>.test.
async function testShop(s, samples) {
  const site = siteOf(s.url);
  const test = { at: Date.now(), ok: false, kind: s.builtin ? 'builtin' : '', found: 0, tried: 0, note: '', hits: [] };
  if (!BUILTIN[s.builtin]) {
    if (!site) { test.note = 'This is not a public web address.'; return test; }
    if (/\{q\}/i.test(s.url)) test.kind = 'html';
    else { delete kinds()[site]; if (sd.maps) delete sd.maps[site]; const k = await detect(site); test.kind = k.kind; }
    if (test.kind === 'blocked') { test.note = 'The website shows a bot check (captcha) to every visitor that is not a person, so its prices cannot be read.'; return test; }
    if (test.kind === 'none') { test.note = 'No product search, product data or sitemap could be read on this website. Try a search link with {q}.'; return test; }
  }
  const fn = readerOf(s);
  let answered = 0;
  for (const name of samples.slice(0, 3)) {
    test.tried++;
    const r = await checkShop(s.name, fn, name, query(name), richQuery(name)).catch(() => null);
    if (r) answered++;
    if (r && r.hit) { test.found++; test.hits.push({ name, price: r.hit.price, url: r.hit.url, title: r.hit.title }); }
  }
  test.ok = answered > 0;
  test.note = !answered ? 'The website did not answer the searches.' : test.found ? '' : 'The website answers, but none of the test products were found there. It may not sell them.';
  return test;
}
