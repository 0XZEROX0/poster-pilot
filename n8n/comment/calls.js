// "Calls" Code node of "Static OS - First comment": what to ask Facebook and Instagram for each post.
// - Comment asked for (or waiting) and the post is out: a new Facebook comment with the link, or the comment edited
//   when its text changed (the text before, the link and the text after, one per line). With Instagram ticked and the Instagram post made: the link as an Instagram comment (an old
//   one with another link is deleted first: Instagram comments cannot be edited). Instagram ticked off: its comment is deleted.
// - 'remove': the comments are deleted.
// - Post not out yet, or nothing to do: no call; the Save step says when to look again.
// Every post gives at least one item (a harmless Page read when there is nothing to ask), so Save sees every post.
const PAGE = '242283423247894';
const G = 'https://graph.facebook.com/v26.0/';
const items = [];
const plans = $input.all().map((it, i) => {
  const p = $('Plan').itemMatching(i).json;
  const check = it.json || {};
  // A post Facebook says is out; a video or album id may not answer is_published, then the scheduler's status counts.
  const out = !!p.fbPostId && (check.is_published === true || (check.is_published === undefined && p.fbPublished));
  const calls = [];
  if (p.removed || !['asked', 'waiting', 'failed', 'remove'].includes(p.state)) {
    // Nothing to do (turned off, already done, or the post was taken off Facebook).
  } else if (p.state === 'remove') {
    if (p.commentId) calls.push({ kind: 'fbDel', method: 'DELETE', url: G + p.commentId, body: {} });
    if (p.commentIgId) calls.push({ kind: 'igDel', method: 'DELETE', url: G + p.commentIgId, body: {} });
  } else if (out && p.link) {
    if (!p.commentId) calls.push({ kind: 'fbNew', method: 'POST', url: G + p.fbPostId + '/comments', body: { message: p.message } });
    else if (p.sent !== p.message) calls.push({ kind: 'fbEdit', method: 'POST', url: G + p.commentId, body: { message: p.message } });
    if (p.ig && p.igId && !(p.commentIgId && p.igSent === p.message)) {
      if (p.commentIgId) calls.push({ kind: 'igDel', method: 'DELETE', url: G + p.commentIgId, body: {} });
      calls.push({ kind: 'igNew', method: 'POST', url: G + p.igId + '/comments', body: { message: p.message } });
    }
    if (!p.ig && p.commentIgId) calls.push({ kind: 'igDel', method: 'DELETE', url: G + p.commentIgId, body: {} });
  }
  return { ...p, out, n: calls.length, calls };
});
plans.forEach((p, pi) => {
  const calls = p.calls.length ? p.calls : [{ kind: 'none', method: 'GET', url: G + PAGE + '?fields=id', body: {} }];
  for (const c of calls) items.push({ json: { pi, id: p.id, ...c, plan: { ...p, calls: undefined } } });
});
return items;
