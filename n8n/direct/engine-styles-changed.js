// Live in "Static OS - App engine" (qRX3fplFZLoSmgir), branch "Every 5 minutes (backgrounds)".
// "Backgrounds changed?": every 5 minutes the Backgrounds folder in Drive is listed (a Drive call, no database reads).
// It goes on only when an image was added, renamed or removed since the last sync, or once a day as a check.
const files = (($input.first().json.files) || []).filter(f => f && f.id && /^image\//.test(f.mimeType || '')).map(f => ({ id: f.id, name: String(f.name || '').trim() }));
if (!files.length) return []; // an empty answer is a Drive problem, never a reason to empty the style list
files.sort((a, b) => a.id.localeCompare(b.id));
const sig = JSON.stringify(files);
const mem = $getWorkflowStaticData('global');
if (mem.bgSig === sig && Date.now() - (mem.bgAt || 0) < 24 * 3600e3) return [];
return [{ json: { files, sig } }];
