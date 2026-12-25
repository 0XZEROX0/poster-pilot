// "Chats without a name" Code node: chats that were saved before the phone's contacts arrived get their name now.
const names = Object.assign({}, ...$('Names from the phone').all().map(i => i.json.names));
const writes = [];
for (const i of $input.all()) {
  const d = i.json && i.json.found;
  if (!d) continue;
  const name = names[d.name.split('/inbox/w_')[1]];
  if (name && !(d.fields && d.fields.name && d.fields.name.stringValue)) writes.push({ update: { name: d.name, fields: { name: { stringValue: name } } }, updateMask: { fieldPaths: ['name'] }, currentDocument: { exists: true } });
}
const out = [];
for (let i = 0; i < writes.length; i += 400) out.push({ json: { writes: writes.slice(i, i + 400) } });
return out;
