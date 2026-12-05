import { getAuth } from 'firebase/auth'
import { addDoc, collection, deleteDoc, doc, getDocs, limit, onSnapshot, query, serverTimestamp, updateDoc, where, type DocumentData } from 'firebase/firestore'
import { useEffect, useState } from 'react'
import { firestore } from './firebase'
import { myNameFor } from './profiles'

// Notifications: something one member sends to another to look at, shown under the bell next to Static OS.
//
//   tasks/{auto id}  { app, ref, title, note, due, to, toName, from, fromName, at, read, done, doing, readAt, doneAt, doingAt }
//
// `app` says where it came from and `ref` is the thing to open there: 'designs' and a post id, 'hub' (a task
// typed by hand in the Hub, nothing to open, `ref` empty), or 'prices' (products ticked in Prices: `ref` is the first
// one as "category/product", `items` all of them, `ask` what to do with them), or 'hr' (a penalty or a warning given to
// the person, by hand or by the automatic penalties: `ref` is their attendance month "uid_YYYY-MM", `pen` what was given,
// `note` the reason; it is only news, not a task). `due` is an optional day (YYYY-MM-DD).
// Only the person it was sent to reads it and ticks it read, working on it or done; nobody else changes it.
// The sender may read what they sent, to follow it in the Hub's Sent tasks.
//
// Reads: the bell listens only to the person's own open notifications (to == me, done == false), and stops
// listening while the app is in the background, like the rest of the app. Done and sent ones are read once, on request.

export const TASK_APPS = ['designs', 'hub', 'prices', 'hr'] as const

/** What a member is asked to do with products sent from Prices. */
export const ASKS = ['design', 'ad', 'post', 'website', 'price', 'other'] as const
export type Ask = (typeof ASKS)[number]
export const ASK_LABEL: Record<Ask, string> = { design: 'Make a design', ad: 'Make an ad', post: 'Post it on Facebook and Instagram', website: 'Add it to the website', price: 'Check the price', other: 'Something else' }
/** Products sent in one task, at most. */
export const MAX_ITEMS = 30
/** One product in a task from Prices: category id, product id, name as it was sent. */
export type TaskItem = { c: string; p: string; n: string }
export type TaskApp = (typeof TASK_APPS)[number]
/** A penalty or warning as the person is told about it: what was given, for which day, by hand or automatic. */
export type TaskPen = { amount: number; unit: 'EGP' | 'hours' | 'days'; warn: boolean; date: string; auto: boolean }
const PEN_UNITS = ['EGP', 'hours', 'days'] as const
/** Notifications that are only news (a penalty or warning), not tasks to do: the Hub's task lists leave them out. */
export const isNews = (x: Task) => x.app === 'hr'

export type Task = {
  id: string
  app: TaskApp
  /** The thing to open: a post id for 'designs'; empty for 'hub'. */
  ref: string
  /** What it is about, as it looked when it was sent (the post's title), or what to do ('hub'). */
  title: string
  note: string
  /** The day it should be done by (YYYY-MM-DD), or ''. */
  due: string
  /** 'prices': what to do with the products, and the products. */
  ask: Ask | ''
  items: TaskItem[]
  /** 'hr': the penalty or warning. */
  pen: TaskPen | null
  to: string
  toName: string
  from: string
  fromName: string
  at: number
  read: boolean
  done: boolean
  /** The person said they are working on it. */
  doing: boolean
  readAt: number
  doneAt: number
  doingAt: number
}

export type NewTask = Pick<Task, 'app' | 'ref' | 'title' | 'note' | 'to' | 'toName'> & { due?: string; ask?: Ask; items?: TaskItem[]; pen?: TaskPen }

/** Where a task stands, as the Hub shows it. */
export type TaskStatus = 'new' | 'seen' | 'doing' | 'done'
export const TASK_STATUSES: TaskStatus[] = ['new', 'seen', 'doing', 'done']
export const STATUS_LABEL: Record<TaskStatus, string> = { new: 'New', seen: 'Seen', doing: 'Working on it', done: 'Done' }
export const statusOf = (x: Task): TaskStatus => (x.done ? 'done' : x.doing ? 'doing' : x.read ? 'seen' : 'new')
/** The fields that put a task in a status; `now` is the time to stamp (the server's, in the database). */
export function statusPatch<T>(t: Task, s: TaskStatus, now: T): Record<string, boolean | T> {
  const seen: Record<string, T> = t.read ? {} : { readAt: now }
  if (s === 'new') return { read: false, doing: false, done: false }
  if (s === 'seen') return { read: true, ...seen, doing: false, done: false }
  if (s === 'doing') return { read: true, ...seen, doing: true, doingAt: now, done: false }
  return { read: true, ...seen, done: true, doneAt: now }
}
/** An open task whose day has passed. */
export const isLate = (x: Task, today: string) => !x.done && x.due !== '' && x.due < today

/** How many open notifications the bell keeps at most, and how many done ones "Show done" brings. */
export const OPEN_LIMIT = 50
export const DONE_LIMIT = 20

const millis = (v: unknown) => (typeof v === 'number' ? v : (v as { toMillis?: () => number } | null)?.toMillis?.() ?? Date.now())
const str = (v: unknown, n = 2000) => (typeof v === 'string' ? v.slice(0, n) : '')
const day = (v: unknown) => (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : '')

const toPen = (p: Record<string, unknown>): TaskPen => ({
  amount: typeof p.amount === 'number' && Number.isFinite(p.amount) ? p.amount : 0,
  unit: (PEN_UNITS as readonly string[]).includes(str(p.unit)) ? (p.unit as TaskPen['unit']) : 'EGP',
  warn: p.warn === true, date: day(p.date), auto: p.auto === true,
})

export function toTask(id: string, d: DocumentData): Task {
  return {
    id, app: (TASK_APPS as readonly string[]).includes(str(d.app)) ? (d.app as TaskApp) : 'designs', ref: str(d.ref, 200), title: str(d.title, 300), note: str(d.note), due: day(d.due),
    ask: (ASKS as readonly string[]).includes(str(d.ask)) ? (d.ask as Ask) : '',
    items: Array.isArray(d.items) ? d.items.filter((x: unknown) => x && typeof x === 'object').map((x: Record<string, unknown>) => ({ c: str(x.c, 40), p: str(x.p, 40), n: str(x.n, 300) })).slice(0, MAX_ITEMS) : [],
    pen: d.pen && typeof d.pen === 'object' ? toPen(d.pen) : null,
    to: str(d.to, 128), toName: str(d.toName, 200), from: str(d.from, 128), fromName: str(d.fromName, 200), at: millis(d.at),
    read: d.read === true, done: d.done === true, doing: d.doing === true,
    readAt: d.readAt ? millis(d.readAt) : 0, doneAt: d.doneAt ? millis(d.doneAt) : 0, doingAt: d.doingAt ? millis(d.doingAt) : 0,
  }
}

/** Newest first. */
export const newestFirst = (list: Task[]) => [...list].sort((a, b) => b.at - a.at)
export const unreadCount = (list: Task[]) => list.filter((x) => !x.read && !x.done).length

/** Trims what is sent to what the database accepts. */
export const cleanTask = (x: NewTask): NewTask & { due: string } => ({
  app: x.app, ref: x.ref.slice(0, 200), title: x.title.trim().slice(0, 300), note: x.note.trim().slice(0, 1000), due: day(x.due), to: x.to.slice(0, 128), toName: x.toName.trim().slice(0, 200),
  // Only a task from Prices carries what to do and its products.
  ...(x.app === 'prices' ? { ask: x.ask ?? 'other', items: (x.items ?? []).slice(0, MAX_ITEMS).map((i) => ({ c: i.c.slice(0, 40), p: i.p.slice(0, 40), n: i.n.slice(0, 300) })) } : {}),
  // Only a penalty or warning carries what was given.
  ...(x.app === 'hr' && x.pen ? { pen: { ...toPen(x.pen) } } : {}),
})

/**
 * What the person is told when they are given a penalty or warning (see hr.addPenalty and the automatic penalties in
 * n8n). Nothing for someone giving themselves one. `month` is the attendance month it was added to.
 */
export function penNews(p: { amount: number; unit: TaskPen['unit']; warn?: boolean; date: string; reason: string; auto?: boolean }, uid: string, month: string, toName: string): NewTask {
  const pen = toPen({ amount: p.amount, unit: p.unit, warn: Boolean(p.warn), date: p.date, auto: Boolean(p.auto) })
  return { app: 'hr', ref: `${uid}_${month}`, title: pen.warn ? 'Warning' : 'Penalty', note: p.reason, to: uid, toName, due: '', pen }
}

/** The title of a task from Prices: the product, or the first one and how many more. */
export const itemsTitle = (items: TaskItem[]) => (items.length <= 1 ? items[0]?.n ?? '' : `${items[0].n} +${items.length - 1}`)

/** How many sent tasks the Hub reads at most. */
export const SENT_LIMIT = 100
/** Tasks between members that 'See everyone's tasks' shows (penalty notices stay private). */
export const ALL_APPS = ['designs', 'hub', 'prices'] as const
/** How many done tasks All tasks reads at most, when asked. */
export const ALL_DONE_LIMIT = 300

type Me = { uid: string; name: string }
function me(): Me {
  if (!firestore) return { uid: 'demo-you', name: 'You' }
  const u = getAuth(firestore.app).currentUser
  return { uid: u?.uid ?? '', name: myNameFor(u) }
}

export interface TaskBackend {
  watchOpen(uid: string, onData: (list: Task[]) => void, onError: (e: Error) => void): () => void
  loadDone(uid: string): Promise<Task[]>
  /** What this person sent, newest first (read once, when the Hub asks). */
  loadSent(uid: string): Promise<Task[]>
  /** Everyone's tasks ('See everyone\'s tasks'): the open ones, or the done ones. Read once, when asked. */
  loadAll(done: boolean): Promise<Task[]>
  send(x: NewTask): Promise<void>
  markRead(t: Task): Promise<void>
  setDone(t: Task, done: boolean): Promise<void>
  /** "Working on it", or back to only seen. */
  setDoing(t: Task, doing: boolean): Promise<void>
  /** Any status at once ('Change any task\'s progress'). */
  setStatus(t: Task, s: TaskStatus): Promise<void>
  /** What to do, the note and the day ('Edit any task'). */
  edit(t: Task, x: { title: string; note: string; due: string }): Promise<void>
  remove(t: Task): Promise<void>
}

function firestoreTasks(fs: NonNullable<typeof firestore>): TaskBackend {
  const col = collection(fs, 'tasks')
  return {
    watchOpen(uid, onData, onError) {
      // Two equal-to filters need no special index.
      return onSnapshot(query(col, where('to', '==', uid), where('done', '==', false), limit(OPEN_LIMIT)), (snap) => onData(newestFirst(snap.docs.map((x) => toTask(x.id, x.data())))), onError)
    },
    async loadDone(uid) {
      const snap = await getDocs(query(col, where('to', '==', uid), where('done', '==', true), limit(100)))
      return newestFirst(snap.docs.map((x) => toTask(x.id, x.data()))).slice(0, DONE_LIMIT)
    },
    async loadSent(uid) {
      const snap = await getDocs(query(col, where('from', '==', uid), limit(SENT_LIMIT)))
      return newestFirst(snap.docs.map((x) => toTask(x.id, x.data())))
    },
    async loadAll(done) {
      // Equal-to filters only, so no special index; done ones are capped at ALL_DONE_LIMIT.
      const snap = await getDocs(query(col, where('app', 'in', [...ALL_APPS]), where('done', '==', done), limit(done ? ALL_DONE_LIMIT : 500)))
      return newestFirst(snap.docs.map((x) => toTask(x.id, x.data())))
    },
    async send(x) {
      const m = me()
      await addDoc(col, { ...cleanTask(x), from: m.uid, fromName: m.name, at: serverTimestamp(), read: false, done: false })
    },
    async markRead(t) {
      if (!t.read) await updateDoc(doc(col, t.id), { read: true, readAt: serverTimestamp() })
    },
    async setDone(t, done) {
      await updateDoc(doc(col, t.id), done ? { done: true, doneAt: serverTimestamp(), read: true, ...(t.read ? {} : { readAt: serverTimestamp() }) } : { done: false })
    },
    async setDoing(t, doing) {
      await updateDoc(doc(col, t.id), doing ? { doing: true, doingAt: serverTimestamp(), done: false, read: true, ...(t.read ? {} : { readAt: serverTimestamp() }) } : { doing: false })
    },
    async setStatus(t, s) {
      if (s === statusOf(t)) return
      await updateDoc(doc(col, t.id), statusPatch(t, s, serverTimestamp()))
    },
    async edit(t, x) {
      await updateDoc(doc(col, t.id), { title: x.title.trim().slice(0, 300), note: x.note.trim().slice(0, 1000), due: x.due, editedAt: serverTimestamp(), editedBy: me().uid })
    },
    async remove(t) { await deleteDoc(doc(col, t.id)) },
  }
}

// ---------- Demo mode: kept for this visit ----------

let demo: Task[] | null = null
const demoListeners = new Set<() => void>()
function demoList(): Task[] {
  if (demo) return demo
  const now = Date.now()
  const base = { app: 'designs' as TaskApp, to: 'demo-you', toName: 'You', from: 'demo-boss', fromName: 'Ahmed', due: '', ask: '' as const, items: [], pen: null, doing: false, readAt: 0, doneAt: 0, doingAt: 0 }
  const inDays = (n: number) => new Date(now + n * 86400_000).toISOString().slice(0, 10)
  demo = [
    { ...base, id: 'T1', ref: '', title: 'Gigabyte RTX 4060 Eagle OC', note: 'The price on the poster is the old one, please check it.', at: now - 25 * 60_000, read: false, done: false },
    { ...base, id: 'T2', ref: '', title: 'Redragon K552 Kumara', note: 'Use the white photo.', at: now - 26 * 3600_000, read: true, done: false, readAt: now - 20 * 3600_000 },
    { ...base, id: 'T3', ref: '', title: 'Samsung Odyssey G5 27"', note: 'Wrong warranty.', at: now - 3 * 86400_000, read: true, done: true, readAt: now - 3 * 86400_000, doneAt: now - 2 * 86400_000 },
    { ...base, id: 'T4', app: 'hub', ref: '', title: 'Film a short unboxing of the new cases', note: 'Two angles, in daylight.', due: inDays(1), at: now - 3 * 3600_000, read: true, done: false, doing: true, readAt: now - 2 * 3600_000, doingAt: now - 3600_000 },
    { ...base, id: 'T6', app: 'prices', ref: 'vga/d15', title: 'ASUS Dual RTX 5060 OC Edition 8GB +1', note: 'New arrivals, make one post with both.', ask: 'design', items: [{ c: 'vga', p: 'd15', n: 'ASUS Dual RTX 5060 OC Edition 8GB' }, { c: 'vga', p: 'd16', n: 'Gigabyte GeForce RTX 5070 GAMING OC 12G' }], at: now - 50 * 60_000, read: false, done: false },
    { ...base, id: 'T7', app: 'hr', ref: 'demo-you_' + inDays(-1).slice(0, 7), title: 'Penalty', note: 'Came 50 minutes late without telling anyone.', pen: { amount: 0.5, unit: 'days', warn: false, date: inDays(-1), auto: false }, at: now - 2 * 3600_000, read: false, done: false },
    { ...base, id: 'T8', app: 'hr', ref: 'demo-you_' + inDays(-2).slice(0, 7), title: 'Warning', note: 'Late more than 15 minutes (1st time)', from: 'system', fromName: 'Automatic penalties', pen: { amount: 0, unit: 'days', warn: true, date: inDays(-2), auto: true }, at: now - 34 * 3600_000, read: true, done: false, readAt: now - 30 * 3600_000 },
    { ...base, id: 'T5', app: 'hub', ref: '', title: 'Count the RAM in the back room', note: '', due: inDays(-1), from: 'demo-you', fromName: 'You', to: 'demo-boss', toName: 'Ahmed', at: now - 30 * 3600_000, read: true, done: false, readAt: now - 29 * 3600_000 },
  ]
  return demo
}
const demoChange = (id: string, patch: Partial<Task>) => {
  demo = demoList().map((x) => (x.id === id ? { ...x, ...patch } : x))
  demoListeners.forEach((l) => l())
}

function localTasks(): TaskBackend {
  return {
    watchOpen(uid, onData) {
      const send = () => onData(newestFirst(demoList().filter((x) => x.to === uid && !x.done)))
      send()
      demoListeners.add(send)
      return () => demoListeners.delete(send)
    },
    async loadDone(uid) { return newestFirst(demoList().filter((x) => x.to === uid && x.done)).slice(0, DONE_LIMIT) },
    async loadSent(uid) { return newestFirst(demoList().filter((x) => x.from === uid)) },
    async loadAll(done) { return newestFirst(demoList().filter((x) => (ALL_APPS as readonly string[]).includes(x.app) && x.done === done)) },
    async send(x) {
      demo = [...demoList(), { ask: '', items: [], pen: null, ...cleanTask(x), id: `T${Date.now()}`, from: 'demo-you', fromName: 'You', at: Date.now(), read: false, done: false, doing: false, readAt: 0, doneAt: 0, doingAt: 0 }]
      demoListeners.forEach((l) => l())
    },
    async markRead(t) { if (!t.read) demoChange(t.id, { read: true, readAt: Date.now() }) },
    async setDone(t, done) { demoChange(t.id, done ? { done: true, read: true, doneAt: Date.now(), readAt: t.readAt || Date.now() } : { done: false }) },
    async setDoing(t, doing) { demoChange(t.id, doing ? { doing: true, done: false, read: true, doingAt: Date.now(), readAt: t.readAt || Date.now() } : { doing: false }) },
    async setStatus(t, s) { demoChange(t.id, statusPatch(t, s, Date.now()) as Partial<Task>) },
    async edit(t, x) { demoChange(t.id, { title: x.title.trim(), note: x.note.trim(), due: x.due }) },
    async remove(t) { demo = demoList().filter((x) => x.id !== t.id); demoListeners.forEach((l) => l()) },
  }
}

export const tasks: TaskBackend = firestore ? firestoreTasks(firestore) : localTasks()

// One listener for the whole app (the bell and the Hub share it), started by the first user and stopped with the last.
let shared: { uid: string; list: Task[]; error: string; stop: (() => void) | null; users: number; timer?: ReturnType<typeof setTimeout> } | null = null
const sharedSubs = new Set<() => void>()
const tell = () => sharedSubs.forEach((f) => f())
const startShared = () => {
  if (!shared || shared.stop) return
  const s = shared
  s.stop = tasks.watchOpen(s.uid, (l) => { s.list = l; s.error = ''; tell() }, (e) => { s.error = e.message; tell() })
}
const pauseShared = () => { shared?.stop?.(); if (shared) shared.stop = null }
const onVisible = () => {
  if (!shared) return
  clearTimeout(shared.timer)
  if (document.hidden) shared.timer = setTimeout(pauseShared, 60_000)
  else startShared()
}
function join(uid: string) {
  if (shared && shared.uid !== uid) { pauseShared(); shared = null }
  if (!shared) {
    shared = { uid, list: [], error: '', stop: null, users: 0 }
    document.addEventListener('visibilitychange', onVisible)
  }
  shared.users++
  startShared()
  return () => {
    if (!shared || shared.uid !== uid) return
    if (--shared.users > 0) return
    clearTimeout(shared.timer)
    pauseShared()
    document.removeEventListener('visibilitychange', onVisible)
    shared = null
    tell()
  }
}
const EMPTY: Task[] = []

/**
 * The signed-in person's open notifications and tasks, kept live. Listening stops a minute after the app goes to the
 * background (every change that reaches an open listener costs a database read) and starts again when it is shown.
 */
export function useMyTasks(uid: string | undefined) {
  const [, setN] = useState(0)
  useEffect(() => {
    if (!uid) return
    const redraw = () => setN((n) => n + 1)
    sharedSubs.add(redraw)
    const leave = join(uid)
    redraw()
    return () => { sharedSubs.delete(redraw); leave() }
  }, [uid])
  const mine = uid && shared?.uid === uid ? shared : null
  return { list: mine?.list ?? EMPTY, error: mine?.error ?? '' }
}
