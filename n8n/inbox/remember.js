// "Remember" Code node: which chats are saved, and up to when, so the next check skips them. A chat that could not be
// saved is not remembered, so it is done again. Keeps the 500 newest chats.
const store = $getWorkflowStaticData('global');
const seen = store.seen || {};
const saved = $input.all();
$('Add the new messages').all().forEach((x, i) => {
  const r = saved[i] && saved[i].json;
  if (x.json.skip || (r && Array.isArray(r.writeResults))) seen[x.json.convId] = x.json.updated;
});
store.seen = Object.fromEntries(Object.entries(seen).sort((a, b) => Date.parse(b[1]) - Date.parse(a[1])).slice(0, 500));
return [{ json: { chats: saved.length, saved: saved.filter(i => i.json && i.json.writeResults).length } }];
