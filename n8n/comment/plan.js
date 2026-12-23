// "Plan" Code node of "Static OS - First comment".
// Posts whose first comment needs a look now (commentDue <= now, at most 10). For each: the website link, where the
// comment stands, the Facebook post id and the Instagram media id (from IG status "Published ... (id)"), and the post's
// minute. The next node asks Facebook whether the post is out yet (a post with no Facebook id asks for the Page instead,
// so every post gives one answer and the items stay in step).
const PAGE = '242283423247894';
const str = v => (v === undefined || v === null) ? '' : String(v);
const clean = v => str(v).trim();
const dec = v => {
  if (!v || typeof v !== 'object') return null;
  if ('stringValue' in v) return v.stringValue;
  if ('booleanValue' in v) return v.booleanValue;
  if ('integerValue' in v) return Number(v.integerValue);
  if ('doubleValue' in v) return Number(v.doubleValue);
  if ('timestampValue' in v) return v.timestampValue;
  if ('nullValue' in v) return null;
  if ('mapValue' in v) { const o = {}; const f = (v.mapValue && v.mapValue.fields) || {}; for (const k of Object.keys(f)) o[k] = dec(f[k]); return o; }
  if ('arrayValue' in v) return ((v.arrayValue && v.arrayValue.values) || []).map(dec);
  return null;
};
const out = [];
for (const j of $input.all().map(i => i.json)) {
  if (!j || !j.document) continue;
  const d = j.document;
  const f = dec({ mapValue: { fields: d.fields || {} } }) || {};
  const fbPostId = clean(f.fbPostId);
  const igs = clean(f.igStatus);
  const m = igs.match(/^(posted|published)\b.*\((\d+)\)\s*$/i);
  const date = clean(f.postDate), time = clean(f.postTime);
  let slot = 0;
  if (/^\d{4}-\d{2}-\d{2}$/.test(date) && /^\d{1,2}:\d{2}$/.test(time)) {
    const dt = DateTime.fromFormat(date + ' ' + time.padStart(5, '0'), 'yyyy-MM-dd HH:mm', { zone: 'Africa/Cairo' });
    if (dt.isValid) slot = dt.toMillis();
  }
  const okId = /^[\d_]+$/.test(fbPostId) ? fbPostId : '';
  // An album (designs posted together) can have a comment on each photo, by the photo's Drive id. The photos' Facebook
  // ids come with the "is it out" answer (the post's attachments, in the order the photos were given).
  const mediaOrder = (Array.isArray(f.media) ? f.media : []).filter(m => m && m.type !== 'video' && clean(m.id)).map(m => clean(m.id)).slice(0, 10);
  const photos = (Array.isArray(f.photoComments) ? f.photoComments : [])
    .filter(c => c && clean(c.media) && clean(c.link) && mediaOrder.includes(clean(c.media)))
    .map(c => ({ media: clean(c.media), link: clean(c.link), message: [clean(c.before), clean(c.link), clean(c.after)].filter(Boolean).join('\n'), n: mediaOrder.indexOf(clean(c.media)) + 1 }));
  const asMap = v => { const o = {}; if (v && typeof v === 'object') for (const k of Object.keys(v)) if (clean(v[k])) o[k] = clean(v[k]); return o; };
  out.push({ json: {
    id: d.name.split('/').pop(), name: d.name,
    title: (Array.isArray(f.items) ? f.items : []).map(it => [clean(it && it.name), clean(it && it.label)].filter(Boolean).join(' ')).filter(Boolean).join(' + ').slice(0, 280) || clean(f.caption).split('\n')[0].slice(0, 280),
    link: clean(f.firstComment),
    // The comment as it goes out: the text before, the link, the text after, one per line.
    message: [clean(f.commentBefore), clean(f.firstComment), clean(f.commentAfter)].filter(Boolean).join('\n'),
    ig: f.commentIg === true,
    state: clean(f.commentState),
    commentId: clean(f.commentId), commentIgId: clean(f.commentIgId),
    sent: clean(f.commentSent), igSent: clean(f.commentIgSent),
    fbPostId: okId,
    fbPublished: clean(f.fbStatus) === 'Published',
    igId: m ? m[2] : '',
    removed: clean(f.takeDown) === 'done',
    // The offer's own page is made to go public by itself at the post's time ("Also add to the website").
    webScheduled: clean(f.webAdd) === 'scheduled',
    slot,
    tries: Number(f.commentTries || 0),
    photos, mediaOrder, photoIds: asMap(f.photoCommentIds), photoSent: asMap(f.photoCommentSent),
    checkUrl: 'https://graph.facebook.com/v26.0/' + (okId ? okId + '?fields=is_published' + (photos.length || Object.keys(asMap(f.photoCommentIds)).length ? ',attachments{target{id},subattachments.limit(10){target{id}}}' : '') : PAGE + '?fields=id'),
  } });
}
return out;
