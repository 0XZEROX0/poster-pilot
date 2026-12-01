import { useEffect, useState } from 'react'
import { backend } from '../data/store'
import { choicesFor } from '../data/logic'
import type { Post, VersionPhotos, WebPhoto } from '../data/types'
import { t } from '../i18n'
import { Icon } from './ui'

/** How long the picker waits for the engine before it says so. */
const PATIENCE = 2 * 60 * 1000

/**
 * Shows every photo the website has for one item, so the person can choose the one the poster uses.
 * The engine looks them up when asked (about half a minute). `onPick` gets the full-size link.
 */
export function PhotoPicker({ post, index, current, busy, onPick }: { post: Post; index: number; current: string; busy: boolean; onPick: (src: string) => void }) {
  const [open, setOpen] = useState(false)
  const [askedAt, setAskedAt] = useState(0)
  const [chosen, setChosen] = useState('')
  const [, tick] = useState(0)
  const found = choicesFor(post, index)
  const answered = !!post.photoChoices && post.photoChoices.asked >= askedAt && !post.photoAsk
  const waiting = askedAt > 0 && !answered
  const late = waiting && Date.now() - askedAt > PATIENCE

  // Re-render now and then while waiting, so "taking longer" can show up.
  useEffect(() => {
    if (!waiting) return
    const id = setInterval(() => tick((n) => n + 1), 5000)
    return () => clearInterval(id)
  }, [waiting])

  async function ask() {
    const at = Date.now()
    setAskedAt(at)
    await backend.updatePost(post.id, { photoAsk: at })
  }
  function toggle() {
    const next = !open
    setOpen(next)
    if (next && !found && !waiting) void ask()
  }

  const grid = (photos: WebPhoto[]) => (
    <div className="photo-grid">
      {photos.map((p) => (
        <button key={p.src} type="button" className={`photo-pick${chosen === p.src ? ' chosen' : ''}${current === p.src ? ' current' : ''}`} onClick={() => setChosen(chosen === p.src ? '' : p.src)} aria-pressed={chosen === p.src}>
          <img src={p.thumb || p.src} alt="" loading="lazy" referrerPolicy="no-referrer" />
          {current === p.src && <span className="photo-tag">{t('In use')}</span>}
        </button>
      ))}
    </div>
  )

  let body = null
  if (open) {
    if (waiting || (!found && !answered)) {
      body = <p className="hint">{late ? t('The website check is taking longer than usual. It will show up here when it is done.') : t('Looking for this product on the website…')}</p>
    } else if (found?.error) {
      body = <p className="hint">{t('The website did not answer. Try again in a minute.')} <button type="button" className="link" onClick={ask}>{t('Retry')}</button></p>
    } else if (found && found.photos.length) {
      body = (
        <>
          <p className="hint">
            {found.photos.length === 1 ? t('The website has one photo of this product.') : `${t('Photos on the website')}: ${found.photos.length}`}
            {found.page && <> · <a href={found.page} target="_blank" rel="noreferrer">{found.product || t('Open on the website')}</a></>}
          </p>
          {grid(found.photos)}
        </>
      )
    } else if (found && found.near?.length) {
      body = (
        <>
          <p className="hint">{t('This exact product is not on the website. These are the closest ones:')}</p>
          {found.near.map((n) => (
            <div key={n.page || n.product} className="photo-near">
              <p className="small" dir="auto">{n.page ? <a href={n.page} target="_blank" rel="noreferrer">{n.product}</a> : n.product}</p>
              {grid(n.photos)}
            </div>
          ))}
        </>
      )
    } else {
      body = <p className="hint">{t('The website has no photos of this product.')}</p>
    }
  }

  return (
    <div className="photo-picker">
      <button type="button" className="btn btn-ghost btn-small" onClick={toggle} aria-expanded={open}>
        <Icon name="image" size={16} />{open ? t('Hide website photos') : t('Choose a photo from the website')}
      </button>
      {body}
      {open && chosen && (
        <div className="photo-actions">
          <button type="button" className="btn btn-primary" disabled={busy} onClick={() => onPick(chosen)}><Icon name="check" size={18} />{t('Use this photo')}</button>
          <button type="button" className="btn btn-ghost" onClick={() => setChosen('')}>{t('Cancel')}</button>
        </div>
      )}
      {open && answered && found && !found.error && <button type="button" className="link small" onClick={ask}>{t('Look again')}</button>}
    </div>
  )
}

/**
 * The website photos of one product looked up by its name (a part of a PC build, which is not an item of the post),
 * so the person can choose the photo the poster uses for it. Uses the same per-person website lookup as New offer.
 */
export function NamePhotoPicker({ name, current, busy, onPick }: { name: string; current: string; busy: boolean; onPick: (src: string) => void }) {
  const [open, setOpen] = useState(false)
  const [askedAt, setAskedAt] = useState(0)
  const [state, setState] = useState<VersionPhotos | null>(null)
  const [error, setError] = useState('')
  const [chosen, setChosen] = useState('')
  const [, tick] = useState(0)

  useEffect(() => {
    if (!open || !askedAt || !backend.versionPhotos) return
    setState(null)
    setError('')
    return backend.versionPhotos(name, setState, setError)
  }, [open, askedAt, name])

  const answered = !!state && state.answered >= state.asked && !!state.choice
  const waiting = open && !answered && !error
  const late = waiting && askedAt > 0 && Date.now() - askedAt > PATIENCE
  useEffect(() => {
    if (!waiting) return
    const id = setInterval(() => tick((n) => n + 1), 5000)
    return () => clearInterval(id)
  }, [waiting])

  if (!backend.versionPhotos) return null
  function toggle() {
    const next = !open
    setOpen(next)
    if (next && !answered) setAskedAt(Date.now())
  }
  const grid = (photos: WebPhoto[]) => (
    <div className="photo-grid">
      {photos.map((p) => (
        <button key={p.src} type="button" className={`photo-pick${chosen === p.src ? ' chosen' : ''}${current === p.src ? ' current' : ''}`} onClick={() => setChosen(chosen === p.src ? '' : p.src)} aria-pressed={chosen === p.src}>
          <img src={p.thumb || p.src} alt="" loading="lazy" referrerPolicy="no-referrer" />
          {current === p.src && <span className="photo-tag">{t('In use')}</span>}
        </button>
      ))}
    </div>
  )
  const near = (list: { product: string; page: string; photos: WebPhoto[] }[]) => list.map((n) => (
    <div key={n.page || n.product} className="photo-near">
      <p className="small" dir="auto">{n.page ? <a href={n.page} target="_blank" rel="noreferrer">{n.product}</a> : n.product}</p>
      {grid(n.photos)}
    </div>
  ))

  const c = state?.choice
  let body = null
  if (open) {
    if (error) body = <p className="hint bad">{error}</p>
    else if (waiting) body = <p className="hint">{late ? t('The website check is taking longer than usual. It will show up here when it is done.') : t('Looking for this product on the website…')}</p>
    else if (c?.error) body = <p className="hint">{t('The website did not answer. Try again in a minute.')} <button type="button" className="link" onClick={() => setAskedAt(Date.now())}>{t('Retry')}</button></p>
    else if (c && c.photos.length) {
      body = (
        <>
          <p className="hint">
            {c.photos.length === 1 ? t('The website has one photo of this product.') : `${t('Photos on the website')}: ${c.photos.length}`}
            {c.page && <> · <a href={c.page} target="_blank" rel="noreferrer">{c.product || t('Open on the website')}</a></>}
          </p>
          {grid(c.photos)}
        </>
      )
    } else if (c && c.near?.length) body = <><p className="hint">{t('This exact product is not on the website. These are the closest ones:')}</p>{near(c.near)}</>
    else body = <p className="hint">{t('The website has no photos of this product.')}</p>
  }

  return (
    <div className="photo-picker">
      <button type="button" className="btn btn-ghost btn-small" onClick={toggle} aria-expanded={open}>
        <Icon name="image" size={16} />{open ? t('Hide website photos') : t('Choose a photo from the website')}
      </button>
      {body}
      {open && chosen && (
        <div className="photo-actions">
          <button type="button" className="btn btn-primary" disabled={busy} onClick={() => { onPick(chosen); setChosen(''); setOpen(false) }}><Icon name="check" size={18} />{t('Use this photo')}</button>
          <button type="button" className="btn btn-ghost" onClick={() => setChosen('')}>{t('Cancel')}</button>
        </div>
      )}
      {open && answered && c && !c.error && <button type="button" className="link small" onClick={() => setAskedAt(Date.now())}>{t('Look again')}</button>}
    </div>
  )
}
