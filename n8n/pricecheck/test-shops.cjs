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
  // The same for every other product: Curve, Wood, VE, V2, LCD... are other models.
  ['Antec C5 ARGB Black - 7 Fans ARGB PWM', 'Antec C5 Curve ARGB Mid-Tower PC Case', false],
  ['Antec C5 ARGB Black - 7 Fans ARGB PWM', 'ANTEC C5 Curved 4 Fan ARGB', false],
  ['Antec C5 ARGB Black - 7 Fans ARGB PWM', 'Antec C5 Mid Tower PC Case with 7 ARGB Fans', true],
  ['Antec C6 Curve ARGB Mid Tower PC Case', 'Antec C6 Wood Mid-Tower Gaming Case ATX, Micro-ATX', false],
  ['Antec C6 Curve ARGB Mid Tower PC Case', 'Antec C6 Curve ARGB Mid Tower PC Case, Three-Sided Curved Tempered Glass', true],
  ['Antec Flux M Fans ARGB Micro-ATX PC Case', 'Antec FLUX Mesh Mid Tower PC Case with 5 Fans', false],
  ['Antec Flux M Fans ARGB Micro-ATX PC Case', 'Antec FLUX M Micro-ATX PC Case', true],
  ['AEROCOOL P500C 4 ARGB Fans - Black', 'AeroCool P500C BLACK+ 750W Bronze', false],
  ['XPG Core Reactor II 850W 80+ Gold Fully Modular ATX 3.1', 'XPG CORE REACTOR II VE 850W 80+ Gold Fully Modular Power Supply', false],
  ['XPG Core Reactor II VE 850W 80+ Gold Fully Modular ATX 3.1', 'XPG CORE REACTOR II VE 850W - High-Efficiency, Fully Modular PSU for Modern Systems', true],
  ['Thermalright Levita Vision 360 ARGB ( White )', 'Thermalright Stream Vision 360 White Liquid', false],
  ['Thermalright Aqua Elite 360 ARGB V6 Black', 'Thermalright Aqua Elite 360 ARGB V4 360mm Liquid CPU Cooler', false],
  ['Asus Prime LC 360 ARGB LCD', 'ASUS Prime LC 360 ARGB - 360mm AIO CPU Liquid Cooler (Black)', false],
  ['JUNGLE LEOPARD G6 ARGB Black', 'Jungle Leopard G6 Dark Twin Tower CPU Air Cooler Black - 6 Heat Pipes, 2x 120mm Fans, Non-RGB', false],
  ['Gigabyte GeForce RTX 5060 WINDFORCE OC 8G', 'GIGABYTE GeForce RTX 5060 GAMING OC 8G Graphics Card', false],
  ['Gigabyte GeForce RTX 5060 WINDFORCE OC 8G', 'GIGABYTE GeForce RTX 5060 WINDFORCE OC 8GB GDDR7 Graphics Card', true],
  ['GIGABYTE GeForce RTX 5070 EAGLE OC SFF 12G', 'GIGABYTE GeForce RTX 5070 12G EAGLE OC GRAPHIC CARDS', true],
  ['ASUS Dual GeForce RTX 3060 OC Edition 12GB GDDR6', 'ASUS Dual RTX 3060 V2 OC Edition 12GB GDDR6', false],
  ['PNY DIMM 8GB 5600Mhz CL46', 'PNY GeForce RTX 3050 Dual Fan 8GB GDDR6 Graphics Card', false],
  ['Lian Li RB750 750W 80 Plus Bronze ATX 3.1', 'Lian Li Vector V100R BTF Mid-Tower Gaming Case, Compatible with RB750 750W 80 Plus Bronze PSU', false],
  ['Hiksemi Wave NVMe 256GB', 'HIKSEMI WAVE(S) Consumer SSD - 128GB / 256GB / 512GB / 1TB', false],
  ['Lexar DDR4 8GB 3200Mhz CL22', 'Lexar Thor 16GB DDR4 RAM Kit (8GB x 2) 3200 MHz', false],
  ['Antec Flux M Fans ARGB Micro-ATX PC Case', 'Antec DF800 Flux Mid Tower Gaming Cases 5fa ARGB White', false],
  ['Antec Flux Rear Mid Tower PC Case', 'Antec FLUX M Micro-ATX PC Case', false],
  ['Darkflash L285 ATX PC Case', 'darkFlash L285 Mid Tower Curved Glass PC Case with 7 ARGB Fans - Black', true],
  ['Xigmatek Crystal Storm V2 Arctic 4 fan PWM Argb Curved TG Mid Tower Case', 'Xigmatek Crystal Storm V2 Mid Tower Case Curved Tempered Glass E-ATX ATX Steel 4 Fans PWM ARGB', true],
]) assert.strictEqual(same(a, b), want, a + ' / ' + b);

console.log('shops.js readers: all checks passed');
