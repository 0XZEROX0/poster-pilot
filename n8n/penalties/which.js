// "Which days": reads the rules, shifts and the last judged day, and lists the attendance months to read.
// Stops (go: false) when automatic penalties are off or every day up to yesterday is already judged.
// Plain code (no bundle, to keep the node small); the same days and months as monthsToRead in src/data/autopen.ts,
// which tests/autopen-n8n.test.ts checks.
const cfg = $('Settings').first().json;
const base = `projects/${cfg.projectId}/databases/(default)/documents`;
const raw = $input.all().map((i) => i.json);
const list = raw.length === 1 && Array.isArray(raw[0]) ? raw[0] : raw;
const val = (v) => {
  if (!v || typeof v !== 'object') return undefined;
  if ('stringValue' in v) return v.stringValue;
  if ('integerValue' in v) return Number(v.integerValue);
  if ('doubleValue' in v) return v.doubleValue;
  if ('booleanValue' in v) return v.booleanValue;
  if ('timestampValue' in v) return Date.parse(v.timestampValue);
  if ('nullValue' in v) return null;
  if ('mapValue' in v) return Object.fromEntries(Object.entries(v.mapValue.fields || {}).map(([k, x]) => [k, val(x)]));
  if ('arrayValue' in v) return (v.arrayValue.values || []).map(val);
  return undefined;
};
const docs = {};
for (const r of list) if (r && r.found) docs[r.found.name.split('/documents/')[1]] = val({ mapValue: { fields: r.found.fields || {} } });
const part = (t) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Cairo', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(new Date()).find((x) => x.type === t).value;
const today = `${part('year')}-${part('month')}-${part('day')}`;
const addDays = (d, n) => { const x = new Date(`${d}T12:00:00Z`); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };
const penalties = docs['hr/penalties'] || {};
// A test run (Settings > testFrom): judged as if switched on from that day, nothing remembered, nothing saved.
const test = /^\d{4}-\d{2}-\d{2}$/.test(String(cfg.testFrom || ''));
if (test) penalties.auto = { ...(penalties.auto || {}), on: true, from: cfg.testFrom };
const auto = penalties.auto || {};
const on = auto.on === true && /^\d{4}-\d{2}-\d{2}$/.test(String(auto.from || ''));
const autopen = test ? {} : (docs['hr/autopen'] || {});
const last = typeof autopen.last === 'string' ? autopen.last : '';
const window = Number.isFinite(penalties.window) ? Math.min(730, Math.max(30, Math.round(penalties.window))) : 180;
// The days to judge: from the start day, after the last judged day, up to yesterday, at most 7 days back.
let start = addDays(today, -7);
if (on && auto.from > start) start = auto.from;
if (last && addDays(last, 1) > start) start = addDays(last, 1);
const end = addDays(today, -1);
const days = on && start <= end ? Math.round((Date.parse(end) - Date.parse(start)) / 86400000) + 1 : 0;
// Every month the repeat window touches (penalties repeat across months), for everyone with shifts not left out.
const months = [];
if (days) for (let m = end.slice(0, 7), first = addDays(end, -(window + days)).slice(0, 7); m >= first && months.length < 26;) {
  months.push(m);
  const [y, mo] = m.split('-').map(Number);
  m = mo === 1 ? `${y - 1}-12` : `${y}-${String(mo - 1).padStart(2, '0')}`;
}
const skip = Array.isArray(auto.skip) ? auto.skip : [];
const uids = Object.keys((docs['hr/shifts'] || {}).people || {}).filter((u) => !skip.includes(u));
const names = uids.flatMap((u) => months.map((m) => `attendance/${u}_${m}`));
return [{ json: {
  go: names.length > 0, test, today, on, from: auto.from || '', last, days,
  names: names.map((n) => `${base}/${n}`),
  penalties, settings: docs['hr/settings'] || {}, shifts: docs['hr/shifts'] || {}, autopen,
} }];
