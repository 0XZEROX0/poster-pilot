import { useState } from 'react'
import { offerOf, stageOf } from '../data/logic'
import { allowed, backend, myName, ownOffer } from '../data/store'
import type { Post } from '../data/types'
import { t } from '../i18n'
import { showToast } from './ui'

/** A post Facebook already holds (scheduled or posted): its schedule has to be cancelled first. */
export const onFacebook = (p: Post) => /^scheduled/i.test(p.fbStatus) || p.fbPostId !== ''

/**
 * Whether this person may send the post back to its maker, with a note. Someone who approves offers may, for
 * anyone's offer but their own, while it waits for approval and also after it was approved (its design is being
 * made, waits under Designs, or waits in the Planner), as long as it is not on Facebook. Sending back an approved
 * post takes its design approval away too, which needs 'Approve designs'.
 */
export function maySendBack(p: Post) {
  if (p.kind || ownOffer(p) || !allowed('offers.approve') || onFacebook(p)) return false
  const stage = stageOf(p)
  if (stage === 'offer') return offerOf(p) === 'waiting'
  if (stage === 'posted' || stage === 'skipped') return false
  return p.feedback === '' || allowed('designs.approve')
}

/** Sends the post back to its maker: it goes to "Sent back" with the note, and waits until they send it again. */
export const sendBack = (p: Post, note: string) =>
  backend.updatePost(p.id, { offer: 'Rejected', offerBy: myName(), offerNote: note.trim(), ...(p.feedback !== '' ? { feedback: '' as const } : {}) })
    .then(() => showToast(t('Offer sent back')))

/**
 * The Send back button and the note it asks for. `button` goes with the card's other buttons; while the note is
 * being written, `form` is shown in place of them.
 */
export function useSendBack(p: Post) {
  const [note, setNote] = useState<string | null>(null)
  const may = maySendBack(p)
  const button = may && <button className="btn" onClick={() => setNote('')}>{t('Send back')}</button>
  const form = may && note !== null && (
    <>
      <label><span>{t('Why is it sent back?')}</span><textarea dir="auto" rows={2} value={note} autoFocus onChange={(e) => setNote(e.target.value)} /></label>
      <div className="actions">
        <button className="btn btn-danger" onClick={() => sendBack(p, note).then(() => setNote(null))}>{t('Send back')}</button>
        <button className="btn btn-ghost" onClick={() => setNote(null)}>{t('Cancel')}</button>
      </div>
    </>
  )
  return { button, form }
}
