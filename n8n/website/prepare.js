// "Build website changes" Code node. Input: what "Read website product" returned for the requests of "Website reads"
// (simple products together, and the options of each product with options). Picks the option that fits the app
// product's name (colour, Tray/Box...), and builds the change WooCommerce needs. "Group into batches" then sends
// all changes in as few requests as possible.
const plans = $('What to send').all().map(i => i.json);
const reqs = $('Website reads').all().map(i => i.json);
const byId = {}, optionsOf = {}, failed = {};
for (const it of $input.all()) {
  const pi = Array.isArray(it.pairedItem) ? it.pairedItem[0] : it.pairedItem;
  const req = reqs[pi && typeof pi.item === 'number' ? pi.item : 0] || {};
  const j = it.json || {};
  if (j.error || !j.id) { failed[req.parent === null ? 'simple' : req.parent] = String((j.error && j.error.message) || j.message || 'no answer').slice(0, 200); continue; }
  // Every product and option read in this run, by id (ids are unique on the website).
  byId[j.id] = j;
  // Options are grouped by their own parent_id: the item pairing of a request that returns a list is not reliable
  // (seen 2026-12-15: a simple product was filed as the "options" of another product).
  const parent = Number(j.parent_id) || null;
  if (parent) (optionsOf[parent] = optionsOf[parent] || []).push(j);
}
const decode = s => String(s || '').replace(/&#215;|&times;|×/gi, 'x').replace(/&amp;/g, '&').replace(/&#\d+;/g, ' ');
const tok = s => decode(s).toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);
const DRY = $('Settings').first().json.dryRun !== false;
// Warranty text for the website's warranty box, from the price list products linked to one website product (see
// "What to send"). One warranty when there is one product, or when every option of the website product is linked and
// all have the same warranty; otherwise each linked option with its own ("3 Years Warranty (Box) · 1 Year Warranty
// (Tray)"), so an option that is not in the price list never shows a warranty that is not its own.
const span = y => { if (Number.isInteger(y)) return y === 1 ? '1 Year' : y + ' Years'; const m = Math.round(y * 12); return m === 1 ? '1 Month' : m + ' Months'; };
const optName = v => decode((v.attributes || []).map(a => a.option).join(' ')).replace(/\s+/g, ' ').trim();
const warrantyText = (p, rows, chosenId) => {
  const links = (p.want.warranty && p.want.warranty.links) || [];
  if (!links.length) return null;
  if (p.type !== 'variable') return span(links[0].years) + ' Warranty';
  const label = l => { const vid = l.variation || (l.name === p.name ? chosenId : null); const r = vid && rows.find(v => v.id === vid); return (r && optName(r)) || l.option || l.name; };
  const all = new Set(links.map(l => l.variation || (l.name === p.name ? chosenId : null)).filter(Boolean));
  const same = new Set(links.map(l => l.years)).size === 1;
  // Options that differ only by colour have one warranty, so an unlinked colour does not need its own label.
  const colourOnly = v => (v.attributes || []).length && (v.attributes || []).every(a => /colou?r/i.test(a.name || ''));
  if (same && rows.length && rows.every(v => all.has(v.id) || colourOnly(v))) return span(links[0].years) + ' Warranty';
  const byYears = {};
  for (const l of links) (byYears[l.years] = byYears[l.years] || []).push(label(l));
  return Object.entries(byYears).sort((a, b) => Number(b[0]) - Number(a[0])).map(([y, ls]) => span(Number(y)) + ' Warranty (' + [...new Set(ls)].join(', ') + ')').join(' · ');
};
const out = [];
plans.forEach(p => {
  const rows = p.type === 'variable' ? (optionsOf[p.id] || []).slice() : (byId[p.id] ? [byId[p.id]] : []);
  if (!rows.length && p.type === 'variable' && p.variation && byId[p.variation]) rows.push(byId[p.variation]);
  // A product that cannot be sent skips "Send to website"; its error is still saved.
  const fail = msg => out.push({ json: { ...p, method: '', url: '', body: {}, error: msg } });
  const why = failed[p.type === 'variable' ? p.id : 'simple'];
  if (!rows.length) return fail(why ? 'The website did not answer: ' + why : 'The website product was not found');
  let target = rows[0], url = `https://static-eg.com/wp-json/wc/v3/products/${p.id}`;
  if (p.type === 'variable') {
    const words = new Set(tok(p.name));
    const fits = rows.filter(v => v && v.id && (v.attributes || []).length && (v.attributes || []).every(a => tok(a.option).every(t => words.has(t))));
    // The chosen option; when it is gone from the website (options edited there get new ids), the option that fits the name.
    const picked = p.variation ? (rows.find(v => v.id === p.variation) || (byId[p.variation] && (byId[p.variation].attributes || []).length ? byId[p.variation] : null)) : null;
    const chosen = picked || (fits.length === 1 ? fits[0] : null);
    const names = rows.map(v => (v.attributes || []).map(a => a.option).join(' ')).join(', ').slice(0, 200);
    if (!chosen) return fail(p.variation ? 'The chosen website option is no longer on the website; choose the option again (read ' + rows.map(v => v.id + ' ' + (v.attributes || []).map(a => a.option).join(' ')).join(', ').slice(0, 200) + ')' : fits.length > 1 ? 'More than one option of the website product fits this name' : 'No option of the website product fits this name (' + names + ')');
    target = chosen;
    url = `https://static-eg.com/wp-json/wc/v3/products/${p.id}/variations/${chosen.id}`;
  }
  const body = {};
  if (p.want.price !== null) body.regular_price = String(p.want.price);
  body.sale_price = p.want.sale === null ? '' : String(p.want.sale);
  if (target.manage_stock === true) {
    // The website counts this product's stock; out of stock sets the count to 0, in stock needs a count on the website.
    // backorders 'no': out of stock never takes pre-orders. Coming soon is a stock status, which a counted product
    // does not have (all Coming soon products on static-eg.com have stock counting off).
    if (p.want.stock === 'coming_soon') return fail('The website counts stock for this product; turn off stock counting (Manage stock) on the website to show it as Coming soon');
    if (p.want.stock === 'outofstock') { body.stock_quantity = 0; body.backorders = 'no'; }
    else if (!(Number(target.stock_quantity) > 0)) return fail('The website counts stock for this product; set how many are in stock on the website');
  } else { body.stock_status = p.want.stock; if (p.want.stock !== 'instock') body.backorders = 'no'; }
  // A new name belongs to the product itself; for a product with options that is a second change, to the main product.
  if (p.want.name && p.type !== 'variable') body.name = p.want.name;
  // The warranty box belongs to the product itself too (for a product with options: a change to the main product,
  // joined with the other options' in "Group into batches").
  const wText = p.send.warranty ? warrantyText(p, rows, target.id) : null;
  // Only build: the website's own product field _is_only_build ('yes' shows the red "Only Build" mark), also the main product's.
  const only = p.send.onlyBuild ? (p.want.onlyBuild ? 'yes' : 'no') : null;
  const meta = [].concat(wText ? [{ key: '_warranty', value: wText }] : [], only ? [{ key: '_is_only_build', value: only }] : []);
  if (meta.length && p.type !== 'variable') { body.meta_data = meta; if (wText) p.wText = wText; if (only) p.only = only; }
  // Settings.dryRun: everything is worked out, but nothing is sent.
  out.push({ json: { ...p, variation: p.type === 'variable' ? target.id : null, option: p.type === 'variable' ? decode((target.attributes || []).map(a => a.option).join(' ')).replace(/\s+/g, ' ').trim() : null, method: DRY ? '' : 'PUT', url, body, dry: DRY, error: '' } });
  if (meta.length && p.type === 'variable') out.push({ json: { ...p, part: 'meta', wText, only, variation: null, method: DRY ? '' : 'PUT', url: `https://static-eg.com/wp-json/wc/v3/products/${p.id}`, body: { meta_data: meta }, dry: DRY, error: '' } });
  if (p.want.name && p.type === 'variable') out.push({ json: { ...p, part: 'name', variation: null, method: DRY ? '' : 'PUT', url: `https://static-eg.com/wp-json/wc/v3/products/${p.id}`, body: { name: p.want.name }, dry: DRY, error: '' } });
});
return out;
