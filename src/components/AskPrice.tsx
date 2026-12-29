import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { askBody, asks, useMyAsks, useOpenAsks, type Ask } from '../data/asks'
import { grants, type Build } from '../data/builder'
import { chime } from '../data/chime'
import { track } from '../data/activity'
import { money, parseMoney } from '../data/prices'
import { nameOf, useProfiles } from '../data/profiles'
import { allowed, myId } from '../data/store'
import { t, tn } from '../i18n'
import { Sheet } from './Sheet'
import { Avatar, Icon, agoLabel, showToast } from './ui'

const denied = (e: unknown) => (e as { code?: string }).code === 'permission-denied'
/** The demo has nobody else: there the person sees and answers their own requests. */
const me = () => myId() || 'demo-you'
const demo = () => !myId()
const whoAsked = (a: Ask) => nameOf(a.by, a.byName) || t('Someone')

/** How often the sound plays again while a request waits on screen, and how many times at most. */
const AGAIN_MS = 30_000
const MAX_RINGS = 4

/** The window to ask the managers for a better price for the quote on screen. */
export function AskPriceSheet({ build, given, total, onClose }: { build: Build; given: number; total: number; onClose: () => void }) {
  const [note, setNote] = useState('')
  const [want, setWant] = useState('')
  const [busy, setBusy] = useState(false)
  const wanted = parseMoney(want)
  async function send() {
    if (busy) return
    setBusy(true)
    try {
      await asks.send(askBody(build, given, { note, want: wanted ?? 0 }))
      track('builder', 'quote.ask', { what: `${build.customer.trim() || t('No name')} · ${money(total)} EGP`, note: note.trim() })
      showToast(t('Sent. The managers hear a sound and see your request now.'))
      onClose()
    } catch (e) {
      showToast(denied(e) ? t('Your role does not allow this. Make sure the latest rules are published in Firebase.') : t('Could not send. Check the connection.'))
      setBusy(false)
    }
  }
  return (
    <Sheet title={t('Ask for a better price')} onClose={onClose}
      footer={<><button className="btn" onClick={onClose}>{t('Cancel')}</button><button className="btn btn-primary" disabled={busy || wanted === undefined} onClick={send}><Icon name="bell" size={18} />{t('Send to the managers')}</button></>}>
      <div className="form">
        <p className="hint">{tn('Everyone who gets better price requests sees this quote (%n EGP) with a sound, and can give an extra discount or say there is no better price. You hear their answer.', { n: money(total) })}</p>
        {build.vat && <p className="hint">{t('Prices here are before VAT. VAT is added again after any discount.')}</p>}
        <label><span>{t('Price the customer asks for (optional)')}</span><input inputMode="numeric" value={want} placeholder={money(total)} onChange={(e) => setWant(e.target.value)} /></label>
        {wanted === undefined && <small className="bad-text">{t('Type a number.')}</small>}
        <label><span>{t('Note (optional)')}</span><textarea rows={3} dir="auto" value={note} autoFocus onChange={(e) => setNote(e.target.value)} placeholder={t('For example: the customer found it cheaper at another shop, or will buy today if we lower it')} /></label>
      </div>
    </Sheet>
  )
}

/** In the Builder: the person's own request still waiting for an answer, with a way to take it back. */
export function AskWaiting() {
  const mine = useMyAsks(allowed('quotes.ask') ? me() : undefined).filter((a) => a.open)
  if (!mine.length) return null
  const a = mine[0]
  return (
    <div className="ask-waiting" role="status">
      <span className="live-dot" aria-hidden="true" />
      <span>{t('Waiting for a manager to answer your price request…')}</span>
      <button className="link" onClick={() => asks.cancel(a).then(() => showToast(t('Request taken back.'))).catch(() => showToast(t('Could not save. Try again.')))}>{t('Take it back')}</button>
    </div>
  )
}

/** The quote someone asked about, and the manager's answer: an extra discount or no better price. */
function AnswerSheet({ ask, onClose }: { ask: Ask; onClose: () => void }) {
  const canGive = allowed('quotes.discount')
  const [value, setValue] = useState('')
  const [reply, setReply] = useState('')
  const [busy, setBusy] = useState(false)
  const [already, setAlready] = useState(0)
  useEffect(() => grants.watch(ask.by, (g) => setAlready(g?.amount ?? 0)), [ask.by])
  const amount = parseMoney(value)
  const gap = ask.want > 0 ? ask.total - ask.want : 0
  async function answer(give: number) {
    if (busy) return
    setBusy(true)
    try {
      // The discount goes into their quote first, like one given from Live quotes; then the request is closed.
      if (give > 0) await grants.give(ask.by, give, whoAsked(ask))
      await asks.answer(ask, give, reply)
      track('builder', 'quote.ask_answer', { what: `${whoAsked(ask)}${ask.customer ? ` · ${ask.customer}` : ''}`, note: give > 0 ? `${money(give)} EGP${reply.trim() ? ` · ${reply.trim()}` : ''}` : `${t('No better price')}${reply.trim() ? ` · ${reply.trim()}` : ''}` })
      showToast(give > 0 ? t('Discount sent. It shows in their quote now.') : t('Answer sent.'))
      onClose()
    } catch (e) {
      showToast(denied(e) ? t('Someone else already answered, or your role does not allow this.') : t('Could not save. Check the connection.'))
      setBusy(false)
    }
  }
  return (
    <Sheet title={tn('%name asks for a better price', { name: whoAsked(ask) })} onClose={onClose}
      footer={<>
        <button className="btn" disabled={busy} onClick={() => answer(0)}>{t('No better price')}</button>
        {canGive && <button className="btn btn-primary" disabled={busy || !amount || amount <= 0} onClick={() => answer(amount ?? 0)}>{t('Give discount')}</button>}
      </>}>
      <p className="live-head">{agoLabel(ask.at)}{ask.customer ? ` · ${ask.customer}` : ''}</p>
      {ask.note && <p className="ask-note" dir="auto">“{ask.note}”</p>}
      <ul className="changes live-lines">
        {ask.lines.map((l, i) => (
          <li key={i}><div className="live-line"><span dir="auto">{l.n}{l.q > 1 ? ` ×${l.q}` : ''}</span><b>{money(l.p)}</b></div></li>
        ))}
      </ul>
      <div className="bl-sum live-sum">
        <div><span>{t('Price')}</span><b>{money(ask.subtotal)}</b></div>
        <div><span>{t('Discount')}</span><b>{money(ask.subtotal - ask.total)}</b></div>
        <div className="bl-grand"><span>{t('TOTAL')}</span><b>{money(ask.total)}</b></div>
        {ask.want > 0 && <div className="ask-want"><span>{t('Customer asks for')}</span><b>{money(ask.want)}{gap > 0 ? ` (−${money(gap)})` : ''}</b></div>}
      </div>
      <div className="form ask-sheet-form">
        {canGive ? (
          <label className="bl-extra"><span>{t('Extra discount from you')}</span><input inputMode="numeric" value={value} placeholder={gap > 0 ? String(gap) : '0'} autoFocus onChange={(e) => setValue(e.target.value)} /></label>
        ) : <p className="hint">{t('Your role cannot give a discount. You can still answer that there is no better price.')}</p>}
        {already > 0 && <small className="muted">{tn('An extra discount of %n is already on this quote. What you give replaces it.', { n: money(already) })}</small>}
        <label><span>{t('Reply (optional)')}</span><textarea rows={2} dir="auto" value={reply} onChange={(e) => setReply(e.target.value)} placeholder={t('For example: this is the lowest, or OK for today only')} /></label>
      </div>
    </Sheet>
  )
}

/** Every open request, for someone who gets them (from the Builder or the small reminder on screen). */
export function AskListSheet({ onClose }: { onClose: () => void }) {
  useProfiles()
  const list = useOpenAsks(allowed('quotes.asks')).filter((a) => demo() || a.by !== me())
  const [answering, setAnswering] = useState<Ask | null>(null)
  if (answering) return <AnswerSheet ask={answering} onClose={() => setAnswering(null)} />
  return (
    <Sheet title={t('Better price requests')} onClose={onClose}>
      {list.length === 0 ? <p className="muted">{t('No requests waiting.')}</p> : (
        <ul className="changes">
          {list.map((a) => (
            <li key={a.id} className="saved-quote">
              <Avatar uid={a.by} name={whoAsked(a)} />
              <button className="saved-open" onClick={() => setAnswering(a)}>
                <span className="row-title" dir="auto">{whoAsked(a)}</span>
                <span className="muted" dir="auto">{[a.customer, a.note, agoLabel(a.at)].filter(Boolean).join(' · ')}</span>
              </button>
              <b className="saved-total">{money(a.total)}</b>
            </li>
          ))}
        </ul>
      )}
    </Sheet>
  )
}

/**
 * On every page: a sound and a card on screen when someone asks for a better price (for those who get requests),
 * and when the answer to one's own request comes back. A request rings again every 30 seconds, up to four times,
 * until someone answers it or the person presses Later; then a small reminder stays in the corner.
 */
export function AskAlerts() {
  useProfiles()
  const gets = allowed('quotes.asks')
  const open = useOpenAsks(gets).filter((a) => demo() || a.by !== me())
  const mine = useMyAsks(allowed('quotes.ask') ? me() : undefined).filter((a) => !a.open && a.answer !== 'cancelled')
  const [later, setLater] = useState<Set<string>>(() => new Set())
  const [answering, setAnswering] = useState<Ask | null>(null)
  const [listing, setListing] = useState(false)
  const rings = useRef(new Map<string, number>())
  const heard = useRef(new Set<string>())
  const stopRinging = (id: string) => { rings.current.set(id, MAX_RINGS) }

  const waiting = open.filter((a) => !later.has(a.id))
  // A new request rings at once; the ones still on screen ring again every 30 seconds, a few times.
  const ids = waiting.map((a) => `${a.id}:${a.at}`).join()
  useEffect(() => {
    if (!ids) return
    const now = Date.now()
    let fresh = false
    for (const x of ids.split(',')) {
      const [id, at] = x.split(':')
      if (rings.current.has(id)) continue
      // A request found long after it was sent (the app was closed) shows without ringing again and again.
      const old = now - Number(at) > 15 * 60_000
      rings.current.set(id, old ? MAX_RINGS : 1)
      if (!old) fresh = true
    }
    if (fresh) chime('ask')
    const timer = setInterval(() => {
      let any = false
      for (const x of ids.split(',')) {
        const id = x.split(':')[0]
        const n = rings.current.get(id) ?? MAX_RINGS
        if (n < MAX_RINGS) { rings.current.set(id, n + 1); any = true }
      }
      if (any) chime('ask')
    }, AGAIN_MS)
    return () => clearInterval(timer)
  }, [ids])

  // An answer to one's own request: one sound.
  const answered = mine.map((a) => a.id).join()
  useEffect(() => {
    if (!answered) return
    const fresh = answered.split(',').filter((id) => !heard.current.has(id))
    fresh.forEach((id) => heard.current.add(id))
    if (fresh.length) chime('answer')
  }, [answered])

  // The tab's title says a request is waiting, so it shows even when another window is in front.
  const count = waiting.length
  useEffect(() => {
    if (!count) return
    const base = document.title
    const flag = `(${count}) ${t('Price request')}`
    let on = true
    const timer = setInterval(() => { document.title = on ? flag : base; on = !on }, 1500)
    return () => { clearInterval(timer); document.title = base }
  }, [count])

  if (!open.length && !mine.length && !answering && !listing) return null
  const hidden = open.filter((a) => later.has(a.id)).length

  return createPortal(
    <>
      <div className="ask-stack" role="region" aria-label={t('Better price requests')}>
        {mine.map((a) => (
          <div key={a.id} className={`ask-card ${a.answer === 'given' ? 'good' : 'no'}`} role="alert">
            <Avatar uid={a.answeredBy} name={a.answeredByName || t('Someone')} size={36} />
            <div className="ask-body">
              <b dir="auto">{a.answer === 'given' ? tn('%name gave %n EGP off', { name: a.answeredByName || t('Someone'), n: money(a.amount) }) : tn('%name: no better price', { name: a.answeredByName || t('Someone') })}</b>
              <span className="muted" dir="auto">{a.customer ? `${a.customer} · ` : ''}{a.answer === 'given' ? t('It is in your quote now.') : tn('The quote stays at %n EGP.', { n: money(a.total) })}</span>
              {a.reply && <span className="ask-note" dir="auto">“{a.reply}”</span>}
            </div>
            <button className="btn btn-primary" onClick={() => asks.seen(a).catch(() => {})}>{t('OK')}</button>
          </div>
        ))}
        {waiting.slice(0, 3).map((a) => (
          <div key={a.id} className="ask-card ask-new" role="alert">
            <Avatar uid={a.by} name={whoAsked(a)} size={36} />
            <div className="ask-body">
              <b dir="auto">{tn('%name asks for a better price', { name: whoAsked(a) })}</b>
              <span className="muted" dir="auto">{[a.customer, `${money(a.total)} EGP`, a.want > 0 ? `${t('Customer asks for')} ${money(a.want)}` : ''].filter(Boolean).join(' · ')}</span>
              {a.note && <span className="ask-note" dir="auto">“{a.note}”</span>}
            </div>
            <div className="ask-btns">
              <button className="btn btn-primary" onClick={() => { stopRinging(a.id); setAnswering(a) }}>{t('Answer')}</button>
              <button className="btn btn-ghost" onClick={() => setLater((s) => new Set(s).add(a.id))}>{t('Later')}</button>
            </div>
          </div>
        ))}
        {(hidden > 0 || waiting.length > 3) && (
          <button className="ask-pill" onClick={() => setListing(true)}><Icon name="bell" size={16} />{tn('%n price requests waiting', { n: hidden + Math.max(0, waiting.length - 3) })}</button>
        )}
      </div>
      {answering && <AnswerSheet ask={answering} onClose={() => setAnswering(null)} />}
      {listing && <AskListSheet onClose={() => setListing(false)} />}
    </>,
    document.body,
  )
}

/** For the Builder's top: how many requests wait, for those who get them. */
export function useWaitingAsks() {
  return useOpenAsks(allowed('quotes.asks')).filter((a) => demo() || a.by !== me()).length
}
