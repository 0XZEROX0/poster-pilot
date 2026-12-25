// "Refused chats" Code node: two calls about one chat can arrive together, then the second save is refused. WhatsApp does
// not send a message twice, so a refused chat is done again, up to 8 times. After that the run fails where we see it.
const saved = $input.all();
const plan = $('Add the new messages').all();
const { list, tries } = $('Which chats changed').first().json;
const left = list.filter((x, i) => !plan[i].json.skip && !(saved[i] && saved[i].json && Array.isArray(saved[i].json.writeResults)));
if (!left.length) return [];
if (tries >= 8) throw new Error(`${left.length} WhatsApp chats could not be saved: ${JSON.stringify((saved.find(s => s.json && s.json.error) || { json: {} }).json.error || '').slice(0, 300)}`);
return [{ json: { list: left, tries: tries + 1 } }];
