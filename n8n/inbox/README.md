# Customer chats into Static OS (n8n "Static OS - Messages")

Brings Facebook Messenger and Instagram chats into the Inbox (`src/data/inbox.ts`, `src/components/InboxView.tsx`).
It only reads from Meta. Tags, notes and leads are kept in Static OS and never sent to Meta.

## How it works
- Meta calls the webhook when someone writes. `hook.js` takes only who wrote and the ad that brought them; the chat
  itself is read from Meta with our token, so a made-up call cannot put words in a chat.
- Every 5 minutes the 15 newest chats of each platform are checked, for calls that never arrived (the server was off).
- "Import the past week (manual)" reads the chat list back until it meets a chat older than a week. Older chats never
  come in, also not with the 5 minute check, until the customer writes again. Meta gives details of only the 20
  newest messages of a chat.
- `pack.js` drops chats that did not change (n8n's own memory), so a quiet check costs no database reads.
- `decide.js` adds the new messages to `inbox/{f|i}_{customer id}`. After 200 messages the oldest move to `inbox/{id}/old`.
- `remember.js` remembers only chats that were really saved; the others are done again by the next check.

## Good to know
- Meta tells which ad a chat came from only at the moment the customer writes from it, so imported chats have no ad.
- Links to photos, videos and voice messages are Meta's own and stop working after a while. Copies are not kept yet.
- The credential is "Meta Page Token", the same one that runs all posting (the user chose one token for both). A new
  token must keep every permission posting needs as well as the message ones.
- The webhook address and check word are kept in n8n only.

`node n8n/inbox/build.cjs <credential id>` prints the Workflow SDK code. Tests: `tests/inbox.test.ts`.

## WhatsApp (n8n "Static OS - WhatsApp")
Receives what Meta sends for the shop's number once it is connected through a provider while the phone app stays in use
("coexistence"): new messages (`messages`), our answers from the phone (`smb_message_echoes`), old chats
(`history`, up to 180 days, sent once) and the phone's contact names (`smb_app_state_sync`).
- `whatsapp.js` reads the call, `whatsapp-pack.js` and the shared `decide.js` add it to `inbox/w_{number}`.
- A WhatsApp message cannot be read again, so a refused save is tried again (`whatsapp-again.js`), then fails loudly.
- Old chats come from new to old; older messages than those already moved aside get their own page in `old`.
- Names go in `inboxNames/w_{number}` (engine only, no app access).
- Only the shop's numbers listed in `whatsapp.js` are taken. Another number stops the run and shows in System health.
- Not done: reactions, edits, deletes, groups. Photos are kept as a mark only (their Meta id is saved in `i`).

`node n8n/inbox/build-whatsapp.cjs` prints the Workflow SDK code.
