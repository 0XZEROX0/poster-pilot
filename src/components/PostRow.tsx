import { formatPrice, hasOffer, placesOf, priceOf, problemOf, stageOf, titleOf, waitsInApp, whenOf } from '../data/logic'
import type { Post, PostResults } from '../data/types'
import { t } from '../i18n'
import { kindText } from './CustomPost'
import { Poster } from './Poster'
import { ResultsLine } from './Results'
import { Chip, Icon, dayLabel, timeLabel } from './ui'

/** A post's state as one small coloured label. `offers`: on the Offers page, where a design to review is one that waits in Designer. */
export function StageChip({ post, offers }: { post: Post; offers?: boolean }) {
  const stage = stageOf(post)
  const when = whenOf(post)
  if (stage === 'offer') return <Chip tone="warn">{t(post.offer === 'Rejected' ? 'Offer sent back' : 'Waiting for offer approval')}</Chip>
  if (stage === 'posted' && post.takeDown === 'done') return <Chip>{t('Removed from FB + IG')}</Chip>
  if (stage === 'posted' && (post.takeDown === 'asked' || post.takeDown === 'working')) return <Chip tone="info">{t('Being removed')}</Chip>
  if (stage === 'posted' && post.takeDown === 'failed') return <Chip tone="bad">{t('Not removed')}</Chip>
  if (stage === 'posted') return <Chip tone="good">{t('Published')}</Chip>
  if (stage === 'fix') return <Chip tone="bad">{problemOf(post)?.text.slice(0, 28)}</Chip>
  if (stage === 'building') return <Chip tone="info">{t('Being built')}</Chip>
  if (stage === 'skipped') return <Chip>{t('Skipped')}</Chip>
  if (stage === 'scheduled' && post.feedback === 'Cancel') return <Chip tone="warn">{t('Cancelling the schedule')}</Chip>
  if (stage === 'scheduled' && post.postNow === 'yes') return <Chip tone="info">{t('Posting now')}</Chip>
  // Too close for Facebook's schedule: it waits in the app and the server posts it at that minute.
  if (stage === 'scheduled' && when && waitsInApp(post)) return <Chip tone="good">{dayLabel(when.date)} · {timeLabel(when.time)} · {t('from the app')}</Chip>
  // A text, photo or video post that goes to Instagram only is not held by Facebook: its time is enough.
  if (stage === 'scheduled' && post.kind && /^posting/i.test(post.igStatus)) return <Chip tone="info">{t('Posting now')}</Chip>
  if (stage === 'scheduled' && post.kind && !placesOf(post).includes('fb')) return when ? <Chip tone="good">{dayLabel(when.date)} · {timeLabel(when.time)}</Chip> : <Chip tone="warn">{t('Needs a time')}</Chip>
  if (stage === 'scheduled') return when && post.fbStatus === 'Scheduled' ? <Chip tone="good">{dayLabel(when.date)} · {timeLabel(when.time)}</Chip> : <Chip tone="warn">{t(when ? 'Being scheduled' : 'Needs a time')}</Chip>
  return <Chip tone="warn">{t(offers ? 'Waiting in Designer' : 'To review')}</Chip>
}

/** The price on a product post; the kind of post (and where it goes) on a text, photo or video post. */
export function PriceText({ post, style = false }: { post: Post; style?: boolean }) {
  if (post.kind) return <span className="price-kind">{kindText(post.kind, post.media)} <span className="muted">· {placesOf(post).map((w) => (w === 'fb' ? 'Facebook' : 'Instagram')).join(' + ')}</span></span>
  return (
    <>
      <span className="price" dir="ltr">{hasOffer(post) && <s>{formatPrice(post.priceBefore)}</s>} {formatPrice(priceOf(post))} EGP</span>
      {style && <span className="muted"> · {post.style}</span>}
    </>
  )
}

/** One post as a compact line: small poster, name, price and state. Opens the post when tapped. */
export function PostRow({ post, onOpen }: { post: Post; onOpen: (id: string) => void }) {
  return (
    <button className="row" onClick={() => onOpen(post.id)}>
      <Poster post={post} small />
      <span className="row-main">
        <span className="row-title" dir="auto">{titleOf(post)}</span>
        <span className="row-sub">
          <PriceText post={post} />
          <StageChip post={post} />
        </span>
      </span>
    </button>
  )
}

/** One post as a small card: poster, name, price and its time or state (and reach and likes once published). Opens the post when tapped. */
export function PostCard({ post, onOpen, results }: { post: Post; onOpen: (id: string) => void; results?: PostResults }) {
  const when = whenOf(post)
  const posted = stageOf(post) === 'posted'
  return (
    <button className="card card-sm" onClick={() => onOpen(post.id)}>
      <Poster post={post} />
      <span className="card-body">
        <span className="card-title" dir="auto">{titleOf(post)}</span>
        <PriceText post={post} />
        {posted && when ? <span className="card-when"><Icon name="posted" size={15} />{timeLabel(when.time)}</span> : <StageChip post={post} />}
        {posted && <ResultsLine r={results} />}
      </span>
    </button>
  )
}
