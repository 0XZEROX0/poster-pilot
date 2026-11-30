// "Remember": only after the writes worked, so a failed run is tried again next time.
const S = $getWorkflowStaticData('global');
const plan = $('What changed').first().json;
const w = $('Plan the writes').first().json;
const res = $input.first().json || {};
const bad = (res.status || []).filter((s) => s && s.code);
if (res.error || bad.length) throw new Error(`Saving attendance failed: ${JSON.stringify(res.error || bad[0]).slice(0, 300)}`);
const now = Date.now();
if (plan.down) { S.toldDown = now; return [{ json: { down: true } }]; }
S.sent = { ...(S.sent || {}), ...w.sent };
// Forget days older than ~70 days.
const old = new Date(now - 70 * 86400000).toISOString().slice(0, 10);
for (const k of Object.keys(S.sent)) if (k.split('|')[1] < old) delete S.sent[k];
S.mapUid = $('Match and pick documents').first().json.mapUid;
S.usersKey = plan.usersKey; S.users = plan.users; S.lastPunch = plan.lastPunch; S.checked = now;
delete S.downSince; delete S.toldDown;
return [{ json: { days: w.days, docs: w.docs, matched: w.matched, skipped: w.skipped } }];
