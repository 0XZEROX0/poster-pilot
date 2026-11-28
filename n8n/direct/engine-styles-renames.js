// Live in "Static OS - App engine" (qRX3fplFZLoSmgir), branch "Every 5 minutes (backgrounds)"; the node starts with lib.js's str/clean/dec/enc/fieldsOf/docOf/isNum.
// "Add post renames": posts not yet on Facebook whose style is a renamed background get the new name.
const plan = $('Plan styles').first().json;
const writes = plan.writes.slice();
const ZONES = new Set(['offer', 'design', 'fix', 'approved']);
const moved = [];
for (const it of $input.all()) {
  const d = it.json && it.json.document; if (!d) continue;
  const doc = docOf(d); const to = plan.renames[clean(doc.f.style)];
  if (!to || !ZONES.has(clean(doc.f.zone)) || clean(doc.f.fbPostId)) continue;
  writes.push({ update: { name: doc.name, fields: fieldsOf({ style: to }) }, updateMask: { fieldPaths: ['style'] }, currentDocument: { exists: true } });
  moved.push(doc.id);
}
return [{ json: { writes, movedPosts: moved, renames: plan.renames, names: plan.names, sig: plan.sig } }];
