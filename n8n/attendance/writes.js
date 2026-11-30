// "Plan the writes": first punch of the work day = clock in, last = clock out (when 10+ minutes later).
// A day HR fixed by hand (fixBy) is left alone. A clock-in or out from the phone that is earlier/later wins.
const plan = $('What changed').first().json;
const m = $('Match and pick documents').first().json;
const cfg = $('Settings').first().json;
const base = `projects/${cfg.projectId}/databases/(default)/documents`;
const raw = $input.first().json;
const list = Array.isArray(raw) ? raw : (raw.data || $input.all().map((i) => i.json));
const val = (v) => {
  if (!v || typeof v !== 'object') return undefined;
  if ('stringValue' in v) return v.stringValue;
  if ('integerValue' in v) return Number(v.integerValue);
  if ('doubleValue' in v) return v.doubleValue;
  if ('booleanValue' in v) return v.booleanValue;
  if ('timestampValue' in v) return Date.parse(v.timestampValue);
  if ('mapValue' in v) return Object.fromEntries(Object.entries(v.mapValue.fields || {}).map(([k, x]) => [k, val(x)]));
  if ('arrayValue' in v) return (v.arrayValue.values || []).map(val);
  return undefined;
};
const docs = {};
for (const r of list) if (r.found) docs[r.found.name.split('/documents/')[1]] = val({ mapValue: { fields: r.found.fields || {} } });
const ts = (ms) => ({ timestampValue: new Date(ms).toISOString() });
const str = (s) => ({ stringValue: String(s) });
const PUNCH = { mapValue: { fields: { lat: { doubleValue: 0 }, lng: { doubleValue: 0 }, acc: { doubleValue: 0 }, place: { integerValue: '0' }, dev: str(cfg.devName) } } };
const MIN_GAP = 10 * 60000;

const byDoc = new Map();
const sent = {};
for (const g of plan.groups) if (g.fresh) sent[`${g.dev}|${g.date}`] = `${g.first},${g.last}`;
let days = 0, skipped = 0;
// One person may have two device users (enrolled twice): their punches of a day count together.
const merged = new Map();
for (const g of m.groups) {
  const uid = m.map[g.dev].uid, k = `${uid}|${g.date}`;
  const x = merged.get(k);
  merged.set(k, x ? { ...x, first: Math.min(x.first, g.first), last: Math.max(x.last, g.last) } : { ...g, uid });
}
for (const g of merged.values()) {
  const who = { uid: g.uid };
  const month = g.date.slice(0, 7), dd = g.date.slice(8, 10);
  const id = `attendance/${who.uid}_${month}`;
  const day = ((docs[id] || {}).days || {})[dd] || {};
  if (day.fixBy) { skipped++; continue; }
  const inAt = day.in ? Math.min(day.in, g.first) : g.first;
  const devOut = g.last - g.first >= MIN_GAP ? g.last : 0;
  const outAt = Math.max(day.out || 0, devOut);
  const w = byDoc.get(id) || { fields: { uid: str(who.uid), month: str(month), days: { mapValue: { fields: {} } } }, mask: ['uid', 'month'] };
  const f = {};
  if (inAt !== day.in) { f.in = ts(inAt); f.inP = PUNCH; w.mask.push(`days.\`${dd}\`.in`, `days.\`${dd}\`.inP`); }
  if (outAt && outAt > inAt && outAt !== day.out) { f.out = ts(outAt); f.outP = PUNCH; w.mask.push(`days.\`${dd}\`.out`, `days.\`${dd}\`.outP`); }
  if (!Object.keys(f).length) continue;
  w.fields.days.mapValue.fields[dd] = { mapValue: { fields: f } };
  byDoc.set(id, w);
  days++;
}
const writes = [...byDoc.entries()].map(([id, w]) => ({ update: { name: `${base}/${id}`, fields: w.fields }, updateMask: { fieldPaths: w.mask } }));

// hr/device: the device's users, the sync status, and new name matches (only those keys, so a match changed in the app stays).
const now = Date.now();
const dev = { mask: ['users', 'sync'], fields: {
  users: { arrayValue: { values: plan.users.map((u) => ({ mapValue: { fields: { id: str(u.id), name: str(u.name), card: { booleanValue: u.card } } } })) } },
  sync: { mapValue: { fields: { at: ts(now), ok: { booleanValue: !plan.down }, err: str(plan.down ? plan.err : ''), lastPunch: plan.lastPunch ? ts(plan.lastPunch) : { nullValue: null }, clock: plan.clock ? ts(plan.clock) : { nullValue: null }, written: { integerValue: String(days) } } } },
} };
if (Object.keys(m.added || {}).length) {
  dev.fields.map = { mapValue: { fields: Object.fromEntries(Object.entries(m.added).map(([k, x]) => [k, { mapValue: { fields: { uid: str(x.uid), name: str(x.name), auto: { booleanValue: true } } } }])) } };
  for (const k of Object.keys(m.added)) dev.mask.push(`map.\`${k}\``);
}
writes.push({ update: { name: `${base}/hr/device`, fields: dev.fields }, updateMask: { fieldPaths: dev.mask } });
return [{ json: { writes, sent, days, skipped, docs: byDoc.size, matched: Object.keys(m.added || {}).length } }];
