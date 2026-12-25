// "Which chats changed" Code node (WhatsApp): the chats to save now: all of them the first time, then only those that were
// refused. A chat without a name also looks up the name saved on the phone (inboxNames).
const { list, tries } = $input.first().json;
const names = list.filter(x => !x.who.name).map(x => x.doc.replace('/inbox/', '/inboxNames/'));
return [{ json: { list, tries: tries || 0, docs: [...list.map(x => x.doc), ...names] } }];
