// To try the cut-out by hand: the first .jpg photo the website has for these words.
const words = 'keyboard';
const r = await this.helpers.httpRequest({ url: 'https://static-eg.com/wp-json/wc/store/v1/products', qs: { search: words, per_page: 20 }, json: true, timeout: 20000 });
const all = (Array.isArray(r) ? r : []).flatMap(x => (x.images || []).filter(i => i && i.src).map(i => ({ name: x.name, src: i.src })));
const p = all.find(x => /\.jpe?g$/i.test(x.src)) || all[0];
if (!p) throw new Error('No photo found for: ' + words);
return [{ json: { ok: true, item_name: p.name, product_image_url: p.src, manual_link_input: 'yes', cut_mode: '', photos: all.slice(0, 60).map(x => x.src) } }];
