// "No specs for app" Code node (Has Official Specs? = no). Tells Static OS that no page was made because the official
// specs were not found, so a person can check the product name (or type the specs) and press Try again.
const PROJECT = 'poster-pilot-8d35e';
const base = `projects/${PROJECT}/databases/(default)/documents`;
const ev = v => { if (v === null || v === undefined) return { nullValue: null }; if (typeof v === 'string') return { stringValue: v }; if (typeof v === 'boolean') return { booleanValue: v }; if (typeof v === 'number') return Number.isInteger(v) ? { integerValue: String(v) } : { doubleValue: v }; const fields = {}; for (const k of Object.keys(v)) if (v[k] !== undefined) fields[k] = ev(v[k]); return { mapValue: { fields } }; };
const row = $('Loop Over Items').first().json;
const cat = String(row.cat || ''), pid = String(row.pid || '');
if (!cat || !pid) return [{ json: { writes: [], skip: 'not from Static OS' } }];
const page = { state: 'nospecs', note: 'No page made: the official specs were not found. Check the product name (brand and model) and try again.', at: Date.now() };
if (row.Cats) page.cats = row.Cats;   // kept for Try again
const writes = [{ update: { name: `${base}/prices/${cat}`, fields: { items: ev({ [pid]: { webPage: page } }) } }, updateMask: { fieldPaths: [`items.${pid}.webPage`] }, currentDocument: { exists: true } },
  // a new version lets "Static OS - New product pages" start the next product that waits
  { transform: { document: `${base}/prices/_meta`, fieldTransforms: [{ fieldPath: 'version', increment: { integerValue: '1' } }, { fieldPath: 'at', setToServerValue: 'REQUEST_TIME' }] } }];
return [{ json: { writes, state: page.state } }];
