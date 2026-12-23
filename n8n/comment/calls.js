// "Calls" Code node of "Static OS - First comment": what to ask Facebook and Instagram for each post.
// - Comment asked for (or waiting) and the post is out: a new Facebook comment with the link, or the comment edited
//   when its text changed (the text before, the link and the text after, one per line). With Instagram ticked and the Instagram post made: the link as an Instagram comment (an old
//   one with another link is deleted first: Instagram comments cannot be edited). Instagram ticked off: its comment is deleted.
//   An album's photos: each photo with a comment of its own gets it (new, edited, or deleted when taken away).
// - 'remove': the comments are deleted.
// - Post not out yet, or nothing to do: no call; the Save step says when to look again.
// - A link to a page of static-eg.com goes out only once a visitor who is not signed in can open it (an offer's page is
//   made hidden and goes public at the post's time): until then `hold` says so and Save looks again. The hidden page's
//   working link (?post_type=product&p=123) is replaced by the page's real address, where the website sends visitors.
// Every post gives at least one item (a harmless Page read when there is nothing to ask), so Save sees every post.
const PAGE = '242283423247894';
const G = 'https://graph.facebook.com/v26.0/';
const SITE = /^https?:\/\/(www\.)?static-eg\.com(\/|$|\?)/i;
const seen = {};
// What a visitor gets at a link: { ok, link }. Only "not found" and "sign in" mean hidden; a website that is busy or
// refuses robots (403, 429) does not hold a comment back.
const visit = async link => {
  if (!SITE.test(link)) return { ok: true, link };
  if (seen[link]) return seen[link];
  let url = link, res = { ok: true, link };
  try {
    for (let hop = 0; hop < 4; hop++) {
      const r = await this.helpers.httpRequest({ method: 'GET', url, returnFullResponse: true, ignoreHttpStatusErrors: true, disableFollowRedirect: true, json: false, timeout: 20000 });
      const code = Number(r.statusCode), to = String((r.headers || {}).location || '');
      if (code >= 300 && code < 400 && to) {
        url = /^https?:/i.test(to) ? to : 'https://static-eg.com' + (to.startsWith('/') ? '' : '/') + to;
        if (/wp-login|\/my-account/i.test(url)) { res = { ok: false, link }; break; }
        continue;
      }
      const hidden = [401, 404, 410].includes(code) || code >= 500;
      res = { ok: !hidden, link: !hidden && /[?&]p=\d+/.test(link) && !/[?&]p=\d+/.test(url) && SITE.test(url) ? url : link };
      break;
    }
  } catch (e) { res = { ok: false, link }; }
  return (seen[link] = res);
};
const items = [];
const plans = [];
for (const [i, it] of $input.all().entries()) {
  const p = { ...$('Plan').itemMatching(i).json };
  const check = it.json || {};
  // A post Facebook says is out; a video or album id may not answer is_published, then the scheduler's status counts.
  const out = !!p.fbPostId && (check.is_published === true || (check.is_published === undefined && p.fbPublished));
  // The links that are about to go out: public, and by their real address?
  let hold = false;
  if (out && !p.removed && ['asked', 'waiting', 'failed'].includes(p.state)) {
    if (p.link) {
      const v = await visit(p.link);
      if (!v.ok) hold = true;
      else if (v.link !== p.link) { p.message = p.message.split(p.link).join(v.link); p.link = v.link; }
    }
    p.photos = await Promise.all(p.photos.map(async c => { const v = await visit(c.link); if (!v.ok) hold = true; return { ...c, link: v.link, message: c.message.split(c.link).join(v.link) }; }));
  }
  const calls = [];
  // Each photo's Facebook id, by its Drive id (an album lists its photos under subattachments; one photo is the target).
  const att = (check.attachments && Array.isArray(check.attachments.data) && check.attachments.data[0]) || null;
  const subs = att && att.subattachments && Array.isArray(att.subattachments.data) ? att.subattachments.data : (att ? [att] : []);
  const fbPhoto = {};
  subs.forEach((a, k) => { const id = a && a.target && a.target.id; if (id && p.mediaOrder[k]) fbPhoto[p.mediaOrder[k]] = String(id); });
  const missing = [];
  const anyPhotos = p.photos.length > 0;
  if (p.removed || !['asked', 'waiting', 'failed', 'remove'].includes(p.state)) {
    // Nothing to do (turned off, already done, or the post was taken off Facebook).
  } else if (p.state === 'remove') {
    if (p.commentId) calls.push({ kind: 'fbDel', method: 'DELETE', url: G + p.commentId, body: {} });
    if (p.commentIgId) calls.push({ kind: 'igDel', method: 'DELETE', url: G + p.commentIgId, body: {} });
    for (const [media, cid] of Object.entries(p.photoIds)) calls.push({ kind: 'pDel', media, method: 'DELETE', url: G + cid, body: {} });
  } else if (hold) {
    // The page is not public yet: nothing goes out now.
  } else if (out && (p.link || anyPhotos)) {
    if (p.link) {
      if (!p.commentId) calls.push({ kind: 'fbNew', method: 'POST', url: G + p.fbPostId + '/comments', body: { message: p.message } });
      else if (p.sent !== p.message) calls.push({ kind: 'fbEdit', method: 'POST', url: G + p.commentId, body: { message: p.message } });
      if (p.ig && p.igId && !(p.commentIgId && p.igSent === p.message)) {
        if (p.commentIgId) calls.push({ kind: 'igDel', method: 'DELETE', url: G + p.commentIgId, body: {} });
        calls.push({ kind: 'igNew', method: 'POST', url: G + p.igId + '/comments', body: { message: p.message } });
      }
      if (!p.ig && p.commentIgId) calls.push({ kind: 'igDel', method: 'DELETE', url: G + p.commentIgId, body: {} });
    } else {
      // The post's own comment was taken away; the photos keep theirs.
      if (p.commentId) calls.push({ kind: 'fbDel', method: 'DELETE', url: G + p.commentId, body: {} });
      if (p.commentIgId) calls.push({ kind: 'igDel', method: 'DELETE', url: G + p.commentIgId, body: {} });
    }
    // A comment on each photo of the album (Facebook only).
    for (const c of p.photos) {
      const cid = p.photoIds[c.media];
      if (!cid) {
        if (fbPhoto[c.media]) calls.push({ kind: 'pNew', media: c.media, n: c.n, message: c.message, method: 'POST', url: G + fbPhoto[c.media] + '/comments', body: { message: c.message } });
        else missing.push(c.n);
      } else if (p.photoSent[c.media] !== c.message) calls.push({ kind: 'pEdit', media: c.media, n: c.n, message: c.message, method: 'POST', url: G + cid, body: { message: c.message } });
    }
    for (const [media, cid] of Object.entries(p.photoIds)) if (!p.photos.some(c => c.media === media)) calls.push({ kind: 'pDel', media, method: 'DELETE', url: G + cid, body: {} });
  }
  plans.push({ ...p, out, hold, missing, n: calls.length, calls });
}
plans.forEach((p, pi) => {
  const calls = p.calls.length ? p.calls : [{ kind: 'none', method: 'GET', url: G + PAGE + '?fields=id', body: {} }];
  for (const c of calls) items.push({ json: { pi, id: p.id, ...c, plan: { ...p, calls: undefined } } });
});
return items;
