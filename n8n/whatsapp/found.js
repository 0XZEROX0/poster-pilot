// "Post made?" Code node: Facebook makes the hidden post of an ad creative a few seconds to a minute after the creative.
// next: 'publish' (it is there), 'wait' (look again in 10 seconds, up to 9 times) or 'normal' (never came: the caller sends a
// normal photo post; nothing was public yet, so nothing can be posted twice).
const TRIES = 9;
const made = $('Make button post').first().json || {};
const seen = $input.first().json || {};
const id = String(seen.effective_object_story_id || '');
const creative = String(made.id || '');
if (/^\d+_\d+$/.test(id)) return [{ json: { next: 'publish', id, creative } }];
if (creative && $runIndex + 1 < TRIES) return [{ json: { next: 'wait', id: creative, creative } }];
return [{ json: { next: 'normal', id: '', creative } }];
