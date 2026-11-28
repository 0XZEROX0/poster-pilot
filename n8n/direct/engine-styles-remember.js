// Live in "Static OS - App engine" (qRX3fplFZLoSmgir), branch "Every 5 minutes (backgrounds)".
// "Remember backgrounds": saves what the folder looked like, so the next 5-minute look stops early when nothing changed.
const m = $getWorkflowStaticData('global');
m.bgSig = $('Add post renames').first().json.sig; m.bgAt = Date.now();
return [{ json: { ok: true, styles: $('Add post renames').first().json.names } }];
