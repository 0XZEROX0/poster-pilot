// "Check request" Code node of "Static OS - Design page". Only a member may ask, for one post id.
const m = $('Member').first().json || {};
const body = $('Page from the app').first().json.body || {};
const id = String(body.id || '').trim();
let error = '';
if (!m.name || m.error) error = 'Not a member';
else if (!/^[\w-]{6,80}$/.test(id)) error = 'Bad post id';
return [{ json: { ok: !error, error, id, name: 'page-' + id + '.html' } }];
