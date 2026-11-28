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

// No list yet = the 8 first shops; a list = only its shops that are on.
assert.strictEqual(f.shopsFrom(null).length, 8);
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

console.log('shops.js readers: all checks passed');
