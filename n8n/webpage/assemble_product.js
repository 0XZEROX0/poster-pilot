// WooCommerce category IDs (from the store's Products > Categories).
const CATEGORY_IDS = {
  'Laptops': 680, 'PCs': 674, 'Builds': 665, 'Bundles': 673, 'Storage': 666, 'ssd': 50,
  'PC Components': 19, 'motherboard': 35, 'processors': 38, 'graphic card': 36, 'ram': 37,
  'power supply': 40, 'CPU Cooling': 59, 'Fan': 102, 'Case': 130, 'Monitors': 23,
  'Accessories': 28, 'mouse': 61, 'headphones': 62, 'mouse pad': 64, 'microphones': 68,
  'thermal paste': 74, 'Keyboards': 129, 'CPU Frame': 304,
};

// Global WooCommerce attribute IDs (Products > Attributes).
const ATTR_IDS = {
  screen: 6, resolution: 3, refresh: 4, panel: 5, response: 7,
  brand: 15, socket: 9, tdp: 14, cooler: 16, power: 22, length: 23,
  memoryType: 10, formFactor: 11, ramSlots: 18, m2Slots: 19,
};

// Words used instead of the product name once the repetition cap is reached.
const NOUNS = {
  'graphic card': 'graphics card', 'motherboard': 'motherboard', 'processors': 'processor',
  'monitors': 'monitor', 'ssd': 'SSD', 'ram': 'memory kit', 'power supply': 'power supply',
  'case': 'case', 'mouse': 'mouse', 'keyboards': 'keyboard', 'headphones': 'headset',
};

const safeAll = (name) => { try { return $(name).all(); } catch (e) { return []; } };

const rows = $('Detect Brand').all();
const analysis = safeAll('AI Analysis');
const analysisB = safeAll('AI Analysis (backup)');
const seo = safeAll('AI Description');
const seoB = safeAll('AI Description (backup)');
const specs = safeAll('AI Specs Table');
const specsB = safeAll('AI Specs Table (backup)');
const gpuClean = safeAll('GPU Clean');
const gpuExtract = safeAll('GPU Extract');
const gpuExtractB = safeAll('GPU Extract (backup)');

const getText = (j) => {
  if (!j) return '';
  if (typeof j === 'string') return j;
  if (j.choices?.[0]?.message?.content) return j.choices[0].message.content;
  const parts = j.content?.parts || j.candidates?.[0]?.content?.parts;
  if (parts) return parts.map((p) => p.text || '').join('');
  return j.text || j.output || '';
};

const parseJson = (t) => {
  const s = String(t).replace(/```json|```/gi, '').trim();
  try { return JSON.parse(s); } catch (e) {}
  const a = s.indexOf('{');
  const b = s.lastIndexOf('}');
  if (a >= 0 && b > a) {
    try { return JSON.parse(s.slice(a, b + 1)); } catch (e) {}
  }
  return {};
};

const normKey = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9]/g, '');

// TechPowerUp extraction results by product name (only graphic cards have them; Gemini results first, Llama backup results after).
const gpuByName = {};
[...gpuExtract, ...gpuExtractB].forEach((x, k) => {
  const r = parseJson(getText(x.json));
  const key = normKey(r.product_name) || normKey(gpuClean[k] && gpuClean[k].json.productName);
  if (key) gpuByName[key] = r;
});

const stripFences = (t) => String(t).replace(/^\s*```(?:html)?\s*/i, '').replace(/\s*```\s*$/, '').trim();

// Rank Math flags paragraphs over ~120 words: split any long plain <p> at sentence boundaries.
const splitLong = (html) => String(html).replace(/<p>([\s\S]*?)<\/p>/gi, (m, inner) => {
  const words = inner.replace(/<[^>]+>/g, ' ').split(/\s+/).filter(Boolean).length;
  if (words <= 90 || /<br|<strong/i.test(inner)) return m;
  // split only where a sentence ends (a stop + space + a new sentence), so 'M.2', 'PCIe 5.0' and '2.5 Gbps' stay whole
  const sentences = inner.split(/(?<=[.!?])\s+(?=[A-Z0-9<"(])/).map((x) => x + ' ');
  const out = [];
  let cur = '';
  let count = 0;
  for (const s of sentences) {
    const w = s.split(/\s+/).filter(Boolean).length;
    if (count && count + w > 70) { out.push(cur.trim()); cur = ''; count = 0; }
    cur += s;
    count += w;
  }
  if (cur.trim()) out.push(cur.trim());
  return out.map((p) => '<p>' + p + '</p>').join('\n');
});

// Keep the product name at most `max` times (headings always kept). Extra mentions become "this graphics card", "this product", etc.
const capRepeats = (html, name, max, noun) => {
  const text = String(html);
  if (!name) return text;
  const esc = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const re = new RegExp('(\\b(?:The|the)\\s+)?' + esc, 'g');
  const headings = [];
  text.replace(/<h[1-6][^>]*>[\s\S]*?<\/h[1-6]>/gi, (m, off) => { headings.push([off, off + m.length]); return m; });
  const inHeading = (p) => headings.some((h) => p >= h[0] && p < h[1]);
  let count = 0;
  return text.replace(re, (m, the, off) => {
    count += 1;
    if (inHeading(off) || count <= max) return m;
    const startOfSentence = /(^|[.!?>])\s*$/.test(text.slice(0, off));
    return (startOfSentence ? 'This ' : 'this ') + noun;
  });
};

const num = (v) => {
  const n = parseFloat(String(v === null || v === undefined ? '' : v).replace(/[^0-9.]/g, ''));
  return Number.isFinite(n) && n > 0 ? n : null;
};
const fmt = (n) => String(Math.round(n * 100) / 100);
const intStr = (v) => { const n = num(v); return n ? String(Math.round(n)) : null; };

// Standard rounding to the nearest whole inch (23.5 -> 24, 26.5 -> 27, 31.5 -> 32, 23.8 -> 24).
const roundInch = (n) => Math.floor(n + 0.5);

// Monitor title: replace the first size written like 23.8" with the rounded size, e.g. 24"
// 12-14: a size stuck to the resolution word or without its inch mark ("24FHD", '16"FHD') becomes '24" FHD'
const fixMonitorTitle = (title) => String(title)
  .replace(/(^|\s)(\d{2}(?:\.\d)?)\s*(?:"|”|″|''|-?inch(?:es)?\b|in\b)?\s*(?=(?:FHD|QHD|WQHD|UHD|4K|2K|WFHD|DQHD|5K)\b)/i, (m, sp, n) => sp + n + '" ')
  .replace(/(\d+(?:\.\d+)?)\s*(?:"|”|″)/, (m, n) => roundInch(parseFloat(n)) + '"');

// Monitor title: the response time is the LOWEST one in the specs (e.g. 0.3ms MPRT, not 1ms GtG), the same as the short description
const fixMonitorMs = (title, m) => {
  const ms = m && typeof m === 'object' ? num(m.response_time_ms) : null;
  return ms ? String(title).replace(/\b\d+(?:\.\d+)?\s*ms\b/i, fmt(ms) + 'ms') : title;
};

// Monitor title (Static 12-12): Hz/ms with no space ("180Hz"), Hz = the refresh rate at the native resolution
// (the AI's refresh_rate_hz, not a dual-mode 720p rate), ultrawide 3440x1440 = WQHD, 2560x1080 = WFHD, 5120x1440 = DQHD.
const fixMonitorHzRes = (title, m) => {
  let t = String(title).replace(/\b(\d+(?:\.\d+)?)\s+(Hz|ms)\b/gi, (x, n, u) => n + (u.toLowerCase() === 'hz' ? 'Hz' : 'ms'));
  if (!m || typeof m !== 'object') return t;
  const hz = num(m.refresh_rate_hz);
  if (hz) t = t.replace(/\b\d+(?:\.\d+)?Hz\b/i, fmt(hz) + 'Hz');
  const px = String(m.native_resolution || '').match(/(\d{3,4})\s*[x×*]\s*(\d{3,4})/i);
  const ABBR = { '3440x1440': 'WQHD', '2560x1080': 'WFHD', '5120x1440': 'DQHD' };
  const ab = px ? ABBR[px[1] + 'x' + px[2]] : null;
  if (ab && !new RegExp('\\b' + ab + '\\b').test(t)) t = t.replace(/\b(?:QHD|2K|FHD|UHD|4K)\b/i, ab);
  return t;
};

const normalizeResolution = (v) => {
  const res = String(v || '').toUpperCase();
  if (/FHD|1080/.test(res)) return 'FHD';
  if (/2K|QHD|1440/.test(res)) return '2K';
  if (/4K|UHD|2160/.test(res)) return '4k';
  return null;
};

const normalizePanel = (v) => {
  const pt = String(v || '').toUpperCase();
  if (/OLED/.test(pt)) return 'OLED';
  if (/IPS/.test(pt)) return 'IPS';
  if (/\bTN\b/.test(pt)) return 'TN';
  if (/VA/.test(pt)) return 'VA';
  return null;
};

// AM5, AM4, LGA1700, LGA1851 (no spaces, no "Socket" word)
const normalizeSocket = (v) => {
  const s = String(v || '').toUpperCase().replace(/SOCKET/g, '').replace(/[\s\-]/g, '');
  return s || null;
};

const normalizeMemoryType = (v) => {
  const m = String(v || '').toUpperCase().match(/DDR\s*([2-5])/);
  return m ? 'DDR' + m[1] : null;
};

const normalizeFormFactor = (v) => {
  const f = String(v || '').toUpperCase();
  if (/MICRO|M-?ATX/.test(f)) return 'Micro-ATX';
  if (/E-?ATX|EXTENDED/.test(f)) return 'E-ATX';
  if (/MINI/.test(f)) return 'Mini-ITX';
  if (/ATX/.test(f)) return 'ATX';
  return null;
};

// Attribute helper: global attribute by ID, hidden on the product page. WooCommerce creates a term if it is new.
const makeAdd = (out) => (id, value) => {
  if (value) out.push({ id, options: [value], visible: false, variation: false });
};

const buildAttributes = (category, a, brandName, gpuExtra) => {
  const out = [];
  const add = makeAdd(out);
  const c = String(category || '').toLowerCase();
  if (c === 'monitors') {
    const m = a.monitor_attributes;
    if (m && typeof m === 'object') {
      const size = num(m.screen_size_inches);
      add(ATTR_IDS.screen, size ? roundInch(size) + ' Inch' : null);
      add(ATTR_IDS.resolution, normalizeResolution(m.resolution));
      const hz = num(m.refresh_rate_hz);
      add(ATTR_IDS.refresh, hz ? fmt(hz) + 'Hz' : null);
      add(ATTR_IDS.panel, normalizePanel(m.panel_type || m.panel_type_full));
      const ms = num(m.response_time_ms);
      add(ATTR_IDS.response, ms ? fmt(ms) + 'Ms' : null);
    }
  } else if (c === 'processors') {
    const m = a.cpu_attributes && typeof a.cpu_attributes === 'object' ? a.cpu_attributes : {};
    const b = [brandName, a.brand].map((x) => String(x || '').toLowerCase()).find((x) => x === 'intel' || x === 'amd');
    add(ATTR_IDS.brand, b === 'intel' ? 'Intel' : b === 'amd' ? 'AMD' : null);
    add(ATTR_IDS.socket, normalizeSocket(m.socket));
    add(ATTR_IDS.tdp, intStr(m.tdp_watts));
    add(ATTR_IDS.cooler, 'No');
  } else if (c === 'graphic card') {
    const m = a.gpu_attributes && typeof a.gpu_attributes === 'object' ? a.gpu_attributes : {};
    const g = gpuExtra && typeof gpuExtra === 'object' ? gpuExtra : {};
    // TechPowerUp values first, manufacturer page values as the fallback.
    add(ATTR_IDS.power, intStr(g.power_watts) || intStr(m.power_watts));
    add(ATTR_IDS.length, intStr(g.length_mm) || intStr(m.length_mm));
  } else if (c === 'motherboard') {
    const m = a.motherboard_attributes && typeof a.motherboard_attributes === 'object' ? a.motherboard_attributes : {};
    add(ATTR_IDS.socket, normalizeSocket(m.socket));
    add(ATTR_IDS.memoryType, normalizeMemoryType(m.memory_type));
    add(ATTR_IDS.formFactor, normalizeFormFactor(m.form_factor));
    add(ATTR_IDS.ramSlots, intStr(m.ram_slots));
    add(ATTR_IDS.m2Slots, intStr(m.m2_slots));
  }
  return out;
};

// Short description, one item per line:
// Brand: ASUS / Screen Size: 24 inch / Panel Type: Fast IPS / Refresh Rate: 240 Hz / Response Time: 0.3ms
const buildMonitorShortDescription = (brand, m) => {
  const parts = [];
  if (brand) parts.push('Brand: ' + brand);
  if (m && typeof m === 'object') {
    const size = num(m.screen_size_inches);
    if (size) parts.push('Screen Size: ' + roundInch(size) + ' inch');
    const panel = String(m.panel_type_full || m.panel_type || '').trim();
    if (panel) parts.push('Panel Type: ' + panel);
    const hz = num(m.refresh_rate_hz);
    if (hz) parts.push('Refresh Rate: ' + fmt(hz) + ' Hz');
    const ms = num(m.response_time_ms);
    if (ms) parts.push('Response Time: ' + fmt(ms) + 'ms');
  }
  return parts.join('<br>\n');
};

// Inside the product loop, a node that did NOT run for this product (e.g. Gemini failed, so only the backup ran)
// still returns its output from the PREVIOUS product. So an AI answer is only used when it names this product's model
// (run 302: 24G50F got 27G50F's title and text from the stale Gemini answer).
const modelKey = (n) => (String(n || '').toUpperCase().split(/[^A-Z0-9]+/).filter((t) => /\d/.test(t) && /[A-Z]/.test(t) && t.length >= 3).sort((x, y) => y.length - x.length)[0] || '').toLowerCase();
// When the "model" is only a size/wattage (Levante II "360mm", run 405), the AI writes "360" and the check failed,
// so the product got no text. Then the key is the number plus the longest name word (e.g. "levante").
const GENERIC_WORDS = /^(liquid|cooler|cooling|gaming|power|supply|modular|fully|white|black|series|digital|tower|dual|plus|argb|rgb|cpu|aio|case|fan|fans|pipes|heat|memory|ram|ssd|nvme|xpg|lexar)$/;
const nameKey = (n) => {
  const mk = modelKey(n);
  const m = mk.match(/^(\d+)(mm|w|gb|tb|mhz|hz|cm)$/);
  if (!m) return mk;
  const word = String(n || '').toLowerCase().split(/[^a-z]+/).filter((w) => w.length >= 4 && !GENERIC_WORDS.test(w)).sort((x, y) => y.length - x.length)[0];
  return word ? [m[1], word] : mk;
};
const hasKey = (t, key) => { const k = normKey(t); return Array.isArray(key) ? key.every((x) => k.includes(x)) : k.includes(key); };
const pickText = (p, b, key) => {
  const tp = getText(p);
  const tb = getText(b);
  if (!key || (Array.isArray(key) && !key.length)) return tp || tb;
  if (tp && hasKey(tp, key)) return tp;
  if (tb && hasKey(tb, key)) return tb;
  return '';
};

return rows.map((row, i) => {
  // the website categories a person chose in Static OS (perm 'web.cats'), the main one first
  const chosen = [...new Set(String(row.json.Cats || '').split(',').map(Number).filter((n) => n > 0))];
  const originalName = row.json['Name Product'];
  const mk = nameKey(originalName);
  const a = parseJson(pickText(analysis[i]?.json, analysisB[i]?.json, mk));
  const category = String(a.category || '').trim();
  const isMonitor = category.toLowerCase() === 'monitors';
  const key = Object.keys(CATEGORY_IDS).find((k) => k.toLowerCase() === category.toLowerCase());
  const seoText = pickText(seo[i]?.json, seoB[i]?.json, mk);
  const specsText = pickText(specs[i]?.json, specsB[i]?.json, mk);
  const brand = row.json.brandName || a.brand || '';
  // the product's name on the official site (with its colour), when the brand workflow found it (GAMEMAX so far); monitors keep their formula title
  const bd = (safeAll('Brand Data')[0] || {}).json || {};
  const officialName = String(bd.officialName || '').trim();
  const rawTitle = String((!isMonitor && officialName) || a.title || originalName).trim();
  const noun = NOUNS[category.toLowerCase()] || 'product';
  // The product title is added as a heading above the description, so the body keeps at most 9 mentions.
  const body = capRepeats(splitLong(stripFences(seoText)), officialName || originalName, 9, noun);
  return {
    json: {
      originalName,
      title: isMonitor ? fixMonitorHzRes(fixMonitorMs(fixMonitorTitle(rawTitle), a.monitor_attributes), a.monitor_attributes) : rawTitle,
      brand,
      brandId: row.json.brandId || 0,
      category,
      categoryIds: chosen,
      // the one chosen, else the category the product has in the price list; the AI's choice only when that does not say
      categoryId: chosen[0] || ((id) => (id && id !== 28 ? id : (key && CATEGORY_IDS[key]) || id))(webCategoryOf(row.json.cat, originalName)),
      isMonitor,
      shortDescription: isMonitor ? buildMonitorShortDescription(brand, a.monitor_attributes) : '',
      attributes: buildAttributes(category, a, row.json.brandName, gpuByName[normKey(originalName)]),
      description: [body, stripFences(specsText)].filter(Boolean).join('\n\n'),
    },
  };
});

