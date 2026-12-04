import { useState } from 'react'
import { offerOf, stageOf } from '../data/logic'
import { allowed, backend, myId, myName } from '../data/store'
import type { Post } from '../data/types'
import { t } from '../i18n'
import { Icon, showToast } from './ui'

/**
 * "Redo with instructions": on a design that was sent back, the person types what is wrong ("scale the CPU up a little",
 * "the cut-out should include the case with the power supply"). The poster workflow gives the note and the poster to
 * Claude, which turns it into poster settings (size, position, front or back, cut-out), and makes the design again with
 * them. The post goes back to waiting for offer approval, like Send again.
 */
export const mayRedoNote = (p: Post) => !p.kind && allowed('designs.redonote') && stageOf(p) === 'offer' && offerOf(p) === 'rejected'

export const sendRedoNote = (p: Post, note: string) =>
  backend.updatePost(p.id, { redoAsk: { note: note.trim().slice(0, 1000), at: Date.now(), by: myId(), byName: myName() }, offer: '', feedback: 'Redo' })

/** The button and, while it is open, the note box that takes the place of the card's other buttons. */
export function useRedoNote(p: Post) {
  const [open, setOpen] = useState(false)
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const may = mayRedoNote(p)
  const send = () => {
    setBusy(true)
    sendRedoNote(p, note)
      .then(() => { showToast(t('Making the design again with your note')); setOpen(false); setNote('') })
      .catch(() => showToast(t('Could not send the note. Try again.')))
      .finally(() => setBusy(false))
  }
  const button = may && <button className="btn" onClick={() => { setNote(''); setOpen(true) }}><Icon name="redo" size={18} />{t('Redo with instructions')}</button>
  const form = may && open && (
    <div className="form send-to">
      <label><span>{t('What should change in the design?')}</span>
        <textarea dir="auto" rows={3} maxLength={1000} value={note} autoFocus placeholder={t('For example: scale the CPU up a little')} onChange={(e) => setNote(e.target.value)} />
      </label>
      <p className="hint">{t('Claude reads your note and the poster, and the design is made again. It then waits for offer approval.')}</p>
      <div className="actions">
        <button className="btn btn-primary" disabled={busy || !note.trim()} onClick={send}><Icon name="redo" size={18} />{t('Redo with instructions')}</button>
        <button className="btn btn-ghost" onClick={() => setOpen(false)}>{t('Cancel')}</button>
      </div>
    </div>
  )
  return { button, form }
}

/** What the poster workflow made of the latest note: shown on the card until a newer note is sent. */
export function RedoNoteResult({ post: p }: { post: Post }) {
  const ask = p.redoAsk
  if (!ask || !ask.note) return null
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
