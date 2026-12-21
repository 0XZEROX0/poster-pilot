// "Official Name" (Static OS - Make product pages, after "Official Name Ask"): the product's full name as the maker
// writes it on its official page, used as the website title, slug, SEO title and in the text.
// Example: price list "B860-F ROG" -> "ASUS ROG STRIX B860-F GAMING WIFI".
// Claude reads the official page and answers {officialName, found}; this node only trusts the answer when it names the
// same model (the model code of the price list name, e.g. "B860", must be in it). Otherwise the old name is kept.
const bd = $('Brand Data').first().json || {};
const db = $('Detect Brand').first().json || {};
const original = String(db['Name Product'] || bd.name || '').trim();
const brand = String(db.brandName || bd.brand || '').trim();
const norm = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, '');
const modelKey = (n) => (String(n || '').toUpperCase().split(/[^A-Z0-9]+/).filter((t) => /\d/.test(t) && /[A-Z]/.test(t) && t.length >= 3).sort((x, y) => y.length - x.length)[0] || '').toLowerCase();
const r = $input.first().json || {};
const text = (r.content || []).filter((b) => b && b.type === 'text').map((b) => b.text || '').join('').trim();
let ans = {};
try { const m = text.match(/\{[\s\S]*\}/); ans = m ? JSON.parse(m[0]) : {}; } catch (e) { ans = {}; }
let name = String(ans.officialName || '').replace(/[\u2122\u00AE\u00A9]/g, '').replace(/\s+/g, ' ').trim();
let why = '';
const mk = modelKey(original);
if (bd.isCombo) why = 'combo keeps its own name';
else if (bd.officialName) { name = String(bd.officialName).trim(); why = 'brand workflow name'; }
else if (!ans.found || !name) why = 'not found on the page';
else if (name.length > 120) why = 'too long';
else if (mk && !norm(name).includes(mk)) why = 'different model (' + mk + ' missing)';
if (why && why !== 'brand workflow name') name = '';
if (name && brand && !norm(name).startsWith(norm(brand))) name = brand + ' ' + name;
return [{ json: { title: name || original, official: !!name, original, why: why || 'from the official page', productPage: bd.productPage || '' } }];
