import { useState } from 'react'
import { offerOf, stageOf, titleOf } from '../data/logic'
import { nameOf, useProfiles } from '../data/profiles'
import { allowed, backend, myId, myName, ownOffer } from '../data/store'
import { tasks } from '../data/tasks'
import type { Post } from '../data/types'
import { t, tn } from '../i18n'
import { showToast } from './ui'

/** A post Facebook already holds (scheduled or posted): its schedule has to be cancelled first. */
export const onFacebook = (p: Post) => /^scheduled/i.test(p.fbStatus) || p.fbPostId !== ''

/**
 * Whether this person may send the post back, with a note. Someone who approves offers may, for anyone's offer
 * but their own, while it waits for approval and also after it was approved (its design is being made, waits
 * under Designs, or waits in the Planner), as long as it is not on Facebook. Sending back an approved post takes
 * its design approval away too, which needs 'Approve designs'.
 */
export function maySendBack(p: Post) {
  if (p.kind || ownOffer(p) || !allowed('offers.approve') || onFacebook(p)) return false
  const stage = stageOf(p)
  if (stage === 'offer') return offerOf(p) === 'waiting'
  if (stage === 'posted' || stage === 'skipped') return false
  return p.feedback === '' || allowed('designs.approve')
}

/** Choosing who gets it, and telling them under their bell, is its own permission. */
export const mayChoose = () => allowed('offers.approve')

/** Sends the post back: it goes to "Sent back" with the note, and waits until it is sent again. */
export const sendBack = (p: Post, note: string) =>
  backend.updatePost(p.id, { offer: 'Rejected', offerBy: myName(), offerNote: note.trim(), ...(p.feedback !== '' ? { feedback: '' as const } : {}) })

/** Sends the post back and tells `to` (a member's id, or '' for nobody) under their bell. */
export async function sendTo(p: Post, to: string, note: string) {
  await sendBack(p, note)
  if (!to || !mayChoose()) return showToast(t('Offer sent back'))
  try {
    await tasks.send({ app: 'designs', ref: p.id, title: titleOf(p), note, to, toName: nameOf(to) })
    showToast(tn('Sent to %name', { name: nameOf(to) || t('Someone') }))
  } catch {
    showToast(t('Sent back, but the notification could not be sent.'))
  }
}

/** The people who can be picked: everyone with a profile but the sender, A to Z. */
export function useMembers(): { uid: string; name: string }[] {
  const profiles = useProfiles()
  return [...profiles].filter(([uid, x]) => uid !== myId() && x.name).map(([uid, x]) => ({ uid, name: x.name })).sort((a, b) => a.name.localeCompare(b.name))
}

/**
 * The Send to button, and the member and note it asks for. `button` goes with the card's other buttons; while
 * the form is open, `form` is shown in place of them. Without 'Send designs to a member' it only sends back.
 */
export function useSendTo(p: Post) {
  const [open, setOpen] = useState(false)
  const members = useMembers()
  const maker = members.some((m) => m.uid === p.createdBy) ? p.createdBy ?? '' : ''
  const [to, setTo] = useState(maker)
  const [note, setNote] = useState('')
  const may = maySendBack(p)
  const choose = mayChoose()
  const label = choose ? 'Send to' : 'Send back'
  const start = () => { setTo(maker); setNote(''); setOpen(true) }
  const button = may && <button className="btn" onClick={start}>{t(label)}</button>
  const form = may && open && (
    <div className="form send-to">
      {choose && (
        <label><span>{t('Send to')}</span>
          <select value={to} onChange={(e) => setTo(e.target.value)}>
            <option value="">{t('Nobody, only send it back')}</option>
            {members.map((m) => <option key={m.uid} value={m.uid}>{m.uid === p.createdBy ? `${m.name} (${t('made it')})` : m.name}</option>)}
          </select>
        </label>
      )}
      <label><span>{t(choose ? 'What should they look at?' : 'Why is it sent back?')}</span><textarea dir="auto" rows={2} value={note} autoFocus onChange={(e) => setNote(e.target.value)} /></label>
      <div className="actions">
        <button className="btn btn-danger" onClick={() => (choose ? sendTo(p, to, note) : sendBack(p, note).then(() => showToast(t('Offer sent back')))).then(() => setOpen(false))}>{t(label)}</button>
        <button className="btn btn-ghost" onClick={() => setOpen(false)}>{t('Cancel')}</button>
      </div>
    </div>
  )
  return { button, form }
}

/** For the many-at-once bar: send back, and tell the maker when the person may choose. */
export const sendToMaker = (p: Post) => sendBack(p, '').then(() => (mayChoose() && p.createdBy && p.createdBy !== myId() ? tasks.send({ app: 'designs', ref: p.id, title: titleOf(p), note: '', to: p.createdBy, toName: nameOf(p.createdBy, p.createdByName) }).catch(() => {}) : undefined))
