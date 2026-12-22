import { useState } from 'react'
import { addMinutes, cairoNow, cleanPhotoComments, commentLinkOk, commentPatch, titleOf } from '../data/logic'
import { allowed, backend } from '../data/store'
import { canGoTogether, MAX_TOGETHER, needsCancel, photosOf, togetherCaption } from '../data/together'
import type { Data, PhotoComment, Post, PostPlaces } from '../data/types'
import { t, tn } from '../i18n'
import { freeTimeOn, PlacesPicker } from './CustomPost'
import { FirstCommentBox, PhotoCommentsBox } from './FirstCommentBox'
import { Poster } from './Poster'
import { Sheet } from './Sheet'
import { dayLabel, Icon, showToast, timeLabel } from './ui'

/** Facebook needs some notice before a scheduled post goes out (as in the Planner). */
const NOTICE_MIN = 20

/** True when this person may post several designs together ('schedule.together', with Schedule). */
export const mayPostTogether = () => allowed('schedule') && allowed('schedule.together')

/** The picked designs that can go together, in the order they were picked, at most 10. */
export function togetherPick(data: Data, ids: string[]): Post[] {
  return ids.map((id) => data.posts.find((p) => p.id === id)).filter((p): p is Post => !!p && canGoTogether(p)).slice(0, MAX_TOGETHER)
}

/**
 * "Post together": the ticked designs go out as one post, an album on Facebook and a carousel on Instagram, at one date
 * and time (or now). Shows them in order (they can be moved), one caption made from theirs, where it goes and when.
 */
export function PostTogetherSheet({ data, ids, day, time, onClose, onDone }: { data: Data; ids: string[]; day: string; time?: string; onClose: () => void; onDone: () => void }) {
  const [order, setOrder] = useState<Post[]>(() => togetherPick(data, ids))
  const [caption, setCaption] = useState(() => togetherCaption(order, data.templates))
  const [places, setPlaces] = useState<PostPlaces>('fb+ig')
  const today = cairoNow().date
  const [postDate, setPostDate] = useState(day < today ? today : day)
  const [postTime, setPostTime] = useState(() => time || freeTimeOn(day < today ? today : day, data))
  const [confirmNow, setConfirmNow] = useState(false)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const skipped = ids.length - order.length
  const photos = order.flatMap(photosOf).slice(0, MAX_TOGETHER)
  // The first comment, set before posting: the album's own (Facebook, and Instagram if ticked) and one on each photo.
  const mayComment = allowed('schedule.comment')
  const mayPhotos = mayComment && allowed('comment.photos')
  const [comment, setComment] = useState<Partial<Post>>(() => ({
    // Designs that had their own first comment keep it, on their photo of the album.
    photoComments: mayPhotos ? cleanPhotoComments(order.map((p) => {
      const m = photosOf(p)[0]
      return m ? { media: m.id, link: p.firstComment ?? '', before: p.commentBefore ?? '', after: p.commentAfter ?? '' } : null
    }).filter((c): c is PhotoComment => !!c && commentLinkOk(c.link))) : [],
  }))
  // The album as it will be, for the comment boxes (its products give the link list).
  const album = { id: '', kind: 'image', places, media: photos, albumOf: order.map((p) => p.id), items: order.flatMap((p) => p.items) } as unknown as Post
  const where = (places === 'fb+ig' ? ['fb', 'ig'] : [places]).map((w) => (w === 'fb' ? 'Facebook' : 'Instagram')).join(t(' and '))

  const move = (i: number, by: number) => {
    const next = order.slice()
    const [p] = next.splice(i, 1)
    next.splice(Math.max(0, Math.min(next.length, i + by)), 0, p)
    setOrder(next)
  }
  const remove = (id: string) => setOrder(order.filter((p) => p.id !== id))

  async function create(now: boolean) {
    if (order.length < 2) return setError(t('Pick at least 2 approved designs.'))
    if (mayComment && ((comment.firstComment ?? '').trim() && !commentLinkOk(comment.firstComment ?? '') || (comment.photoComments ?? []).some((c) => c.link.trim() && !commentLinkOk(c.link)))) return setError(t('Paste a full web link that starts with https://'))
    const at = cairoNow()
    if (!now) {
      if (!postDate || !postTime) return setError(t('Pick a date and a time.'))
      if (postDate < at.date || (postDate === at.date && postTime <= addMinutes(at.time, NOTICE_MIN))) return setError(tn('Facebook needs at least %n minutes of notice. Pick a later time, or use Post now.', { n: NOTICE_MIN }))
    }
    setBusy(true)
    try {
      // The first comment set here: the album's own, and one on each photo ('comment.photos').
      const kept = new Set(photos.map((m) => m.id))
      const comments = mayComment ? commentPatch({}, comment.firstComment ?? '', !!comment.commentIg, comment.commentBefore ?? '', comment.commentAfter ?? '',
        mayPhotos ? (comment.photoComments ?? []).filter((c) => kept.has(c.media)) : undefined) : {}
      // One step: the album, already approved with its time (or Post now) and comments, and the designs put into it.
      // The designs leave the schedule (taken off Facebook's schedule when they were on it), so none goes out alone.
      // If any part is refused nothing is saved, so a failed try leaves no empty album behind.
      await backend.postTogether({
        kind: 'image', places, media: photos, caption, albumOf: order.map((p) => p.id),
        items: [], company: '', priceBefore: '', priceAfter: '', style: '', details: '', captionStyle: '',
        ...(now ? { feedback: 'Done', postNow: 'yes', postDate: at.date, postTime: at.time } : { feedback: 'Done', postDate, postTime }),
        ...comments,
      }, order.map((p) => ({ id: p.id, patch: {
        postDate: '', postTime: '',
        ...(p.postNow ? { postNow: '' } : {}),
        ...(needsCancel(p) ? { feedback: 'Cancel' as const } : {}),
      } })))
      showToast(now ? `${t('Posting now on')} ${where}` : `${tn('%n designs together', { n: order.length })} · ${dayLabel(postDate)} · ${timeLabel(postTime)}`)
      onDone()
      onClose()
    } catch {
      setError(t('Could not save. Nothing was changed, so you can try again.'))
      setConfirmNow(false)
      setBusy(false)
    }
  }

  const footer = confirmNow ? (
    <div className="confirm-post" role="alertdialog" aria-labelledby="confirm-together-q">
      <p id="confirm-together-q"><b>{t('Publish now on')} {where}?</b><br /><span className="muted small">{t('It goes out within a minute and cannot be taken back from here.')}</span></p>
      <div className="confirm-post-actions">
        <button className="btn btn-primary" disabled={busy} onClick={() => create(true)}><Icon name="send" size={18} />{t('Yes, post now')}</button>
        <button className="btn btn-ghost" disabled={busy} onClick={() => setConfirmNow(false)}>{t('Cancel')}</button>
      </div>
    </div>
  ) : (
    <>
      <button className="btn btn-primary" disabled={busy || order.length < 2} onClick={() => create(false)}><Icon name="calendar" size={18} />{t('Schedule')}</button>
      <button className="btn" disabled={busy || order.length < 2} onClick={() => setConfirmNow(true)}><Icon name="send" size={18} />{t('Post now')}</button>
    </>
  )

  return (
    <Sheet title={t('Post together')} onClose={onClose} footer={footer}>
      <div className="form narrow">
        <p className="hint">{t('These designs go out as one post: an album on Facebook and a carousel on Instagram, in this order. They leave the schedule and are not posted on their own. Deleting this post later brings them back to the Planner.')}</p>
        {skipped > 0 && <p className="hint"><b className="bad">{tn('%n of the ticked posts cannot go together (not approved, already out, no poster, or more than 10).', { n: skipped })}</b></p>}
        <div className="together-grid">
          {order.map((p, i) => (
            <figure key={p.id} className="together-tile">
              <Poster post={p} small />
              <figcaption dir="auto">{titleOf(p)}</figcaption>
              {needsCancel(p) && <span className="muted small">{t('Taken off its Facebook schedule')}</span>}
              <span className="media-tools">
                {i > 0 && <button type="button" onClick={() => move(i, -1)} aria-label={t('Move earlier')}><Icon name="left" size={14} /></button>}
                {i < order.length - 1 && <button type="button" onClick={() => move(i, 1)} aria-label={t('Move later')}><Icon name="right" size={14} /></button>}
                <button type="button" onClick={() => remove(p.id)} aria-label={t('Remove')}><Icon name="close" size={14} /></button>
              </span>
            </figure>
          ))}
        </div>
        <label>
          <span>{t('Caption')}</span>
          <textarea dir="auto" rows={8} value={caption} onChange={(e) => setCaption(e.target.value)} />
        </label>
        <PlacesPicker kind="image" value={places} onChange={(p) => { setPlaces(p); setConfirmNow(false) }} />
        <div className="two">
          <label><span>{t('Date')}</span><input type="date" value={postDate} min={today} onChange={(e) => { setPostDate(e.target.value); setError('') }} /></label>
          <label><span>{t('Time')}</span><input type="time" value={postTime} onChange={(e) => { setPostTime(e.target.value); setError('') }} /></label>
        </div>
        {mayComment && places !== 'ig' && (
          <FirstCommentBox post={album} draft={{ ...album, ...comment }} canEdit onInstagram={places.includes('ig')} byDefault fillNow templates={data.commentTemplates ?? []}
            onChange={(patch) => setComment((c) => ({ ...c, ...patch }))} onRetry={() => undefined} />
        )}
        {mayPhotos && places !== 'ig' && (
          <PhotoCommentsBox post={album} draft={{ ...album, ...comment }} canEdit templates={data.commentTemplates ?? []}
            onChange={(patch) => setComment((c) => ({ ...c, ...patch }))}
            designOf={(id) => order.find((p) => photosOf(p).some((m) => m.id === id))} />
        )}
        {error && <p className="hint"><b className="bad">{error}</b></p>}
      </div>
    </Sheet>
  )
}
