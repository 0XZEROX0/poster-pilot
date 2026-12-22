// "Activity line" Code node of "Static OS - Website page edit" (after "Answer the app", so the person never waits for it).
// One line in the app's activity log (activity/{id}) for each change the website really saved, under the name of the
// person who made it. Reading a page, finding photos on a link and refused changes write nothing.
const safe = (n) => { try { return $(n).first().json; } catch (e) { return null; } };
const c = safe('Check request') || {};
const a = safe('Answer') || {};
const saved = safe('Save Product') || {};
const uid = (((safe('Who is asking') || {}).users || [])[0] || {}).localId || '';
const ACT = { photos: 'website.photos', upload: 'website.photos', linkadd: 'website.photos', seo: 'website.seo', rewrite: 'website.text' };
if (!a.ok || !saved.id || !uid || !ACT[c.action]) return [];
const n = ((a.product || {}).images || []).length;
const photos = n + (n === 1 ? ' photo' : ' photos') + ' on the page now';
const note = {
  photos: 'Photos removed or put in a new order. ' + photos,
  upload: 'Photo uploaded' + (c.main ? ' as the main photo' : '') + '. ' + photos,
  linkadd: (c.replace ? 'Old photos replaced with photos from a link' : 'Photos added from a link') + '. ' + photos,
  seo: ['Title: ' + (c.name || ''), c.focus && 'Focus keyword: ' + c.focus, c.seoTitle && 'SEO title: ' + c.seoTitle].filter(Boolean).join(' · '),
  rewrite: c.note ? 'Asked for: ' + c.note : '',
}[c.action];
const rid = () => Array.from({ length: 20 }, () => 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789'[Math.floor(Math.random() * 62)]).join('');
const s = (v, max) => ({ stringValue: String(v || '').slice(0, max) });
const fields = { app: s('prices', 20), act: s(ACT[c.action], 40), what: s(saved.name, 300), ref: s('web/' + c.id, 80), by: s(uid, 128), byName: s(c.who, 200), at: { timestampValue: new Date().toISOString() } };
if (note) fields.note = s(note, 1000);
return [{ json: { writes: [{ update: { name: 'projects/poster-pilot-8d35e/databases/(default)/documents/activity/' + rid(), fields }, currentDocument: { exists: false } }] } }];
