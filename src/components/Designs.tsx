import { useCallback, useEffect, useRef, useState } from 'react'
import { onFacebook, titleOf } from '../data/logic'
import { allowed, backend } from '../data/store'
import type { Post } from '../data/types'
import { t } from '../i18n'
import { Poster } from './Poster'
import { PriceText } from './PostRow'
import { Icon, showToast } from './ui'
import { useSendTo } from './SendTo'
import { RedoNoteResult, useRedo } from './RedoNote'
import { HandButton } from './HandEditor'

/** An approved post goes out only once it has a date and a time, so say when one is still needed. */
export const approvedText = (p: Post) => (p.postDate && p.postTime ? 'Approved' : 'Approved. Give it a time in the Planner.')

/**
 * Edit (opens the post) and Delete on a Designer card. Delete asks first, in place of the card's buttons. A post Facebook
 * still holds shows how to free it: it can be deleted once its schedule is cancelled, from Edit.
 */
export function useCardTools(p: Post, onOpen: (id: string) => void) {
  const [sure, setSure] = useState(false)
  const mayDelete = allowed('delete') || allowed('offers.manage')
  const held = onFacebook(p)
  const mayEdit = allowed('offers.create') || allowed('fix') || allowed('designs.approve') || allowed('offers.manage') || (!!p.kind && allowed('schedule'))
  const form = sure && !held && (
    <div className="actions" role="alertdialog" aria-label={t('Delete this post?')}>
      <span>{t('Delete this post?')}</span>
      <button className="btn btn-danger" onClick={() => backend.removePost(p.id).then(() => showToast(t('Deleted')))}><Icon name="trash" size={18} />{t('Delete')}</button>
      <button className="btn btn-ghost" onClick={() => setSure(false)}>{t('Cancel')}</button>
    </div>
  )
  const buttons = (
    <>
      <button className="btn btn-ghost" onClick={() => onOpen(p.id)}><Icon name={mayEdit ? 'edit' : 'expand'} size={18} />{t(mayEdit ? 'Edit' : 'View')}</button>
      {mayDelete && !held && <button className="btn btn-ghost link-danger" onClick={() => setSure(true)}><Icon name="trash" size={18} />{t('Delete')}</button>}
    </>
  )
  const hint = mayDelete && held && <p className="hint">{t(p.feedback === 'Cancel' ? 'It is being taken off the Facebook schedule. It can be deleted in a minute or two.' : 'On the Facebook schedule: cancel its schedule first, then it can be deleted.')}</p>
  return { form, buttons, hint }
}

/** One finished poster with its decision buttons. */
export function ReviewCard({ post: p, onOpen }: { post: Post; onOpen: (id: string) => void }) {
  const decide = (feedback: 'Done' | 'Redo' | 'ignore', message: string) => backend.updatePost(p.id, { feedback }).then(() => showToast(t(feedback === 'Done' ? approvedText(p) : message)))
  const back = useSendTo(p)
  const redo = useRedo(p, (extra = {}) => backend.updatePost(p.id, { feedback: 'Redo', ...extra }).then(() => showToast(t(extra.redoAsk ? 'Making the design again with your note' : 'Sent for redo'))))
  const tools = useCardTools(p, onOpen)
  return (
    <article className="card">
      <button className="card-poster" onClick={() => onOpen(p.id)} aria-label={t('Edit')}>
        <Poster post={p} zoom />
      </button>
      <div className="card-body">
        <h3 dir="auto">{titleOf(p)}</h3>
        <p className="price"><PriceText post={p} style /></p>
        <RedoNoteResult post={p} />
        {back.form || redo.form || tools.form || (
        <div className="actions">
          {allowed('designs.approve') && <>
          <button className="btn btn-primary" onClick={() => decide('Done', 'Approved')}><Icon name="check" size={18} />{t('Approve')}</button>
          {!p.kind && redo.button}
          <button className="btn btn-ghost" onClick={() => decide('ignore', 'Skipped')}><Icon name="skip" size={18} />{t('Skip')}</button>
          </>}
          {back.button}
          {!p.kind && <HandButton post={p} className="btn btn-ghost" />}
          {tools.buttons}
        </div>
        )}
        {tools.hint}
      </div>
    </article>
  )
}

const MODE_KEY = 'posterpilot.review'
export const savedMode = (): 'cards' | 'swipe' => {
  try {
    return localStorage.getItem(MODE_KEY) === 'swipe' ? 'swipe' : 'cards'
  } catch {
    return 'cards'
  }
}
export const saveMode = (mode: 'cards' | 'swipe') => {
  try {
    localStorage.setItem(MODE_KEY, mode)
  } catch {
    // No storage: the choice lasts for this visit.
  }
}

type Swipe = 'up' | 'left' | 'right'
const SWIPES: Record<Swipe, { feedback: 'Done' | 'Redo next image' | 'ignore'; label: string; done: string; icon: string }> = {
  up: { feedback: 'Done', label: 'Approve', done: 'Approved', icon: 'check' },
  left: { feedback: 'Redo next image', label: 'Redo with next photo', done: 'Sent for redo', icon: 'redo' },
  right: { feedback: 'ignore', label: 'Skip', done: 'Skipped', icon: 'skip' },
}
/** How far a card has to travel, in pixels, before letting go counts as a decision. */
const SWIPE_AT = 90

/** One poster at a time: swipe up to approve, left to redo with the next photo, right to skip. */
export function SwipeDeck({ posts, onOpen }: { posts: Post[]; onOpen: (id: string) => void }) {
  const [move, setMove] = useState<{ x: number; y: number } | null>(null)
  const [leaving, setLeaving] = useState<Swipe | null>(null)
  const moved = useRef(false)
  const top = posts[0]
  const aim = (x: number, y: number): Swipe | null => (y < -SWIPE_AT && -y > Math.abs(x) ? 'up' : x < -SWIPE_AT ? 'left' : x > SWIPE_AT ? 'right' : null)
  const toward = leaving ?? (move ? aim(move.x, move.y) : null)

  const decide = useCallback((dir: Swipe) => {
    // A text, photo or video post has no poster to make again.
    if (!top || leaving || (dir === 'left' && top.kind)) return
    setLeaving(dir)
    // The card flies off first, then the decision is saved and the next card takes its place.
    setTimeout(() => {
      backend.updatePost(top.id, { feedback: SWIPES[dir].feedback }).then(() => showToast(t(dir === 'up' ? approvedText(top) : SWIPES[dir].done)))
      setLeaving(null)
      setMove(null)
    }, 180)
  }, [top, leaving])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.target as Element).closest('input, textarea, select, .sheet')) return
      const dir = e.key === 'ArrowUp' ? 'up' : e.key === 'ArrowLeft' ? 'left' : e.key === 'ArrowRight' ? 'right' : null
      if (!dir) return
      e.preventDefault()
      decide(dir)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [decide])

  function start(e: React.PointerEvent) {
    if (e.button !== 0 || leaving) return
    const sx = e.clientX, sy = e.clientY
    let last = { x: 0, y: 0 }
    moved.current = false
    const onMove = (ev: PointerEvent) => {
      last = { x: ev.clientX - sx, y: ev.clientY - sy }
      if (Math.hypot(last.x, last.y) > 6) moved.current = true
      if (moved.current) setMove(last)
    }
    const end = (ev: PointerEvent) => {
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerup', end)
      window.removeEventListener('pointercancel', end)
      const dir = ev.type === 'pointerup' ? aim(last.x, last.y) : null
      if (dir) decide(dir)
      else setMove(null)
    }
    window.addEventListener('pointermove', onMove)
    window.addEventListener('pointerup', end)
    window.addEventListener('pointercancel', end)
  }

  if (!top) return null
  const fly = leaving === 'up' ? 'translate(0, -120vh)' : leaving === 'left' ? 'translate(-120vw, 0) rotate(-20deg)' : leaving === 'right' ? 'translate(120vw, 0) rotate(20deg)' : ''
  const style = leaving ? { transform: fly, transition: 'transform 0.2s ease-in' } : move ? { transform: `translate(${move.x}px, ${move.y}px) rotate(${move.x / 22}deg)` } : { transition: 'transform 0.2s' }
  return (
    <div className="deck">
      <p className="deck-count muted small">{posts.length} {t('left to review')}</p>
      <div className="deck-stack">
        {posts[1] && <article className="card deck-card deck-next" aria-hidden="true"><div className="card-poster"><Poster post={posts[1]} /></div></article>}
        <article key={top.id} className="card deck-card" style={style} onPointerDown={start} onDragStart={(e) => e.preventDefault()} onClick={() => !moved.current && onOpen(top.id)}>
          <div className="card-poster"><Poster post={top} zoom /></div>
          <div className="card-body">
            <h3 dir="auto">{titleOf(top)}</h3>
            <p className="price"><PriceText post={top} style /></p>
          </div>
          {toward && <span className={`stamp stamp-${toward}`}><Icon name={SWIPES[toward].icon} size={20} />{t(SWIPES[toward].label)}</span>}
        </article>
      </div>
      <div className="deck-actions">
        <button className="btn" disabled={!!top.kind} onClick={() => decide('left')}><Icon name="left" size={18} />{t('Redo with next photo')}</button>
        <button className="btn btn-primary" onClick={() => decide('up')}><Icon name="check" size={18} />{t('Approve')}</button>
        <button className="btn" onClick={() => decide('right')}>{t('Skip')}<Icon name="right" size={18} /></button>
      </div>
      <p className="hint deck-hint">{t('Swipe up to approve, left to redo with the next photo, right to skip. Tap the poster to edit.')}</p>
    </div>
  )
}

/** A skipped poster, kept so it can be looked at again and put back. */
export function SkippedCard({ post: p, onOpen }: { post: Post; onOpen: (id: string) => void }) {
  const tools = useCardTools(p, onOpen)
  return (
    <article className="card">
      <button className="card-poster" onClick={() => onOpen(p.id)} aria-label={t('Edit')}><Poster post={p} zoom /></button>
      <div className="card-body">
        <h3 dir="auto">{titleOf(p)}</h3>
        {tools.form || <div className="actions">
          <button className="btn btn-primary" onClick={() => backend.updatePost(p.id, { feedback: '' }).then(() => showToast(t('Back in Designs')))}><Icon name="review" size={18} />{t('Back to Designs')}</button>
          {tools.buttons}
        </div>}
        {tools.hint}
      </div>
    </article>
  )
}
