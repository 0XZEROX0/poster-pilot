// "What changed": the device's users and punches (from the bridge) against what this workflow last saved.
// A punch belongs to the work day it starts: before 05:00 Cairo it is the night before.
const S = $getWorkflowStaticData('global');
const cfg = $('Settings').first().json;
const res = $input.first().json || {};
const now = Date.now();
const fmt = new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Cairo', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
const cairo = (ms) => { const p = Object.fromEntries(fmt.formatToParts(new Date(ms)).map((x) => [x.type, x.value])); return { date: `${p.year}-${p.month}-${p.day}`, hour: Number(p.hour) }; };
const addDays = (date, n) => new Date(Date.parse(`${date}T12:00:00Z`) + n * 86400000).toISOString().slice(0, 10);
const workDay = (ms) => { const c = cairo(ms); return c.hour < cfg.dayStartsAt ? addDays(c.date, -1) : c.date; };

if (!Array.isArray(res.punches) || !Array.isArray(res.users)) {
  // The bridge or the device did not answer: say so in the app at most once an hour.
  const err = String(res.error?.message || res.error || res.message || 'no answer from the device').slice(0, 300);
  const tell = !S.downSince || now - (S.toldDown || 0) > 3600000;
  if (!S.downSince) S.downSince = now;
  return tell ? [{ json: { work: true, down: true, err, users: S.users || [], groups: [], since: S.downSince } }] : [];
}
const users = res.users.map((u) => ({ id: String(u.id), name: String(u.name || '').slice(0, 80), card: Boolean(u.card) }));
const usersKey = JSON.stringify(users);
// Every punch since the start of last month (or the backfill date), grouped by device user and work day.
const groups = new Map();
for (const p of res.punches) {
  const date = workDay(p.ms);
  if (date < cfg.backfillFrom) continue;
  const k = `${p.id}|${date}`;
  const g = groups.get(k) || { dev: String(p.id), date, first: p.ms, last: p.ms, n: 0 };
  g.first = Math.min(g.first, p.ms); g.last = Math.max(g.last, p.ms); g.n++;
  groups.set(k, g);
}
const sent = S.sent || {};
for (const g of groups.values()) g.fresh = sent[`${g.dev}|${g.date}`] !== `${g.first},${g.last}`;
const fresh = [...groups.values()].filter((g) => g.fresh);
const lastPunch = res.punches.length ? res.punches[res.punches.length - 1].ms : (S.lastPunch || 0);
// Also look again every 15 minutes (a match changed in the app, or someone was added to HR) and when the users change.
const due = now - (S.checked || 0) > 15 * 60000;
const work = fresh.length > 0 || usersKey !== S.usersKey || due || Boolean(S.downSince);
if (!work) return [];
// The app's members (for matching names) are read at most once a day, and only while a device user has no match.
const needMembers = !S.membersAt || now - S.membersAt > 86400000;
return [{ json: { work: true, down: false, needMembers, users, usersKey, groups: [...groups.values()], fresh: fresh.length, all: groups.size, lastPunch, clock: res.time || 0 } }];
