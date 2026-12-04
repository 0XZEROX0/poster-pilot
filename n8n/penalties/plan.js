// "Plan penalties": judges each day (the app's own code), then builds the writes:
//  - each attendance month gets its new penalties appended (appendMissingElements: penalties HR changed meanwhile stay),
//  - hr/autopen remembers the last day judged, so a day is never judged twice,
//  - one line in the Activity page,
//  - each person with an account hears about their penalty or warning under the bell (tasks, app 'hr').
const cfg = $('Settings').first().json;
const w = $('Which days').first().json;
const base = `projects/${cfg.projectId}/databases/(default)/documents`;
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
const enc = (x) => {
  if (typeof x === 'string') return { stringValue: x };
  if (typeof x === 'boolean') return { booleanValue: x };
  if (typeof x === 'number') return Number.isInteger(x) ? { integerValue: String(x) } : { doubleValue: x };
  if (Array.isArray(x)) return { arrayValue: { values: x.map(enc) } };
  if (x && typeof x === 'object') return { mapValue: { fields: Object.fromEntries(Object.entries(x).filter(([, v]) => v !== undefined).map(([k, v]) => [k, enc(v)])) } };
  return { nullValue: null };
};
const raw = $input.all().map((i) => i.json);
const list = raw.length === 1 && Array.isArray(raw[0]) ? raw[0] : raw;
const months = {};
for (const r of list) if (r && r.found) months[r.found.name.split('/documents/')[1]] = val({ mapValue: { fields: r.found.fields || {} } });
const waiting = $('Read waiting days off').all().map((i) => i.json)
  .flatMap((r) => (Array.isArray(r) ? r : [r]))
  .filter((r) => r && r.document)
  .map((r) => val({ mapValue: { fields: r.document.fields || {} } }))
  .filter((l) => l && typeof l.uid === 'string' && typeof l.from === 'string' && typeof l.to === 'string')
  .map((l) => ({ uid: l.uid, from: l.from, to: l.to }));

const now = Date.now();
const out = AP.fromDocs({ today: w.today, now, penalties: w.penalties, settings: w.settings, shifts: w.shifts, autopen: w.autopen, months, waiting });
const { plan, shifts } = out;

const byDoc = new Map();
for (const a of plan.adds) {
  const id = `attendance/${a.uid}_${a.month}`;
  byDoc.set(id, [...(byDoc.get(id) || []), a]);
}
const writes = [];
for (const [id, adds] of byDoc) {
  const [, uid, month] = id.match(/^attendance\/(.+)_(\d{4}-\d{2})$/);
  const had = id in months;
  writes.push({
    update: { name: `${base}/${id}`, fields: had ? { uid: enc(uid), month: enc(month) } : { uid: enc(uid), month: enc(month), days: { mapValue: { fields: {} } } } },
    updateMask: { fieldPaths: had ? ['uid', 'month'] : ['uid', 'month', 'days'] },
    updateTransforms: [{ fieldPath: 'pens', appendMissingElements: { values: adds.map((a) => enc(a.pen)) } }],
    currentDocument: { exists: had },
  });
}
const nameOf = (uid) => (shifts[uid] && shifts[uid].name) || uid;
const text = (p) => (p.warn ? 'warning' : `${p.amount} ${p.unit}`);
const lines = plan.adds.map((a) => `${nameOf(a.uid)} ${a.pen.date}: ${a.pen.reason} (${text(a.pen)})`);
if (plan.dates.length) {
  writes.push({ update: { name: `${base}/hr/autopen`, fields: { last: enc(plan.last), at: enc(now), added: enc(plan.adds.length), people: enc(plan.people) } } });
  if (plan.adds.length) {
    const rid = () => Array.from({ length: 20 }, () => 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789'[Math.floor(Math.random() * 62)]).join('');
    const days = plan.dates.length === 1 ? plan.dates[0] : `${plan.dates[0]} to ${plan.dates[plan.dates.length - 1]}`;
    // The bell: one notification per penalty or warning, to its person (not to people without an account).
    for (const a of plan.adds) {
      if (shifts[a.uid] && shifts[a.uid].noAccount) continue;
      const p = a.pen;
      writes.push({ update: { name: `${base}/tasks/${rid()}`, fields: {
        app: enc('hr'), ref: enc(`${a.uid}_${a.month}`), title: enc(p.warn ? 'Warning' : 'Penalty'), note: enc(String(p.reason || '').slice(0, 1000)), due: enc(''),
        pen: enc({ amount: p.amount, unit: p.unit, warn: Boolean(p.warn), date: p.date, auto: true }),
        to: enc(a.uid), toName: enc(nameOf(a.uid).slice(0, 200)), from: enc('system'), fromName: enc('Automatic penalties'),
        at: { timestampValue: new Date(now).toISOString() }, read: enc(false), done: enc(false),
      } }, currentDocument: { exists: false } });
    }
    writes.push({ update: { name: `${base}/activity/${rid()}`, fields: {
      app: enc('hr'), act: enc('hr.auto_penalties'), what: enc(`${plan.adds.length} for ${days}`.slice(0, 300)), note: enc(lines.join('; ').slice(0, 1000)),
      by: enc('system'), byName: enc('Automatic penalties'), at: { timestampValue: new Date(now).toISOString() },
    } }, currentDocument: { exists: false } });
  }
}
const save = writes.length > 0 && !cfg.dryRun && !w.test;
return [{ json: { save, test: w.test, dryRun: cfg.dryRun, dates: plan.dates, people: plan.people, added: plan.adds.length, lines, waiting: waiting.length, writes } }];
