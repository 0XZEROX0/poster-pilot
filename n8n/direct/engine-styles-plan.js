// Live in "Static OS - App engine" (qRX3fplFZLoSmgir), branch "Every 5 minutes (backgrounds)"; the node starts with lib.js's str/clean/dec/enc/fieldsOf/docOf/isNum.
// "Plan styles": the style names the app shows = the image names in the Backgrounds folder, without .png/.jpg.
// Any image counts, with or without an extension in its name. File ids are kept too, so a renamed image is
// recognised: open posts that still use the old name move to the new name.
const DB = 'projects/poster-pilot-8d35e/databases/(default)/documents';
const { files, sig } = $('Backgrounds changed?').first().json;
const nameOf = n => clean(n).replace(/\.(png|jpe?g|webp|gif)$/i, '').replace(/\s+/g, ' ').trim();
const now = files.map(f => ({ id: f.id, name: nameOf(f.name) })).filter(f => f.name);
const names = [...new Set(now.map(f => f.name))].sort((a, b) => a.localeCompare(b));
const found = $input.first().json.found;
const got = found ? docOf(found).f : {};
const oldFiles = (Array.isArray(got.files) ? got.files : []).filter(f => f && f.id);
const oldNames = Array.isArray(got.names) ? got.names : [];
const renames = {};
for (const o of oldFiles) { const n = now.find(f => f.id === o.id); if (n && n.name !== o.name && !names.includes(o.name)) renames[o.name] = n.name; }
// One time: until 2026-11-28 the list kept names only, and that day "Static" was renamed to "Static Dark" in Drive.
if (!oldFiles.length) { const LEGACY = { 'Static': 'Static Dark' }; for (const [a, b] of Object.entries(LEGACY)) if (!names.includes(a) && names.includes(b)) renames[a] = b; }
const writes = [];
const same = JSON.stringify(names) === JSON.stringify(oldNames) && JSON.stringify(now) === JSON.stringify(oldFiles.map(f => ({ id: f.id, name: f.name })));
if (names.length && !same) writes.push({ update: { name: DB + '/catalog/styles', fields: fieldsOf({ names, files: now, updated: Date.now() }) } });
const olds = Object.keys(renames);
return [{ json: { writes, renames, olds: olds.length ? olds.slice(0, 30) : ['(none)'], sig, names } }];
