// "Photo file" Code node of "Static OS - Website page edit": the uploaded photo (data URL from the app) as a file.
const c = $('Check request').first().json;
const body = $('Page from the app').first().json.body || {};
const b64 = String(body.file || '').replace(/^data:image\/[a-z]+;base64,/, '');
const p = $('Get Product').first().json || {};
const base = String(p.slug || 'product').replace(/__trashed$/, '').slice(0, 80);
return [{ json: { fileName: base + '-' + Date.now() + '.' + c.ext }, binary: { data: { data: b64, mimeType: c.mime, fileName: base + '-' + Date.now() + '.' + c.ext } } }];
