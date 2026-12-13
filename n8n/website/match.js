// Name matching between the Static OS price list and static-eg.com, put in front of link.js by build.cjs (and by the
// tests), so the n8n Code node and the tests run the same rules. Plain JavaScript, no imports.
//
// The WHOLE name is compared, word by word, not the first words:
//   - every number-word (model numbers, GB/TB, W, Hz, Mhz, CL) of the price list name must be on the website product
//     (its name or the option chosen), or it is a different product;
//   - variant words (Ti, Super, XT, X3D, Pro, Max, Plus, Ultra, OC, WiFi, ARGB, Non-modular...) must agree both ways;
//   - processors: Box and Tray (Tray = TREY, OEM, MPK) must agree; a page with Box/Tray options gets the option the name
//     says; a name that does not say Box or Tray is never linked by itself;
//   - colours must agree; a page with colour options gets the colour the name says;
//   - capacities (1TB/2TB...) on pages with options pick that option.
// Result: 'auto' (sure enough to link without a person), 'review' (a best guess a person must look at, with the reason
// and up to 3 other close products) or nothing.
const WEBMATCH = (() => {
  const decode = s => String(s || '').replace(/&#215;|&times;|×/gi, 'x').replace(/&#8211;|&#8212;|&ndash;|&mdash;/g, ' ')
    .replace(/&amp;/g, '&').replace(/&#8243;|&quot;|″|”|“/g, '"').replace(/&#\d+;/g, ' ').replace(/[™®©]/g, ' ');
  // Words that say nothing about which product it is (the kind of product, filler, makers that are not brands here).
  const GENERIC = new Set(['the', 'with', 'and', 'for', 'of', 'a', 'new', 'original', 'edition', 'processor', 'processors', 'cpu', 'desktop',
    'motherboard', 'motherboards', 'graphics', 'card', 'cards', 'video', 'gpu', 'geforce', 'radeon', 'nvidia', 'amd', 'intel', 'power', 'supply',
    'psu', 'ssd', 'nvme', 'm2', 'internal', 'solid', 'state', 'drive', 'memory', 'ram', 'dram', 'dimm', 'module', 'kit', 'cooler',
    'cooling', 'liquid', 'aio', 'case', 'chassis', 'mid', 'tower', 'atx', 'pc', 'computer', 'monitor', 'keyboard', 'mouse', 'headset', 'gaming',
    'mechanical', 'combo', 'heatpipes', 'heatpipe', 'heat', 'pipes', 'pipe', 'fans', 'fan', 'laptop', 'notebook', 'pcie', 'pci', 'express', 'mt', 's',
    'gddr5', 'gddr6', 'gddr6x', 'gddr7', 'core']);
  // Words that make it another version of the product when only one side has them.
  const KEY = new Set(['ti', 'super', 'xt', 'xtx', 'x3d', 'gre', 'pro', 'max', 'plus', 'ultra', 'mini', 'lite', 'oc', 'wifi', 'wifi6', 'wifi6e', 'wifi7',
    'bt', 'rgb', 'argb', 'non', 'semi', 'fully', 'modular', 'white', 'black', 'v2', 'v3', 'ii', 'iii', 'iv', 'se', 've', 'evo', 'elite', 'prime',
    'tuf', 'strix', 'rog', 'tomahawk', 'mortar', 'aorus', 'eagle', 'windforce', 'ventus', 'dual', 'twin', 'triple', 'duo', 'aero', 'master',
    'extreme', 'hero', 'neo', 'z5', 'csm', 'ddr4', 'ddr5', 'gold', 'bronze', 'platinum', 'titanium', 'wireless', 'wired', 'tkl', 'controller',
    'glass', 'tg', 'flow', 'mesh', 'sff', 'low', 'profile', 'slim', 'tray', 'box']);
  const COLORS = new Set(['black', 'white', 'pink', 'silver', 'blue', 'red', 'gray', 'grey', 'green', 'purple', 'gold', 'snow', 'ice', 'mauve', 'yellow', 'orange', 'beige', 'cream']);
  // Number words that only describe how a product is built, not which one it is (a website name often adds them).
  const NOISE = /^(2280|m2|gen[345]|pcie[345]|pcie[345]\d|atx3|atx31|31|30|80|5|1|4|3|2|10|11|win11|x16|x4)$/;
  const PACK = { tray: 'tray', trey: 'tray', oem: 'tray', mpk: 'tray', box: 'box', boxed: 'box' };

  function words(s) {
    const t = decode(s).toLowerCase()
      .replace(/wi[\s-]*fi\s*(\d)?(e)?/g, (m, d, e) => ' wifi' + (d || '') + (e || '') + ' ')
      .replace(/mouse\s*pad/g, 'mousepad').replace(/type[\s-]*c\b/g, 'typec').replace(/m\.2\b/g, 'm2').replace(/80\s*\+/g, '80 plus ')
      .replace(/\bd([45])\b/g, 'ddr$1').replace(/\bddr\s+([45])\b/g, 'ddr$1').replace(/atx\s*3\.?1/g, 'atx31').replace(/atx\s*3\.?0/g, 'atx3')
      .replace(/(\d+)\s*x\s*(\d+)\s*(gb|g)\b/g, '$1x$2').replace(/(\d+)\s*x\s*(\d+)/g, '$1x$2')
      .replace(/(\d+(?:\.\d+)?)\s*("|inch|in\b)/g, '$1in ')
      .replace(/(\d+)\s*(gb|g|tb|t|w|hz|mhz|mts|mt\/s|mm|ms)\b/g, (m, n, u) => n + ({ g: 'gb', t: 'tb', mts: 'mhz', 'mt/s': 'mhz' }[u] || u))
      .replace(/\b(rtx|gtx|rx|gt|arc)\s*-?\s*(\d{3,4})/g, '$1 $2')
      .replace(/\+/g, ' plus ')
      .replace(/(\d)\.(\d)/g, '$1$2');
    const out = t.split(/[^a-z0-9]+/).filter(Boolean).map(w => (w === 'grey' ? 'gray' : w === 'trey' || w === 'oem' || w === 'mpk' ? 'tray' : w === 'boxed' ? 'box' : w));
    return out;
  }
  // Words that make it a different product when only one side has them (RTX 5060 vs 5060 Ti, Shadow II vs III).
  const HARD = new Set(['ti', 'super', 'xt', 'xtx', 'x3d', 'gre', 'ii', 'iii', 'iv', 'v2', 'v3']);
  const kind = w => (GENERIC.has(w) ? 'generic' : /\d/.test(w) ? 'num' : KEY.has(w) || COLORS.has(w) || HARD.has(w) ? 'key' : 'word');
  const weight = w => ({ num: 3, key: 2, word: 2, generic: 0 }[kind(w)]);
  // A combo (case + power supply, keyboard + mouse) is another product than either part alone.
  const isCombo = s => /\s\+\s|\bcombo\b|\bwith\s+(power|psu|\d+\s*w\b)/i.test(decode(s));
  const packOf = ws => { for (const w of ws) if (PACK[w]) return PACK[w]; return ''; };
  const colorsOf = ws => new Set(ws.filter(w => COLORS.has(w) && !(w === 'gold' && ws.includes('80'))));

  // The option of a page with options that the price list name names: all its words in the name, the most words wins.
  function pickOption(itemWords, w) {
    if (w.type !== 'variable' || !w.options || !w.options.length) return { option: null, why: '' };
    const set = new Set(itemWords);
    const fits = w.options.map(o => ({ o, ws: words(o.name) })).filter(x => x.ws.length && x.ws.every(t => set.has(t)));
    if (fits.length) {
      fits.sort((a, b) => b.ws.length - a.ws.length);
      if (fits.length > 1 && fits[0].ws.length === fits[1].ws.length) return { option: null, why: 'More than one option of this page fits the name' };
      return { option: fits[0].o, why: '' };
    }
    if (w.options.length === 1) return { option: w.options[0], why: '' };
    return { option: null, why: 'The price list name does not say which option (' + w.options.map(o => o.name).join(' / ') + ')' };
  }

  // How one price list name fits one website product. Returns null when it cannot be the same product.
  function compare(itemName, w) {
    const iw = words(itemName);
    if (!iw.length) return null;
    const { option, why: optWhy } = pickOption(iw, w);
    const nameW = words(w.name);
    const optW = option ? words(option.name) : [];
    // For a page with options, every option word counts as "on the website" only for the option chosen.
    const webW = [...nameW, ...optW];
    const web = new Set(webW), item = new Set(iw);
    // The brand (first word of the price list name) must be on the website product, unless it is a filler word.
    const brand = iw[0];
    if (brand && kind(brand) !== 'generic' && kind(brand) !== 'num' && !web.has(brand)) return null;
    const missing = [...item].filter(t => !web.has(t) && kind(t) !== 'generic');
    const extra = [...new Set(nameW)].filter(t => !item.has(t) && kind(t) !== 'generic');
    // A number in the price list name that the website does not have: another model or size.
    if (missing.some(t => kind(t) === 'num' && !NOISE.test(t) && !/^\d{1,2}$/.test(t))) return null;
    if ([...item].some(t => HARD.has(t) && !web.has(t)) || nameW.some(t => HARD.has(t) && !item.has(t))) return null;
    if (isCombo(itemName) !== isCombo(w.name)) return null;
    if ((item.has('ddr4') && web.has('ddr5')) || (item.has('ddr5') && web.has('ddr4'))) return null;
    // Box and Tray.
    const ip = packOf(iw), wp = packOf(webW);
    if (ip && wp && ip !== wp) return null;
    // Colours.
    const ic = colorsOf(iw), wc = colorsOf(webW);
    if (ic.size && wc.size && ![...ic].every(c => wc.has(c))) return null;
    // Score: weighted share of words both names have (the whole name counts, both ways).
    let both = 0, wi = 0, ww = 0;
    for (const t of item) { const k = weight(t); wi += k; if (web.has(t)) both += k; }
    for (const t of new Set(webW)) ww += weight(t);
    if (!wi || !ww) return null;
    const dice = (2 * both) / (wi + ww);
    const cover = both / wi;
    const score = Math.round((dice * 0.5 + cover * 0.5) * 100);
    if (score < 70) return null;
    // What keeps a person in the loop.
    const doubts = [];
    const keyMissing = missing.filter(t => kind(t) === 'key');
    const keyExtra = extra.filter(t => kind(t) === 'key' && !COLORS.has(t) && !PACK[t]);
    const numExtra = extra.filter(t => kind(t) === 'num' && !NOISE.test(t));
    const wordsMissing = missing.filter(t => kind(t) === 'word');
    const wordsExtra = extra.filter(t => kind(t) === 'word');
    // A name word on each side that the other lacks (Blast II vs Osiris II, Strix vs Prime): another product line.
    if (wordsMissing.length && wordsExtra.length) return null;
    if (missing.some(t => kind(t) === 'num' && !NOISE.test(t))) doubts.push('Some numbers differ');
    if (keyMissing.length) doubts.push('Not on the website: ' + keyMissing.join(', '));
    if (keyExtra.length) doubts.push('Only on the website: ' + keyExtra.join(', '));
    if (numExtra.length) doubts.push('Only on the website: ' + numExtra.join(', '));
    if (wordsMissing.length) doubts.push('Not on the website: ' + wordsMissing.join(', '));
    if (wordsExtra.length > 2) doubts.push('Several words differ');
    if (kind(brand) === 'num') doubts.push('The price list name has no brand first');
    if (optWhy) doubts.push(optWhy);
    const isCpu = /\b(ryzen|core|celeron|pentium|athlon|xeon)\b/.test(iw.join(' ')) && /(\d{4,5}[a-z0-9]*|ultra)/.test(iw.join(' ')) && !/\b(laptop|notebook|plus)\b/.test(iw.join(' ')) && !iw.includes('build');
    if (isCpu && !ip && (wp || (w.type === 'variable' && w.options.some(o => PACK[words(o.name)[0]])))) doubts.push('The price list name does not say Box or Tray');
    if (isCpu && ip && !wp) doubts.push('The website page does not say Box or Tray');
    if (ic.size && !wc.size) doubts.push('The website page does not say the colour');
    if (!ic.size && wc.size && !(wc.size === 1 && wc.has('black'))) doubts.push('The price list name does not say the colour');
    return { w, option, score, doubts, off: wordsMissing.length + wordsExtra.length + keyMissing.length + keyExtra.length + numExtra.length };
  }

  // The best website product for one price list name, among the pages shown on the website.
  // sure: linked without a person. Otherwise review with the reason, and the next best ones to choose from.
  function best(itemName, live) {
    const all = [];
    for (const w of live) { const c = compare(itemName, w); if (c) all.push(c); }
    if (!all.length) return null;
    all.sort((a, b) => (a.doubts.length - b.doubts.length) || (a.off - b.off) || (b.score - a.score));
    const top = all[0];
    const alts = all.slice(1).sort((a, b) => b.score - a.score).slice(0, 3);
    const doubts = [...top.doubts];
    const rival = all.slice(1).find(c => !c.doubts.length && c.off <= top.off && c.score >= top.score - 3);
    if (rival) doubts.push('Another website product fits almost as well: ' + rival.w.name);
    if (top.score < 80) doubts.push('Only ' + top.score + '% of the name matches');
    return { ...top, doubts, sure: !doubts.length, alts };
  }

  // Why a confirmed link looks wrong: a model number or size, Box/Tray, or a Ti/Super/X3D/II word differs. '' when it looks right.
  // Colours and other words are left to the person who confirmed it (the website often names colours its own way).
  function conflict(itemName, w, optionName) {
    const iw = words(itemName), webW = [...words(w.name), ...words(optionName || '')];
    const web = new Set(webW), item = new Set(iw);
    const nums = [...item].filter(t => kind(t) === 'num' && !web.has(t) && !NOISE.test(t) && !/^\d{1,2}$/.test(t));
    if (nums.length) return 'The website product does not have ' + nums.join(', ');
    const ip = packOf(iw), wp = packOf(webW);
    if (ip && wp && ip !== wp) return 'Box and Tray differ';
    const hard = [...[...item].filter(t => HARD.has(t) && !web.has(t)), ...webW.filter(t => HARD.has(t) && !item.has(t))];
    if (hard.length) return 'Only one of them says ' + [...new Set(hard)].join(', ');
    return '';
  }

  return { words, compare, best, pickOption, packOf, conflict };
})();
