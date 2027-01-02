// "Check request" Code node of "Static OS - Cut photo". Only a member may ask, and only for a photo of our own website.
const m = $('Member').first().json || {};
const body = $('Photo from the app').first().json.body || {};
const url = String(body.url || '').trim();
let error = '';
if (!m.name || m.error) error = 'Not a member';
else if (url.length > 1500 || !/^https:\/\/(?:www\.)?static-eg\.com\/wp-content\/[^\s"'<>]+$/i.test(url)) error = 'Not a website photo';
const cut = /^(whole|main)$/.test(String(body.cut || '')) ? String(body.cut) : '';
return [{ json: { ok: !error, error, item_name: String(body.name || '').slice(0, 300), product_image_url: url, manual_link_input: url, cut_mode: cut } }];
