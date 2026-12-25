// "Which chats changed" Code node: takes chats as Meta lists them (from a call, the 5 minute check, or the import) and
// keeps those that are new or changed since they were last saved. Nothing changed: the run ends here, no database read.
const PAGE = '242283423247894', IG = '17841412599288361', IG_NAME = 'static_egypt';
// Only chats with news from the past week come in: the user asked to stay well inside Meta's call limits.
const SINCE = Date.now() - 7 * 86400000;
const BASE = 'projects/poster-pilot-8d35e/databases/(default)/documents/inbox/';
const ran = n => { try { return $(n).isExecuted; } catch { return false; } };
const ads = {};
if (ran('Who wrote')) for (const i of $('Who wrote').all()) if (i.json.ad) ads[i.json.person] = i.json.ad;
const seen = $getWorkflowStaticData('global').seen || {};
const chats = new Map();
for (const i of $input.all()) for (const c of (i.json.data || [])) {
  const list = (c.participants && c.participants.data) || [];
  const isIg = list.some(p => p.id === IG || p.username === IG_NAME);
  if (!isIg && !list.some(p => p.id === PAGE)) continue;
  const who = list.find(p => ![PAGE, IG].includes(p.id) && !(isIg && p.username === IG_NAME));
  if (!who || !/^\d{5,30}$/.test(String(who.id))) continue;
  if (Date.parse(c.updated_time) < SINCE) continue;
  const ad = ads[who.id] || null;
  if (!ad && seen[c.id] === c.updated_time) continue;
  chats.set(c.id, { doc: `${BASE}${isIg ? 'i' : 'f'}_${who.id}`, platform: isIg ? 'instagram' : 'facebook', who, ad, conv: c });
}
if (!chats.size) return [];
const list = [...chats.values()];
return [{ json: { list, docs: list.map(x => x.doc) } }];
