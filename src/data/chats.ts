import { collection, doc, onSnapshot, query, runTransaction, serverTimestamp, updateDoc, where, type DocumentData } from 'firebase/firestore'
import { useEffect, useState } from 'react'
import { firestore } from './firebase'

// Messages between two members, from the Hub. One document per pair of people, holding the latest messages:
//
//   chats/{uidA_uidB}  { users: [uidA, uidB] (A to Z), msgs: [{ f, t, at }], lastAt, lastFrom, lastText, seen: { [uid]: time } }
//
// Why one document per pair: the app listens to the person's own chats (users array-contains me), so a new message
// costs one read for each of the two people, whatever the length of the chat, and opening a chat costs nothing more.
// Only the last MAX_MSGS messages are kept. A message is added in a transaction, so two people writing at the same
// moment never lose one. `seen[me]` is when this person last looked: newer messages from the other one are unread.

export type Msg = { f: string; t: string; at: number }
export type Chat = { id: string; users: string[]; msgs: Msg[]; lastAt: number; lastFrom: string; lastText: string; seen: Record<string, number> }

/** How many messages a chat keeps. */
export const MAX_MSGS = 200
/** The longest message. */
export const MAX_TEXT = 1000

export const chatIdOf = (a: string, b: string) => [a, b].sort().join('_')
export const otherOf = (c: Chat, me: string) => c.users.find((u) => u !== me) ?? ''
export const isUnread = (c: Chat, me: string) => c.lastFrom !== '' && c.lastFrom !== me && c.lastAt > (c.seen[me] ?? 0)
export const unreadChats = (list: Chat[], me: string) => list.filter((c) => isUnread(c, me)).length

const millis = (v: unknown) => (typeof v === 'number' ? v : (v as { toMillis?: () => number } | null)?.toMillis?.() ?? Date.now())

export function toChat(id: string, d: DocumentData): Chat {
  const seen: Record<string, number> = {}
  for (const [k, v] of Object.entries((d.seen ?? {}) as Record<string, unknown>)) seen[k] = millis(v)
  return {
    id,
    users: Array.isArray(d.users) ? d.users.map(String) : [],
    msgs: Array.isArray(d.msgs) ? d.msgs.filter((m: unknown) => m && typeof m === 'object').map((m: Record<string, unknown>) => ({ f: String(m.f ?? ''), t: String(m.t ?? ''), at: typeof m.at === 'number' ? m.at : 0 })) : [],
    lastAt: d.lastAt ? millis(d.lastAt) : 0,
    lastFrom: String(d.lastFrom ?? ''),
    lastText: String(d.lastText ?? ''),
    seen,
  }
}

/** The messages after adding one: the newest MAX_MSGS. */
export const withMsg = (msgs: Msg[], m: Msg) => [...msgs, m].slice(-MAX_MSGS)

/** Newest conversation first. */
export const newestChats = (list: Chat[]) => [...list].sort((a, b) => b.lastAt - a.lastAt)

export interface ChatBackend {
  watchMine(uid: string, onData: (list: Chat[]) => void, onError: (e: Error) => void): () => void
  send(me: string, other: string, text: string): Promise<void>
  markSeen(c: Chat, me: string): Promise<void>
}

function firestoreChats(fs: NonNullable<typeof firestore>): ChatBackend {
  const col = collection(fs, 'chats')
  return {
    watchMine(uid, onData, onError) {
      return onSnapshot(query(col, where('users', 'array-contains', uid)), (snap) => onData(newestChats(snap.docs.map((x) => toChat(x.id, x.data())))), onError)
    },
    async send(me, other, text) {
      const t = text.trim().slice(0, MAX_TEXT)
      if (!t || !me || !other || me === other) return
      const ref = doc(col, chatIdOf(me, other))
      const m: Msg = { f: me, t, at: Date.now() }
      await runTransaction(fs, async (tx) => {
        const snap = await tx.get(ref)
        const last = { lastAt: serverTimestamp(), lastFrom: me, lastText: t.slice(0, 200), [`seen.${me}`]: serverTimestamp() }
        if (!snap.exists()) tx.set(ref, { users: [me, other].sort(), msgs: [m], lastAt: serverTimestamp(), lastFrom: me, lastText: t.slice(0, 200), seen: { [me]: serverTimestamp() } })
        else tx.update(ref, { msgs: withMsg(toChat(snap.id, snap.data()).msgs, m), ...last })
      })
    },
    async markSeen(c, me) {
      if (isUnread(c, me)) await updateDoc(doc(col, c.id), { [`seen.${me}`]: serverTimestamp() })
    },
  }
}

// ---------- Demo mode: kept for this visit ----------

let demo: Chat[] | null = null
const demoSubs = new Set<() => void>()
function demoList(): Chat[] {
  if (demo) return demo
  const now = Date.now()
  const pair = (other: string, msgs: [string, string, number][], seenMine: number): Chat => {
    const list = msgs.map(([f, t, ago]) => ({ f, t, at: now - ago * 60_000 }))
    const last = list[list.length - 1]
    return { id: chatIdOf('demo-you', other), users: ['demo-you', other].sort(), msgs: list, lastAt: last.at, lastFrom: last.f, lastText: last.t, seen: { 'demo-you': now - seenMine * 60_000 } }
  }
  demo = [
    pair('demo-2', [['demo-you', 'The new Lian Li cases arrived, can you shoot them today?', 95], ['demo-2', 'Yes, after 4. White or black first?', 40], ['demo-2', 'I will start with the white one.', 12]], 60),
    pair('demo-boss', [['demo-boss', 'Did the RTX 5070 prices change?', 300], ['demo-you', 'Yes, updated this morning.', 280]], 0),
  ]
  return demo
}
function localChats(): ChatBackend {
  return {
    watchMine(uid, onData) {
      const send = () => onData(newestChats(demoList().filter((c) => c.users.includes(uid))))
      send()
      demoSubs.add(send)
      return () => demoSubs.delete(send)
    },
    async send(me, other, text) {
      const t = text.trim().slice(0, MAX_TEXT)
      if (!t) return
      const id = chatIdOf(me, other)
      const m = { f: me, t, at: Date.now() }
      const was = demoList().find((c) => c.id === id)
      const next: Chat = { id, users: [me, other].sort(), msgs: withMsg(was?.msgs ?? [], m), lastAt: m.at, lastFrom: me, lastText: t.slice(0, 200), seen: { ...was?.seen, [me]: m.at } }
      demo = [next, ...demoList().filter((c) => c.id !== id)]
      demoSubs.forEach((f) => f())
    },
    async markSeen(c, me) {
      if (!isUnread(c, me)) return
      demo = demoList().map((x) => (x.id === c.id ? { ...x, seen: { ...x.seen, [me]: Date.now() } } : x))
      demoSubs.forEach((f) => f())
    },
  }
}

export const chats: ChatBackend = firestore ? firestoreChats(firestore) : localChats()

// One listener for the whole app (the bell and the Hub share it). It stops a minute after the app goes to the
// background and starts again when it is shown, like the rest of the app.
let shared: { uid: string; list: Chat[]; error: string; stop: (() => void) | null; users: number; timer?: ReturnType<typeof setTimeout> } | null = null
const subs = new Set<() => void>()
const tell = () => subs.forEach((f) => f())
const start = () => {
  if (!shared || shared.stop) return
  const s = shared
  s.stop = chats.watchMine(s.uid, (l) => { s.list = l; s.error = ''; tell() }, (e) => { s.error = e.message; tell() })
}
const pause = () => { shared?.stop?.(); if (shared) shared.stop = null }
const onVisible = () => {
  if (!shared) return
  clearTimeout(shared.timer)
  if (document.hidden) shared.timer = setTimeout(pause, 60_000)
  else start()
}
function join(uid: string) {
  if (shared && shared.uid !== uid) { pause(); shared = null }
  if (!shared) {
    shared = { uid, list: [], error: '', stop: null, users: 0 }
    document.addEventListener('visibilitychange', onVisible)
  }
  shared.users++
  start()
  return () => {
    if (!shared || shared.uid !== uid || --shared.users > 0) return
    clearTimeout(shared.timer)
    pause()
    document.removeEventListener('visibilitychange', onVisible)
    shared = null
    tell()
  }
}
const EMPTY: Chat[] = []

/** The signed-in person's conversations, newest first, kept live. Undefined uid: nothing (no permission). */
export function useMyChats(uid: string | undefined) {
  const [, setN] = useState(0)
  useEffect(() => {
    if (!uid) return
    const redraw = () => setN((n) => n + 1)
    subs.add(redraw)
    const leave = join(uid)
    redraw()
    return () => { subs.delete(redraw); leave() }
  }, [uid])
  const mine = uid && shared?.uid === uid ? shared : null
  return { list: mine?.list ?? EMPTY, error: mine?.error ?? '' }
}
