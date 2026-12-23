// "Save" Code node of "Static OS - First comment": what Facebook and Instagram answered, saved on each post, and when to
// look again (commentDue). commentState ends 'done', 'waiting' (the post or its Instagram post is not out yet), 'failed'
// (see commentNote) or '' (the comment was taken away). A refusal for want of permission is tried again every hour for
// 3 days, so a new Meta token is picked up by itself.
const PROJECT = 'poster-pilot-8d35e';
const now = Date.now();
const MIN = 60 * 1000, HOUR = 60 * MIN;
const when = $now.setZone('Africa/Cairo').toFormat('yyyy-MM-dd HH:mm');
const errText = a => {
  const e = a && a.error;
  if (!e) return '';
  const raw = typeof e === 'string' ? e : [e.message, e.description, e.error ? JSON.stringify(e.error) : ''].filter(Boolean).join(' ');
  const m = raw.match(/"message"\s*:\s*"((?:[^"\\]|\\.)+)"/);
  return (m ? m[1] : raw).replace(/\s+/g, ' ').slice(0, 300);
};
const gone = t => /does not exist|cannot be loaded|unsupported (delete|post) request|nonexisting/i.test(t) && !/permission/i.test(t);
const noRight = t => /\(#10\)|\(#200\)|\(#3\)|permission|not authorized/i.test(t);
// Group the answers by post.
const byPost = new Map();
$input.all().forEach((it, i) => {
  const c = $('Calls').itemMatching(i).json;
  if (!byPost.has(c.id)) byPost.set(c.id, { plan: c.plan, answers: [] });
  byPost.get(c.id).answers.push({ kind: c.kind, ans: it.json || {}, c });
});
const abc = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
const rid = () => { let s = ''; for (let i = 0; i < 20; i++) s += abc[Math.floor(Math.random() * abc.length)]; return s; };
const at = new Date().toISOString();
const writes = [];
const report = [];
let publish = false;
for (const { plan: p, answers } of byPost.values()) {
  const v = { commentId: p.commentId, commentIgId: p.commentIgId, commentSent: p.sent, commentIgSent: p.igSent, pIds: { ...(p.photoIds || {}) }, pSent: { ...(p.photoSent || {}) } };
  const photoNo = media => (p.mediaOrder || []).indexOf(media) + 1;
  let photosPosted = 0;
  const notes = [];
  const logs = [];
  let state = p.state, due = null, denied = false, failed = false, retrySoon = false;
  for (const { kind, ans, c } of answers) {
    if (kind === 'none') continue;
    const t = errText(ans);
    const ok = !t;
    if (kind === 'fbNew') {
      if (ok && ans.id) { v.commentId = String(ans.id); v.commentSent = p.message; notes.push('Facebook: comment posted'); logs.push(['comment.posted', 'Facebook: ' + p.link]); }
      else { failed = true; denied = denied || noRight(t); notes.push('Facebook: not posted (' + (noRight(t) ? 'the Meta token needs the pages_manage_engagement permission: ' : '') + (t || 'no answer') + ')'); logs.push(['comment.error', 'Facebook: ' + (t || 'no answer')]); }
    } else if (kind === 'fbEdit') {
      if (ok) { v.commentSent = p.message; notes.push('Facebook: comment changed'); }
      else if (gone(t)) { v.commentId = ''; v.commentSent = ''; retrySoon = true; notes.push('Facebook: the old comment is gone, a new one follows'); }
      else { failed = true; denied = denied || noRight(t); notes.push('Facebook: not changed (' + t + ')'); logs.push(['comment.error', 'Facebook: ' + t]); }
    } else if (kind === 'fbDel') {
      if (ok || gone(t)) { v.commentId = ''; v.commentSent = ''; notes.push('Facebook: comment removed'); }
      else { failed = true; denied = denied || noRight(t); notes.push('Facebook: not removed (' + t + ')'); }
    } else if (kind === 'igDel') {
      if (ok || gone(t)) { v.commentIgId = ''; v.commentIgSent = ''; if (p.state === 'remove' || !p.ig) notes.push('Instagram: comment removed'); }
      else { failed = true; denied = denied || noRight(t); notes.push('Instagram: old comment not removed (' + t + ')'); }
    } else if (kind === 'pNew') {
      if (ok && ans.id) { v.pIds[c.media] = String(ans.id); v.pSent[c.media] = c.message; photosPosted++; }
      else { failed = true; denied = denied || noRight(t); notes.push('Facebook photo ' + c.n + ': not posted (' + (t || 'no answer') + ')'); logs.push(['comment.error', 'Facebook photo ' + c.n + ': ' + (t || 'no answer')]); }
    } else if (kind === 'pEdit') {
      if (ok) { v.pSent[c.media] = c.message; notes.push('Facebook photo ' + c.n + ': comment changed'); }
      else if (gone(t)) { delete v.pIds[c.media]; delete v.pSent[c.media]; retrySoon = true; }
      else { failed = true; denied = denied || noRight(t); notes.push('Facebook photo ' + c.n + ': not changed (' + t + ')'); }
    } else if (kind === 'pDel') {
      if (ok || gone(t)) { delete v.pIds[c.media]; delete v.pSent[c.media]; notes.push('Facebook photo ' + (photoNo(c.media) || '') + ': comment removed'); }
      else { failed = true; denied = denied || noRight(t); notes.push('Facebook photo comment not removed (' + t + ')'); }
    } else if (kind === 'igNew') {
      if (ok && ans.id) { v.commentIgId = String(ans.id); v.commentIgSent = p.message; notes.push('Instagram: comment posted'); logs.push(['comment.posted', 'Instagram: ' + p.link]); }
      else { failed = true; denied = denied || noRight(t); notes.push('Instagram: not posted (' + (noRight(t) ? 'the Meta token needs the instagram_manage_comments permission: ' : '') + (t || 'no answer') + ')'); logs.push(['comment.error', 'Instagram: ' + (t || 'no answer')]); }
    }
  }
  if (photosPosted) { notes.push('Facebook: ' + photosPosted + (photosPosted === 1 ? ' photo comment' : ' photo comments') + ' posted'); logs.push(['comment.posted', 'Facebook: ' + photosPosted + ' photo comment(s)']); }
  if (p.out && !p.hold && (p.missing || []).length) { failed = true; notes.push('Facebook: photo ' + p.missing.join(', ') + ' not found on the post'); }
  const base = Math.max(p.slot || 0, 0);
  if (p.removed || !['asked', 'waiting', 'failed', 'remove'].includes(p.state)) {
    // Nothing to do: only the look-again time is removed.
    if (p.removed && p.state && p.state !== 'done') { state = 'failed'; notes.push('The post was taken off Facebook'); }
  } else if (p.state === 'remove') {
    state = failed ? 'failed' : '';
    if (!notes.length) notes.push('Comment removed');
  } else if (!p.link && !(p.photos || []).length) {
    state = '';
  } else if (!p.out) {
    // The post is not out yet: look again just after its minute, or every few minutes once that minute has passed
    // (Facebook can take a moment), hourly for a post with no time. A post that never went out is given up after 3 days.
    state = 'waiting';
    if (base && base > now) due = base + 2 * MIN;
    else if (base && now - base < 2 * HOUR) due = now + 5 * MIN;
    else if (!base || now - base < 72 * HOUR) due = now + HOUR;
    else { state = 'failed'; notes.push('The post did not go out on Facebook'); }
  } else if (p.hold) {
    // The post is out but a visitor cannot open the page yet: the offer's page is made public now, and this looks again
    // in a few minutes, for up to 3 hours.
    if (p.webScheduled) publish = true;
    if (now - (base || 0) < 3 * HOUR) { state = 'waiting'; due = now + 2 * MIN; notes.push('Waits until everyone can open the page on the website'); }
    else { state = 'failed'; notes.push('Not posted: visitors cannot open this page on the website (it is hidden or deleted there). Make it public or choose another link, then press Try again'); }
  } else if (failed) {
    state = 'failed';
    // Permission missing: tried again every hour for 3 days (a new token works by itself). Other errors: Try again in the app.
    if (denied && now - (base || now) < 72 * HOUR) due = now + HOUR;
  } else if (retrySoon) {
    state = 'waiting'; due = now + MIN;
  } else if (p.ig && !p.igId && !v.commentIgId) {
    // Facebook done; Instagram is posted a little after Facebook: look again in 5 minutes, for up to 2 hours.
    if (now - (base || now) < 2 * HOUR) { state = 'waiting'; due = now + 5 * MIN; notes.push('Instagram: waits for the Instagram post'); }
    else { state = 'done'; notes.push('Instagram: the Instagram post was not found'); }
  } else {
    state = 'done';
  }
  const fields = {
    commentState: { stringValue: state },
    commentId: { stringValue: v.commentId }, commentIgId: { stringValue: v.commentIgId },
    commentSent: { stringValue: v.commentSent }, commentIgSent: { stringValue: v.commentIgSent },
  };
  const mask = ['commentState', 'commentId', 'commentIgId', 'commentSent', 'commentIgSent', 'commentDue'];
  // Each photo's comment id and text (an album), only when something about them is known or changed.
  const strMap = o => ({ mapValue: { fields: Object.fromEntries(Object.entries(o).map(([k, x]) => [k, { stringValue: String(x) }])) } });
  if (JSON.stringify(v.pIds) !== JSON.stringify(p.photoIds || {}) || JSON.stringify(v.pSent) !== JSON.stringify(p.photoSent || {})) {
    fields.photoCommentIds = strMap(v.pIds); fields.photoCommentSent = strMap(v.pSent); mask.push('photoCommentIds', 'photoCommentSent');
  }
  if (notes.length) { fields.commentNote = { stringValue: notes.join('. ') + '. ' + when }; mask.push('commentNote'); }
  if (due !== null) fields.commentDue = { integerValue: String(Math.round(due)) };
  writes.push({ update: { name: p.name, fields }, updateMask: { fieldPaths: mask } });
  for (const [act, note] of logs) {
    const lf = { postId: { stringValue: p.id }, by: { stringValue: 'system' }, byName: { stringValue: '' }, act: { stringValue: act }, at: { timestampValue: at } };
    if (note) lf.note = { stringValue: note.slice(0, 1000) };
    if (p.title) lf.title = { stringValue: p.title };
    writes.push({ update: { name: 'projects/' + PROJECT + '/databases/(default)/documents/log/' + rid(), fields: lf }, currentDocument: { exists: false } });
  }
  report.push({ id: p.id, state, due, note: notes.join('. ') });
}
return writes.length ? [{ json: { writes, report, publish } }] : [];
