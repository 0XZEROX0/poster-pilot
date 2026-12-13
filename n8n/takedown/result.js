// "Result" Code node (runs once for each post): what Facebook and Instagram answered, saved on the post.
// - Facebook: removed, or already gone ("does not exist"), or the error.
// - Instagram: removed, already gone, not posted there (nothing to remove), or the error.
// BACK TO APPROVED (asked 2026-12-13): once Facebook no longer has the post, it goes back to the approved posts with
// no time, so it can be given a new time or deleted: Facebook status, post id, Post date/time, Scheduled for and the
// scheduler's notes (ex) are emptied, takeDown is cleared (takeDownNote keeps what happened) and the queues are worked
// out again. A comment that went out with the post is forgotten (it went with the post) and waits for the new time.
// If Instagram could not be removed, its IG status is kept, so the Instagram part never posts it a second time; the
// note says it is still on Instagram. If Facebook could not be removed, nothing else changes: takeDown 'failed', the
// post stays published and the delete can be asked again.
const PROJECT = 'poster-pilot-8d35e';
const p = $('One post each').item.json;
const fbAns = $('Delete Facebook post').item.json || {};
const igAns = $json.noIg ? null : ($json || {});
const when = $now.setZone('Africa/Cairo').toFormat('yyyy-MM-dd HH:mm');
const errText = a => {
  const e = a && a.error;
  if (!e) return '';
  const raw = typeof e === 'string' ? e : [e.message, e.description, e.error ? JSON.stringify(e.error) : ''].filter(Boolean).join(' ');
  // Facebook's own words, when the answer carries them: "(#10) Application does not have permission for this action".
  const m = raw.match(/"message"\s*:\s*"((?:[^"\\]|\\.)+)"/);
  return (m ? m[1] : raw).replace(/\s+/g, ' ').slice(0, 300);
};
// Facebook answers a post that is already deleted with "Unsupported delete request. Object with ID '...' does not exist,
// cannot be loaded due to missing permissions, or does not support this operation": that counts as gone too.
const gone = t => (/does not exist|cannot be loaded|unsupported delete request|nonexisting/i.test(t) && !/permission/i.test(t)) || /unsupported delete request.*does not exist/i.test(t);
const noRight = t => /\(#10\)|\(#200\)|\(#3\)|permission|not authorized|instagram_manage_contents/i.test(t);
const outcome = (ans, has) => {
  if (!has) return { ok: true, state: 'none' };
  const t = errText(ans);
  if (!t && (ans.success === true || ans.success === 'true')) return { ok: true, state: 'removed' };
  if (!t) return { ok: false, state: 'error', text: 'no answer' };
  if (gone(t)) return { ok: true, state: 'gone' };
  return { ok: false, state: noRight(t) ? 'denied' : 'error', text: t };
};
const fb = outcome(fbAns, !!p.fbPostId);
const ig = outcome(igAns, !!p.igId);
const notes = [];
const logs = [];
if (fb.state === 'removed' || fb.state === 'gone') { notes.push('Facebook: removed'); logs.push(['fb.removed', fb.state === 'gone' ? 'It was already gone' : '']); }
else if (fb.state === 'none') notes.push('Facebook: no post id, nothing removed');
else { notes.push('Facebook: not removed (' + (fb.state === 'denied' ? 'not allowed: ' : '') + fb.text + ')'); logs.push(['takedown.error', 'Facebook: ' + fb.text]); }
let igStatus = null;
if (ig.state === 'removed' || ig.state === 'gone') { notes.push('Instagram: removed'); igStatus = 'Removed from Instagram ' + when + ' (' + p.igId + ')'; logs.push(['ig.removed', ig.state === 'gone' ? 'It was already gone' : '']); }
else if (ig.state === 'none') {
  notes.push('Instagram: it was not posted there');
  // Not on Instagram (yet): make sure the Instagram part never posts it now.
  if (!p.igStatus) igStatus = 'Not posted - removed from Facebook first';
} else {
  notes.push('Instagram: not removed (' + (ig.state === 'denied' ? 'the Meta token is missing the instagram_manage_contents permission: ' : '') + ig.text + ')');
  logs.push(['takedown.error', 'Instagram: ' + ig.text]);
}
const ok = fb.ok && ig.ok;
const fbGone = fb.state === 'removed' || fb.state === 'gone' || fb.state === 'none';
const igKept = !(ig.state === 'removed' || ig.state === 'gone' || ig.state === 'none');
let fields, mask;
if (!fbGone) {
  fields = {
    takeDown: { stringValue: 'failed' },
    takeDownNote: { stringValue: notes.join('. ') + '. ' + when },
    q: { arrayValue: { values: p.q.filter(x => !['ig', 'status', 'story'].includes(x)).map(x => ({ stringValue: x })) } },
  };
  mask = ['takeDown', 'takeDownNote', 'q'];
  if (igStatus !== null) { fields.igStatus = { stringValue: igStatus }; mask.push('igStatus'); }
} else {
  const igLeft = igKept ? p.igStatus : '';
  const back = 'Back with the approved posts, with no time' + (igKept ? '. It is still on Instagram: delete it in the Instagram app' : '');
  // The queues, the same rule as the store (queuesOf) for a Done post with no time.
  const igPub = /^(published|posted)/i.test(igLeft);
  const q = [];
  if (p.kind) { /* text, photo and video posts have work only once they get a time again */ }
  else {
    if (p.poster) q.push('queue');
    if (/^Posted/.test(igLeft)) q.push('status');
    if (p.hasItems) q.push('caption');
    if (p.poster && !igPub) q.push('changes');
    if (igPub && p.q.includes('move')) q.push('move');
  }
  const S = v => ({ stringValue: v });
  fields = {
    takeDown: S(''),
    takeDownNote: S(notes.join('. ') + '. ' + back + '. ' + when),
    fbStatus: S(p.kind ? '' : 'Waiting for Post date and Post time'),
    fbPostId: S(''), scheduledFor: S(''), postDate: S(''), postTime: S(''), postNow: S(''),
    feedback: S('Done'),
    igStatus: S(igLeft),
    zone: S('approved'),
    q: { arrayValue: { values: q.map(S) } },
  };
  mask = Object.keys(fields);
  // Paths in the mask that are not in fields are removed from the post: the scheduler's notes about the old post.
  mask.push('ex.key', 'ex.fbPhotoId', 'ex.scheduledPrice', 'ex.scheduledImage', 'ex.rescheduleSlot', 'ex.autoReschedule', 'ex.igContainer', 'ex.igMadeAt', 'ex.igTries');
  // The first comment went with the post: forget its ids, it waits for the new time (a new time asks for it again).
  mask.push('commentId', 'commentIgId', 'commentSent', 'commentIgSent', 'commentNote', 'commentDue', 'photoCommentIds', 'photoCommentSent');
  if (p.comment) { fields.commentState = S('waiting'); mask.push('commentState'); }
  logs.push(['takedown.back', back]);
}
const abc = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
const rid = () => { let s = ''; for (let i = 0; i < 20; i++) s += abc[Math.floor(Math.random() * abc.length)]; return s; };
const at = new Date().toISOString();
const writes = [{ update: { name: p.name, fields }, updateMask: { fieldPaths: mask } }];
for (const [act, note] of logs) {
  const lf = { postId: { stringValue: p.id }, by: { stringValue: 'system' }, byName: { stringValue: '' }, act: { stringValue: act }, at: { timestampValue: at } };
  if (note) lf.note = { stringValue: note.slice(0, 1000) };
  if (p.title) lf.title = { stringValue: p.title };
  writes.push({ update: { name: 'projects/' + PROJECT + '/databases/(default)/documents/log/' + rid(), fields: lf }, currentDocument: { exists: false } });
}
return { json: { id: p.id, ok, back: fbGone, fb: fb.state, ig: ig.state, note: notes.join('. '), writes } };
