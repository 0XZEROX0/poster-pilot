// "Decide leads" Code node: turns what changed on the website into writes on checkoutLeads/{id} (src/data/leads.ts).
// - someone new left the checkout: a new lead
// - someone with an open lead came back and left again: a line in its log, and the newest basket
// - someone we gave up on came back: the lead opens again
// - someone ordered after all: the lead is marked bought
// A lead someone deleted in the app stays deleted. Every write needs the document unchanged since it was read; one
// that was changed meanwhile is refused and tried again on the next run.
const dv = v => { if (!v || typeof v !== 'object') return null; if ('stringValue' in v) return v.stringValue; if ('booleanValue' in v) return v.booleanValue; if ('integerValue' in v) return Number(v.integerValue); if ('doubleValue' in v) return Number(v.doubleValue); if ('timestampValue' in v) return Date.parse(v.timestampValue); if ('mapValue' in v) { const o = {}; const f = (v.mapValue && v.mapValue.fields) || {}; for (const k of Object.keys(f)) o[k] = dv(f[k]); return o; } if ('arrayValue' in v) return ((v.arrayValue && v.arrayValue.values) || []).map(dv); return null; };
const ev = v => { if (v === null || v === undefined) return { nullValue: null }; if (v instanceof Time) return { timestampValue: new Date(v.ms).toISOString() }; if (typeof v === 'string') return { stringValue: v }; if (typeof v === 'boolean') return { booleanValue: v }; if (typeof v === 'number') return Number.isInteger(v) ? { integerValue: String(v) } : { doubleValue: v }; if (Array.isArray(v)) return { arrayValue: { values: v.map(ev) } }; const fields = {}; for (const k of Object.keys(v)) if (v[k] !== undefined) fields[k] = ev(v[k]); return { mapValue: { fields } }; };
class Time { constructor(ms) { this.ms = ms; } }
const BY = 'website-checkout', BY_NAME = 'Website checkout';
const now = Date.now();
const cut = (s, n) => String(s === null || s === undefined ? '' : s).trim().slice(0, n);
const { hash, jobs } = $('What changed').first().json;
const have = new Map();
for (const i of $input.all()) if (i.json && i.json.found) {
  const f = i.json.found;
  have.set(f.name, { data: dv({ mapValue: { fields: f.fields || {} } }), updateTime: f.updateTime });
}
const BASE = 'projects/poster-pilot-8d35e/databases/(default)/documents/checkoutLeads/';
const lead = new Map(); // id -> { data, updateTime?, isNew, touched:Set }
const get = id => {
  if (!lead.has(id)) { const d = have.get(BASE + id); lead.set(id, d ? { data: d.data, updateTime: d.updateTime, isNew: false, touched: new Set() } : null); }
  return lead.get(id);
};
const put = (l, patch) => { Object.assign(l.data, patch); Object.keys(patch).forEach(k => l.touched.add(k)); };
// "MSI RTX 5060 × 1\nCorsair CX650 × 2" -> "MSI RTX 5060 + 1 more"
const productOf = cart => {
  const lines = String(cart || '').split('\n').map(x => x.trim()).filter(Boolean);
  if (!lines.length) return '';
  const more = lines.length > 1 ? ` + ${lines.length - 1} more` : '';
  return cut(lines[0].replace(/ × 1$/, ''), 300 - more.length) + more;
};
const step = (at, kind, note, status) => ({ at, by: BY, byName: BY_NAME, kind, note: cut(note, 1000), ...(status ? { status } : {}) });
const seenAt = r => Date.parse(String(r.last_seen).replace(' ', 'T') + 'Z') || now;
const cairoDay = ms => new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Cairo', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(ms));
const webPart = r => ({ email: cut(r.email, 200), address: cut(r.address, 2000), cart: cut(r.items, 2000), total: Math.round((Number(r.total) || 0) * 100) / 100, delivery: cut(r.method, 200) });

const remember = [];
for (const j of jobs) {
  let id = j.leadId;
  let l = get(id);
  if (j.kind === 'ordered') {
    if (l && l.data.status !== 'won') {
      put(l, { status: 'won', closed: true, nextOn: '', orderId: j.orderId, steps: [...(l.data.steps || []), step(now, 'status', `Ordered on the website, order #${j.orderId}.`, 'won')] });
    }
  } else {
    const at = seenAt(j.row), part = webPart(j.row);
    if (j.own && (!l || l.data.status === 'won')) {
      // Deleted in the app, or already bought: nothing to follow up on this visit.
    } else if (l && l.data.status !== 'won') {
      const back = `Came back to the checkout and left again.${part.cart ? ` Basket: ${part.cart.replace(/\n/g, ', ')}` : ''}`;
      const reopen = l.data.closed;
      put(l, {
        ...part,
        // A product someone typed in the app stays.
        ...(l.data.product === productOf(l.data.cart) ? { product: productOf(part.cart) } : {}),
        ...(reopen ? { status: 'new', closed: false } : {}),
        steps: [...(l.data.steps || []), reopen ? step(at, 'status', back, 'new') : step(at, 'note', back)],
      });
    } else {
      id = `C${j.rowId}`;
      l = get(id);
      if (!l) {
        const told = Number(j.row.followed_up) === 1;
        const steps = [step(at, 'added', 'Filled in the checkout and left without ordering.')];
        if (told) steps.push(step(at + 1, 'status', 'Marked followed up on the website.', 'talking'));
        l = { isNew: true, touched: new Set(), data: {
          name: cut(j.row.name, 120), phone: cut(j.row.phone, 40), username: '', chatUrl: '', platform: 'website', seller: '', sellerId: '', category: '',
          product: productOf(part.cart), productId: '', date: cairoDay(at), status: told ? 'talking' : 'new', nextOn: '', notes: '', closed: false,
          createdAt: new Time(at), createdBy: BY, createdByName: BY_NAME, steps, ...part, orderId: 0,
        } };
        lead.set(id, l);
      }
    }
  }
  remember.push({ rowId: j.rowId, sig: j.sig, leadId: id, person: j.person });
}
const writes = [], wrote = [];
for (const [id, l] of lead) {
  if (!l || (!l.isNew && !l.touched.size)) continue;
  const keys = l.isNew ? Object.keys(l.data) : [...l.touched];
  const fields = {};
  for (const k of keys) fields[k] = ev(l.data[k]);
  fields.updatedAt = ev(new Time(now));
  writes.push({ update: { name: BASE + id, fields }, ...(l.isNew ? {} : { updateMask: { fieldPaths: [...keys, 'updatedAt'] } }), currentDocument: l.isNew ? { exists: false } : { updateTime: l.updateTime } });
  wrote.push(id);
}
return [{ json: { hash, writes, wrote, remember, save: writes.length > 0 } }];
