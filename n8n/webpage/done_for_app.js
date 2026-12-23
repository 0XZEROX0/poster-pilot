// "Done for app" Code node (after Create Product). Tells Static OS how this product went: the price list product
// (cat/pid from "Products to make") gets webPage = { state, note, draft, url, at } and, when the draft page was made,
// a confirmed website link (web) to it, so the website sync sends its Price before / after and stock to the new page.
// A product that did not come from Static OS (Test product: no cat/pid) writes nothing.
const PROJECT = 'poster-pilot-8d35e';
const base = `projects/${PROJECT}/databases/(default)/documents`;
const ev = v => { if (v === null || v === undefined) return { nullValue: null }; if (typeof v === 'string') return { stringValue: v }; if (typeof v === 'boolean') return { booleanValue: v }; if (typeof v === 'number') return Number.isInteger(v) ? { integerValue: String(v) } : { doubleValue: v }; const fields = {}; for (const k of Object.keys(v)) if (v[k] !== undefined) fields[k] = ev(v[k]); return { mapValue: { fields } }; };
const rid = () => Array.from({ length: 20 }, () => 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789'[Math.floor(Math.random() * 62)]).join('');
const row = $('Loop Over Items').first().json;
const made = (($('Create Product').first() || {}).json) || {};
let title = '';
try { title = $('Attach Images').first().json.title || ''; } catch (e) {}
const cat = String(row.cat || ''), pid = String(row.pid || '');
if (!cat || !pid) return [{ json: { writes: [], skip: 'not from Static OS' } }];
const now = Date.now();
const ok = !!made.id;
const name = String(made.name || title || row['Name Product'] || '');
const page = ok
  ? { state: 'done', note: 'Draft page made on the website. Check it and publish it there.', draft: Number(made.id), url: String(made.permalink || ''), name, at: now }
  : { state: 'failed', note: ('The website did not make the page: ' + String(made.message || (made.error && (made.error.message || made.error)) || 'no answer')).slice(0, 400), at: now };
if (row.Cats) page.cats = row.Cats;   // kept for Try again
const item = { webPage: page };
const paths = [`items.${pid}.webPage`];
if (ok) {
  item.web = { id: Number(made.id), name, ok: true, auto: true, url: String(made.permalink || ''), type: 'simple', price: null, sale: null, stock: String(made.stock_status || 'instock') };
  paths.push(`items.${pid}.web`, `items.${pid}.webNo`);   // webNo named but not given: removed
}
const writes = [
  { update: { name: `${base}/prices/${cat}`, fields: { items: ev({ [pid]: item }) } }, updateMask: { fieldPaths: paths }, currentDocument: { exists: true } },
  { update: { name: `${base}/activity/${rid()}`, fields: { app: ev('prices'), act: ev(ok ? 'website.page' : 'website.page.failed'), what: ev(name.slice(0, 300)), note: ev(page.note), ref: ev(`${cat}/${pid}`), by: ev('website'), byName: ev('Website'), at: { timestampValue: new Date(now).toISOString() } } }, currentDocument: { exists: false } },
];
// the website sync reads prices/_meta first: a new version makes it send the price and stock to the new page, and
// "Static OS - New product pages" then starts the next product that waits
writes.push({ transform: { document: `${base}/prices/_meta`, fieldTransforms: [{ fieldPath: 'version', increment: { integerValue: '1' } }, { fieldPath: 'at', setToServerValue: 'REQUEST_TIME' }] } });
return [{ json: { writes, state: page.state } }];
