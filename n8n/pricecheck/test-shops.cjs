// Checks the page readers of shops.js on small made-up pages: node n8n/pricecheck/test-shops.cjs
const fs = require('fs');
const assert = require('assert');
const code = fs.readFileSync(__dirname + '/match.js', 'utf8') + '\n' + fs.readFileSync(__dirname + '/shops.js', 'utf8') +
  '\nreturn { moneyOf, siteOf, shopsFrom, pickShops, pageItems, magentoItems, ldItems, cardItems, dataItems, isChallenge, judge, SHOPS: () => SHOPS, key: () => SHOPS_KEY };';
const f = new Function('sd', code).call({ helpers: {} }, {});
const S = 'https://shop.com';

assert.strictEqual(f.moneyOf('EGP 10,849.00'), 10849);
assert.strictEqual(f.moneyOf('10.849,00 ج.م'), 10849);
assert.strictEqual(f.moneyOf('١٠٬٨٤٩ جنيه'), 10849);
assert.strictEqual(f.moneyOf('7600'), 7600);
assert.strictEqual(f.siteOf('https://www.shop.com/en/search?q={q}'), 'https://www.shop.com');
assert.strictEqual(f.siteOf('http://192.168.1.10'), '');
assert.strictEqual(f.siteOf('https://static-server.tail0ea3a8.ts.net/x'), '');
assert.strictEqual(f.siteOf('https://localhost/x'), '');

// No list = the run stops (nothing is saved); a list = only its shops that are on.
assert.throws(() => f.shopsFrom(null), /Run stopped/);
const doc = { fields: { shops: { mapValue: { fields: {
  sigma: { mapValue: { fields: { name: { stringValue: 'Sigma' }, url: { stringValue: 'https://sigma-computer.com' }, builtin: { stringValue: 'sigma' }, on: { booleanValue: true }, n: { integerValue: '0' } } } },
  twob: { mapValue: { fields: { name: { stringValue: '2B' }, url: { stringValue: 'https://2b.com.eg' }, on: { booleanValue: true }, n: { integerValue: '1' } } } },
  off: { mapValue: { fields: { name: { stringValue: 'Off shop' }, url: { stringValue: 'https://off.com' }, on: { booleanValue: false }, n: { integerValue: '2' } } } },
  bad: { mapValue: { fields: { name: { stringValue: 'LAN' }, url: { stringValue: 'http://192.168.1.5' }, n: { integerValue: '3' } } } },
} } } } };
const list = f.shopsFrom(doc);
assert.deepStrictEqual(list.map(s => s.id), ['sigma', 'twob', 'off']);
f.pickShops(list);
assert.deepStrictEqual(f.SHOPS().map(s => s[0]), ['Sigma', '2B']);
assert.strictEqual(f.key(), 'sigma=sigma|twob=https://2b.com.eg');

// Magento cards (2B)
const mag = `<li><div class="product-item-info type3"><a class="product-item-link" href="https://2b.com.eg/en/x.html">ASUS Dual RTX 5060 OC 8GB</a>
<span data-price-amount="31000" data-price-type="oldPrice"></span><span data-price-amount="29499" data-price-type="finalPrice"></span></div></li>`;
assert.deepStrictEqual(f.pageItems(mag, S), [{ title: 'ASUS Dual RTX 5060 OC 8GB', price: 29499, inStock: null, url: 'https://2b.com.eg/en/x.html' }]);

// JSON-LD ItemList
const ld = `<script type="application/ld+json">{"@type":"ItemList","itemListElement":[{"@type":"ListItem","item":{"@type":"Product","name":"WD Blue SN5000 1TB","url":"/p/sn5000","offers":{"@type":"Offer","price":"6500.00","availability":"https://schema.org/InStock"}}}]}</script>`;
assert.deepStrictEqual(f.pageItems(ld, S), [{ title: 'WD Blue SN5000 1TB', price: 6500, inStock: true, url: 'https://shop.com/p/sn5000' }]);

// Next.js data
const nx = `<script id="__NEXT_DATA__" type="application/json">{"props":{"pageProps":{"products":[{"name_en":"AMD Ryzen 5 7600X Tray","final_price":8999,"slug":"ryzen-7600x","in_stock":false}]}}}</script>`;
assert.deepStrictEqual(f.pageItems(nx, S), [{ title: 'AMD Ryzen 5 7600X Tray', price: 8999, inStock: false, url: 'https://shop.com/product/ryzen-7600x' }]);

// Plain cards
const cards = `<div><a href="/product/rtx-5060" title="MSI RTX 5060 Ventus 8G">x</a><span class="p">EGP 27,500</span> In stock</div><div><a href="/about">About us page</a> EGP 5</div>`;
assert.deepStrictEqual(f.pageItems(cards, S), [{ title: 'MSI RTX 5060 Ventus 8G', price: 27500, inStock: true, url: 'https://shop.com/product/rtx-5060' }]);

// Bot checks
assert.ok(f.isChallenge({ status: 403, body: '<title>Just a moment...</title>' }));
assert.ok(!f.isChallenge({ status: 200, body: '<html><script src="/cdn-cgi/challenge-platform/scripts/jsd/main.js"></script> g-recaptcha login</html>' }));

// Motherboards: a word only one of the two names has (ARGB, W, NEO, V2, Wi-Fi) means another board; what a shop adds as a
// description does not. Real shop names from the check of 2026-12-26.
const same = (a, b) => { const j = f.judge(a, b); return !!j.ok && !j.similar; };
for (const [a, b, want] of [
  ['ASUS PRIME B550M-K', 'ASUS PRIME B550M-K', true],
  ['ASUS PRIME B550M-K', 'ASUS PRIME B550M-K AM4 Micro-ATX Motherboard – PCIe 4.0, DDR4 & Dual M.2', true],
  ['ASUS PRIME B550M-K', 'ASUS PRIME B550M-K Motherboard with ARGB headers', true],
  ['ASUS PRIME B550M-K', 'ASUS PRIME B550M-K ARGB Motherboard', false],
  ['ASUS PRIME B550M-K', 'ASUS AMD PRIME B550M-K ARGB Socket AM4 Motherboard', false],
  ['ASUS PRIME B550M-K', 'ASUS PRIME B550M-K Micro-ATX ARGB Motherboard', false],
  ['ASUS PRIME B550M-K ARGB', 'ASUS PRIME B550M-K', false],
  ['ASUS PRIME B550M-K ARGB', 'ASUS Prime B550M-K ARGB AMD AM4 Ryzen 5000 & 3rd Gen Ryzen Micro-ATX Motherboard (PCIe 4.0)', true],
  ['ASUS B850 MAX GAMING WIFI', 'ASUS B850 MAX GAMING WIFI W', false],
  ['ASUS B850 MAX GAMING WIFI', 'ASUS B850 MAX GAMING WIFI AM5 AMD DDR5 Gaming Motherboard', true],
  ['ASUS ROG STRIX B850-A GAMING WIFI7 NEO', 'ASUS ROG STRIX B850-A GAMING WIFI Socket AM5 LGA 1718 Motherboard', false],
  ['ASUS PRIME B550M-A', 'ASUS PRIME B550M-A (WI-FI)', false],
  ['GIGABYTE B550M DS3H AC R2', 'GIGABYTE B550M DS3H R2 - Ultra Durable AMD Ryzen Motherboard with PCIe 4.0', false],
  ['GIGABYTE B550 GAMING X', 'GIGABYTE B550 GAMING X V2', false],
  ['GIGABYTE X870E AORUS ELITE X3D', 'GIGABYTE X870E AORUS ELITE X3D DDR5 AM5 ATX WiFi 7 Motherboard', true],
  ['GIGABYTE Z790 EAGLE AX', 'Gigabyte Z790 EAGLE AX: premium overclocking motherboard with PCIe 5.0 and WiFi 6E', true],
  ['Gigabyte H610M K DDR4', 'Gigabyte H610M-K DDR4 Socket LGA 1700 Motherboard', true],
]) assert.strictEqual(same(a, b), want, a + ' / ' + b);

console.log('shops.js readers: all checks passed');
