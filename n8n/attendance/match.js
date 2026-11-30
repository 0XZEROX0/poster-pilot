// "Match and pick documents": device users -> HR people (hr/device.map, set in the app; new ones matched by name here),
// then the attendance documents (one per person per month) the new punches touch.
const plan = $('What changed').first().json;
const list = $('Read matches and shifts').all().map((i) => i.json);
const cfg = $('Settings').first().json;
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
const found = {};
for (const r of list) if (r.found) found[r.found.name.split('/documents/')[1]] = val({ mapValue: { fields: r.found.fields || {} } });
const device = found['hr/device'] || {};
const S = $getWorkflowStaticData('global');
// Candidates: everyone with shifts in HR first, then the app's members (cached for a day).
const fresh = $input.first().json;
if (Array.isArray(fresh.documents)) {
  S.members = fresh.documents.map((d) => ({ uid: d.name.split('/').pop(), name: String(val(d.fields?.name) || String(val(d.fields?.email) || '').split('@')[0]).slice(0, 200) })).filter((x) => x.name);
  S.membersAt = Date.now();
}
const shiftPeople = Object.entries((found['hr/shifts'] || {}).people || {}).map(([uid, p]) => ({ uid, name: String(p?.name || '') }));
const people = [...shiftPeople, ...(S.members || []).filter((x) => !shiftPeople.some((p) => p.uid === x.uid))];
const map = { ...(device.map || {}) };

// Names: lower case, Arabic and Latin letters only, and "Youssef"/"Yousef", "Nour"/"Noor" read the same way.
const norm = (s) => String(s || '').toLowerCase().normalize('NFKD').replace(/[\u064B-\u065F]/g, '').replace(/[^a-z\u0600-\u06FF ]+/g, ' ')
  .replace(/ou|oo/g, 'u').replace(/ss/g, 's').replace(/ee/g, 'i').replace(/y/g, 'i').replace(/\s+/g, ' ').trim();
const taken = new Set(Object.values(map).map((m) => m && m.uid).filter(Boolean));
const added = {};
// The busiest device users pick first: someone enrolled twice ("Fady Ramy" once, then "fadyabc") gets the one they use.
const busy = {};
for (const g of plan.groups) busy[g.dev] = (busy[g.dev] || 0) + g.n;
for (const u of [...plan.users].sort((a, b) => (busy[b.id] || 0) - (busy[a.id] || 0))) {
  if (map[u.id] || !u.name) continue;
  const d = norm(u.name).split(' ');
  // Every word of the device name starts a word of the person's name, in order; the best is the one with fewest extra words.
  const fits = people.filter((p) => !taken.has(p.uid)).map((p) => {
    const w = norm(p.name).split(' ');
    let i = 0;
    // A word fits when it is the same, starts the other (3+ letters), or the device word starts with it ("fadyabc" -> "Fady", 4+ letters).
    for (const part of d) { while (i < w.length && !(w[i] === part || (part.length >= 3 && w[i].startsWith(part)) || (w[i].length >= 4 && part.startsWith(w[i])))) i++; if (i >= w.length) return null; i++; }
    return { p, extra: w.length - d.length, exact: w[0] === d[0] };
  }).filter(Boolean).sort((a, b) => a.extra - b.extra);
  // Only a sure match: one candidate, or one clearly closer than the rest.
  if (fits.length === 1 || (fits.length > 1 && fits[0].extra < fits[1].extra && d.length > 1)) {
    const m = { uid: fits[0].p.uid, name: fits[0].p.name.slice(0, 200), auto: true };
    map[u.id] = m; added[u.id] = m; taken.add(m.uid);
    continue;
  }
  // Enrolled twice under the same full name: both device users are the same person.
  const same = d.length > 1 && people.find((p) => norm(p.name) === d.join(' '));
  if (same) { const m = { uid: same.uid, name: same.name.slice(0, 200), auto: true }; map[u.id] = m; added[u.id] = m; }
}
const monthOf = (date) => date.slice(0, 7);
// New punches, and every punch of someone whose match is new or changed since the last run (so their month fills in).
const before = S.mapUid || {};
const groups = plan.groups.filter((g) => map[g.dev] && map[g.dev].uid && (g.fresh || before[g.dev] !== map[g.dev].uid));
const ids = [...new Set(groups.map((g) => `attendance/${map[g.dev].uid}_${monthOf(g.date)}`))];
// One read at least (the batch needs a document): hr/device again when there is nothing to write.
const names = (ids.length ? ids : ['hr/device']).map((x) => `${base}/${x}`);
const mapUid = Object.fromEntries(Object.entries(map).filter(([, x]) => x && x.uid).map(([k, x]) => [k, x.uid]));
return [{ json: { map, mapUid, added, groups, names, people: people.length } }];
