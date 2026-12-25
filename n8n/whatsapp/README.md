# WhatsApp button on Facebook posts

Asked for on 2026-12-25: a post with one picture and, under it, a bar with a WhatsApp button that opens a chat with the shop.

## What Facebook allows (tested on the Page on 2026-12-25)

- A normal photo post (`/feed` with `attached_media`) loses the button without an error.
- An ad creative (`act_791250320077160/adcreatives`, link `https://api.whatsapp.com/send`, `call_to_action` `WHATSAPP_MESSAGE`)
  makes a hidden post with the button. `POST /{post id}` with `is_published: true` publishes it and the button stays.
  No ad is made and nothing is spent. The Page token needs `ads_management` and `pages_manage_ads`.
- The hidden post appears a few seconds to a minute after the creative.
- Such a post cannot be on Facebook's schedule ("You only set a scheduled publish time on an unpublished post").

## How it works

- App: check box "WhatsApp button" in the post editor (`waButton: 'yes'`), permission `schedule.whatsapp`. Posters and posts with
  one photo only.
- The post never goes on Facebook's schedule. It gets the status `Waiting to post at 2026-12-27 17:00 from the app`. A
  timer runs the queue again 25 minutes before its time (`timers.js`; the queue alone runs only once an hour), where it gets the
  same timer as other late posts (../attime), and it goes out at its minute through the Post now path. The photo posts workflow
  runs every 5 minutes and needs no early timer.
  Ticking the box on a post Facebook already holds takes it off the schedule first.
- At its time the scheduler (`Oa5WOuoSdrNquHHe`) or the photo posts workflow (`loraXApCLeMZ2aP8`) calls
  **Static OS - WhatsApp button post** (`et1cAebZGxVIAUFY`): `found.js`, `result.js`.
- If Facebook does not make the button post, and nothing is public, a normal photo post goes out and `ex.waSent` is `refused` (the
  editor says so). If it is not clear whether the post went out, nothing more is posted and the post shows an error.
- The hidden photo is still uploaded first: Instagram takes its picture from it.

`ops.cjs` prints the update_workflow operations. The Posts store (`e0uQUJm6ImAuoEfV`) has two small steps for it: `store-read.js`
(column `WhatsApp button`) and `store-write.js` (column `WhatsApp sent`, saved as `ex.waSent`); photo posts
use `custom-write.js` for the same.
