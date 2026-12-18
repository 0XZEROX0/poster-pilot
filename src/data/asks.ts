import { getAuth } from 'firebase/auth'
import { addDoc, collection, doc, limit, onSnapshot, query, serverTimestamp, updateDoc, where, type DocumentData } from 'firebase/firestore'
import { useEffect, useState } from 'react'
import { firestore } from './firebase'
import { myNameFor } from './profiles'
import { totals, type Build } from './builder'

// Asking for a better price from the Builder: the person building a quote asks the managers whether there is a
// better price or a discount for the customer. Every member whose role has 'Get better price requests' hears a
// sound and sees the request on screen at once; the first one to answer gives an extra discount (it goes into the
// quote, like one given from Live quotes) or says there is no better price, with a short reply. The person who asked
// hears a sound and sees the answer.
//
//   asks/{auto id}  { by, byName, customer, lines: [{n, q, p}], subtotal, total, want, note, at, open, seen,
//                     answer: '' | 'given' | 'no' | 'cancelled', amount, reply, answeredBy, answeredByName, answeredAt }
//
// Reads: managers listen only to open requests (open == true), the asker only to their own they have not seen
// answered (by == me, seen == false). Both are tiny and stay on while the app is in the background, so the sound
// still plays when the app is not the window in front.

export const ANSWERS = ['given', 'no', 'cancelled'] as const
export type Answer = '' | (typeof ANSWERS)[number]
/** One product as the manager sees it: name, how many, the row's price (EGP). */
export type AskLine = { n: string; q: number; p: number }
export const MAX_ASK_LINES = 40

export type Ask = {
  id: string
  by: string
  byName: string
  customer: string
  lines: AskLine[]
  /** The quote's price before any discount, and its total with the discounts already in it. */
  subtotal: number
  total: number
  /** The total the customer is asking for, 0 when not said. */
  want: number
  note: string
  at: number
  open: boolean
  seen: boolean
  answer: Answer
  /** The extra discount given (EGP), 0 when none. */
  amount: number
  reply: string
  answeredBy: string
  answeredByName: string
  answeredAt: number
}

const millis = (v: unknown) => (typeof v === 'number' ? v : (v as { toMillis?: () => number } | null)?.toMillis?.() ?? Date.now())
const str = (v: unknown, n = 1000) => (typeof v === 'string' ? v.slice(0, n) : '')
const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? Math.round(v) : 0)

export function toAsk(id: string, d: DocumentData): Ask {
  return {
    id, by: str(d.by, 128), byName: str(d.byName, 200), customer: str(d.customer, 200),
    lines: Array.isArray(d.lines) ? d.lines.filter((x: unknown) => x && typeof x === 'object').slice(0, MAX_ASK_LINES).map((x: Record<string, unknown>) => ({ n: str(x.n, 300), q: Math.max(1, num(x.q)), p: num(x.p) })) : [],
    subtotal: num(d.subtotal), total: num(d.total), want: num(d.want), note: str(d.note), at: millis(d.at),
    open: d.open === true, seen: d.seen === true,
    answer: (ANSWERS as readonly string[]).includes(str(d.answer)) ? (d.answer as Answer) : '',
    amount: num(d.amount), reply: str(d.reply), answeredBy: str(d.answeredBy, 128), answeredByName: str(d.answeredByName, 200),
    answeredAt: d.answeredAt ? millis(d.answeredAt) : 0,
  }
}

/** What is sent when asking: the quote as it is now, and what the person wants to say. */
export function askBody(b: Build, given: number, x: { note: string; want: number }) {
  const lines = b.lines.filter((l) => l.name)
  const sum = totals(lines, b.extra + given, b.buildDiscount)
  return {
    customer: b.customer.trim().slice(0, 200),
    lines: lines.slice(0, MAX_ASK_LINES).map((l) => ({ n: l.name.slice(0, 300), q: Math.max(1, Math.round(l.qty) || 1), p: Math.max(0, Math.round((l.alone ?? l.in ?? 0) * l.qty)) })),
    subtotal: Math.max(0, Math.round(sum.subtotal)), total: Math.max(0, Math.round(sum.total)),
    want: Math.max(0, Math.round(x.want) || 0), note: x.note.trim().slice(0, 1000),
  }
}

/** The answer a manager gives: an extra discount (more than 0) or no better price, with an optional reply. */
export const answerPatch = <T>(amount: number, reply: string, who: { uid: string; name: string }, now: T) => ({
  open: false, answer: amount > 0 ? 'given' : 'no', amount: amount > 0 ? Math.round(amount) : 0, reply: reply.trim().slice(0, 1000),
  answeredBy: who.uid, answeredByName: who.name.slice(0, 200), answeredAt: now,
})

/** Newest first. */
const newest = (l: Ask[]) => [...l].sort((a, b) => b.at - a.at)

type Me = { uid: string; name: string }
function me(): Me {
  if (!firestore) return { uid: 'demo-you', name: 'You' }
  const u = getAuth(firestore.app).currentUser
  return { uid: u?.uid ?? '', name: myNameFor(u) }
}

export interface AskBackend {
  /** Every open request (for the managers). */
  watchOpen(onData: (l: Ask[]) => void, onError: (e: Error) => void): () => void
  /** The person's own requests they have not yet seen answered. */
  watchMine(uid: string, onData: (l: Ask[]) => void, onError: (e: Error) => void): () => void
  send(body: ReturnType<typeof askBody>): Promise<void>
  answer(a: Ask, amount: number, reply: string): Promise<void>
  /** The asker read the answer. */
  seen(a: Ask): Promise<void>
  /** The asker takes the request back before anyone answered. */
  cancel(a: Ask): Promise<void>
}

function firestoreAsks(fs: NonNullable<typeof firestore>): AskBackend {
  const col = collection(fs, 'asks')
  return {
    watchOpen(onData, onError) {
      return onSnapshot(query(col, where('open', '==', true), limit(30)), (s) => onData(newest(s.docs.map((d) => toAsk(d.id, d.data())))), onError)
    },
    watchMine(uid, onData, onError) {
      // Two equal-to filters need no special index.
      return onSnapshot(query(col, where('by', '==', uid), where('seen', '==', false), limit(10)), (s) => onData(newest(s.docs.map((d) => toAsk(d.id, d.data())))), onError)
    },
    async send(body) {
      const m = me()
      await addDoc(col, { ...body, by: m.uid, byName: m.name.slice(0, 200), at: serverTimestamp(), open: true, seen: false })
    },
    async answer(a, amount, reply) {
      await updateDoc(doc(col, a.id), answerPatch(amount, reply, me(), serverTimestamp()))
    },
    async seen(a) {
      await updateDoc(doc(col, a.id), { seen: true })
    },
    async cancel(a) {
      await updateDoc(doc(col, a.id), { open: false, answer: 'cancelled', seen: true })
    },
  }
}

/** The demo keeps requests in memory; a pretend manager answers after a few seconds. */
function localAsks(): AskBackend {
  let list: Ask[] = []
  const subs = new Set<() => void>()
  const tell = () => subs.forEach((f) => f())
  const change = (id: string, p: Partial<Ask>) => { list = list.map((a) => (a.id === id ? { ...a, ...p } : a)); tell() }
  const sub = (pick: () => Ask[], onData: (l: Ask[]) => void) => {
    const f = () => onData(newest(pick()))
    subs.add(f)
    f()
    return () => { subs.delete(f) }
  }
  return {
    watchOpen: (onData) => sub(() => list.filter((a) => a.open), onData),
    watchMine: (uid, onData) => sub(() => list.filter((a) => a.by === uid && !a.seen), onData),
    async send(body) {
      const id = `ask${Date.now()}`
      list = [{ ...body, id, by: 'demo-you', byName: 'You', at: Date.now(), open: true, seen: false, answer: '', amount: 0, reply: '', answeredBy: '', answeredByName: '', answeredAt: 0 }, ...list]
      tell()
    },
    async answer(a, amount, reply) { change(a.id, { ...answerPatch(amount, reply, me(), Date.now()) } as Partial<Ask>) },
    async seen(a) { change(a.id, { seen: true }) },
    async cancel(a) { change(a.id, { open: false, answer: 'cancelled', seen: true }) },
  }
}

export const asks: AskBackend = firestore ? firestoreAsks(firestore) : localAsks()

/** One shared listener per kind for the whole app (the pop-up and the Builder both use them). */
function shared(start: (onData: (l: Ask[]) => void, onError: (e: Error) => void) => () => void) {
  let list: Ask[] = []
  let users = 0
  let stop: (() => void) | null = null
  const subs = new Set<() => void>()
  return (on: boolean) => {
    const [, setN] = useState(0)
    useEffect(() => {
      if (!on) return
      const redraw = () => setN((n) => n + 1)
      subs.add(redraw)
      if (users++ === 0) stop = start((l) => { list = l; subs.forEach((f) => f()) }, () => {})
      redraw()
      return () => {
        subs.delete(redraw)
        if (--users === 0) { stop?.(); stop = null; list = [] }
      }
    }, [on])
    return on ? list : []
  }
}

let mineFor = ''
const mineHook = shared((onData, onError) => asks.watchMine(mineFor, onData, onError))
/** Open requests, for those who get them. */
export const useOpenAsks = shared((onData, onError) => asks.watchOpen(onData, onError))
/** The signed-in person's own requests not yet seen answered (still waiting, or answered). */
export function useMyAsks(uid: string | undefined) {
  if (uid) mineFor = uid
  return mineHook(Boolean(uid))
}
