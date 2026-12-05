import { useState } from 'react'
import { allowed, myId, myName } from '../data/store'
import type { Post } from '../data/types'
import { t } from '../i18n'
import { onFacebook } from './SendTo'
import { Icon } from './ui'

/**
 * Redo, with an optional note. With "Redo with instructions" (designs.redonote), pressing Redo opens a box: the
 * person types what is wrong ("scale the CPU up a little", "the cut-out should include the case with the power
 * supply") or leaves it empty. With a note, the poster workflow gives the note and the poster to Claude, which turns it
 * into poster settings (size, position, front or back, cut-out), and makes the design again with them. Empty, it is a
 * plain Redo (for example after changing the items). Without the permission, Redo works at once as before.
 * A sent-back design goes back to waiting for offer approval.
 */
export const mayNote = (p: Post) => !p.kind && allowed('designs.redonote') && !onFacebook(p)

/** The fields a note adds to the Redo. */
export const noteFields = (p: Post, note: string): Partial<Post> => ({
  redoAsk: { note: note.trim().slice(0, 1000), at: Date.now(), by: myId(), byName: myName() },
  feedback: 'Redo',
  ...(p.offer === 'Rejected' ? { offer: '' as const } : {}),
})

type RedoOptions = {
  /** The button's text and look. */
  label?: string
  className?: string
  /** Whether Redo without a note is allowed here (a sent-back offer only for its maker or the owner). */
  plainOk?: boolean
}

/**
 * The Redo button and, while it is open, the note box that takes the place of the card's other buttons.
 * `run(extra)` does the Redo itself; `extra` holds the note fields when a note was typed.
 */
export function useRedo(p: Post, run: (extra?: Partial<Post>) => Promise<unknown> | void, { label = 'Redo', className = 'btn', plainOk = true }: RedoOptions = {}) {
  const [open, setOpen] = useState(false)
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const withNote = mayNote(p)
  const go = (extra?: Partial<Post>) => {
    setBusy(true)
    Promise.resolve(run(extra)).then(() => { setOpen(false); setNote('') }, () => {}).finally(() => setBusy(false))
  }
  if (!withNote) return { button: plainOk ? <button className={className} onClick={() => go()}><Icon name="redo" size={18} />{t(label)}</button> : null, form: null }
  const button = <button className={className} onClick={() => { setNote(''); setOpen(true) }}><Icon name="redo" size={18} />{t(label)}</button>
  const empty = !note.trim()
  const form = open && (
    <div className="form send-to">
      <label><span>{t('What should change in the design? (optional)')}</span>
        <textarea dir="auto" rows={3} maxLength={1000} value={note} autoFocus placeholder={t('For example: scale the CPU up a little')} onChange={(e) => setNote(e.target.value)} />
      </label>
      <p className="hint">{t(empty ? (plainOk ? 'Leave it empty to just make the design again.' : 'Type what should change.') : 'Claude reads your note and the poster, and the design is made again with it.')}</p>
      <div className="actions">
        <button className="btn btn-primary" disabled={busy || (empty && !plainOk)} onClick={() => go(empty ? undefined : noteFields(p, note))}><Icon name="redo" size={18} />{t(empty ? 'Redo' : 'Redo with instructions')}</button>
        <button className="btn btn-ghost" onClick={() => setOpen(false)}>{t('Cancel')}</button>
      </div>
    </div>
  )
  return { button, form }
}

/** What the poster workflow made of the latest note, for 3 days after it was sent. */
export function RedoNoteResult({ post: p }: { post: Post }) {
  const ask = p.redoAsk
  const [now] = useState(() => Date.now())
  if (!ask || !ask.note || now - Number(ask.at || 0) > 3 * 86400000) return null
  const tw = p.tweaks
  const read = tw && String(tw.askAt ?? '') === String(ask.at)
  return (
    <div className="hint redo-note-result" dir="auto">
      <b>{t('Your note')}:</b> {ask.note}
      {!read && <><br /><span className="muted">{t('Waiting for the design to be made again…')}</span></>}
      {read && tw.summary && <><br /><b>{t('What was changed')}:</b> {tw.summary}</>}
      {read && tw.cannot && <><br /><b>{t('What could not be done')}:</b> {tw.cannot}</>}
    </div>
  )
}
