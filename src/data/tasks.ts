import { getAuth } from 'firebase/auth'
import { addDoc, collection, doc, getDocs, limit, onSnapshot, query, serverTimestamp, updateDoc, where, type DocumentData } from 'firebase/firestore'
import { useEffect, useState } from 'react'
import { firestore } from './firebase'
import { myNameFor } from './profiles'

// Notifications: something one member sends to another to look at, shown under the bell next to Static OS.
//
//   tasks/{auto id}  { app, ref, title, note, to, toName, from, fromName, at, read, done, readAt, doneAt }
//
// `app` says where it came from and `ref` is the thing to open there: 'designs' and a post id now. A later
// "Send to" on price items only needs a new `app` ('prices', ref = product id) in TASK_APPS and the rules.
// Only the person it was sent to reads it and ticks it read or done; nobody else changes it.
//
// Reads: the bell listens only to the person's own open notifications (to == me, done == false), and stops
// listening while the app is in the background, like the rest of the app. Done ones are read once, on request.

export const TASK_APPS = ['designs'] as const
export type TaskApp = (typeof TASK_APPS)[number]

export type Task = {
  id: string
  app: TaskApp
  /** The thing to open: a post id for 'designs'. */
  ref: string
  /** What it is about, as it looked when it was sent (the post's title). */
  title: string
  note: string
  to: string
  toName: string
  from: string
  fromName: string
  at: number
  read: boolean
  done: boolean
  readAt: number
  doneAt: number
}

export type NewTask = Pick<Task, 'app' | 'ref' | 'title' | 'note' | 'to' | 'toName'>

/** How many open notifications the bell keeps at most, and how many done ones "Show done" brings. */
export const OPEN_LIMIT = 50
export const DONE_LIMIT = 20

const millis = (v: unknown) => (typeof v === 'number' ? v : (v as { toMillis?: () => number } | null)?.toMillis?.() ?? Date.now())
const str = (v: unknown, n = 2000) => (typeof v === 'string' ? v.slice(0, n) : '')

export function toTask(id: string, d: DocumentData): Task {
  return {
    id, app: (TASK_APPS as readonly string[]).includes(str(d.app)) ? (d.app as TaskApp) : 'designs', ref: str(d.ref, 200), title: str(d.title, 300), note: str(d.note),
    to: str(d.to, 128), toName: str(d.toName, 200), from: str(d.from, 128), fromName: str(d.fromName, 200), at: millis(d.at),
    read: d.read === true, done: d.done === true, readAt: d.readAt ? millis(d.readAt) : 0, doneAt: d.doneAt ? millis(d.doneAt) : 0,
  }
}

/** Newest first. */
export const newestFirst = (list: Task[]) => [...list].sort((a, b) => b.at - a.at)
export const unreadCount = (list: Task[]) => list.filter((x) => !x.read && !x.done).length

/** Trims what is sent to what the database accepts. */
export const cleanTask = (x: NewTask): NewTask => ({
  app: x.app, ref: x.ref.slice(0, 200), title: x.title.trim().slice(0, 300), note: x.note.trim().slice(0, 1000), to: x.to.slice(0, 128), toName: x.toName.trim().slice(0, 200),
})

type Me = { uid: string; name: string }
function me(): Me {
  if (!firestore) return { uid: 'demo-you', name: 'You' }
  const u = getAuth(firestore.app).currentUser
  return { uid: u?.uid ?? '', name: myNameFor(u) }
}

export interface TaskBackend {
  watchOpen(uid: string, onData: (list: Task[]) => void, onError: (e: Error) => void): () => void
  loadDone(uid: string): Promise<Task[]>
  send(x: NewTask): Promise<void>
  markRead(t: Task): Promise<void>
  setDone(t: Task, done: boolean): Promise<void>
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
  }
}

// ---------- Demo mode: kept for this visit ----------

let demo: Task[] | null = null
const demoListeners = new Set<() => void>()
function demoList(): Task[] {
  if (demo) return demo
  const now = Date.now()
  const base = { app: 'designs' as const, to: 'demo-you', toName: 'You', from: 'demo-boss', fromName: 'Ahmed', readAt: 0, doneAt: 0 }
  demo = [
    { ...base, id: 'T1', ref: '', title: 'Gigabyte RTX 4060 Eagle OC', note: 'The price on the poster is the old one, please check it.', at: now - 25 * 60_000, read: false, done: false },
    { ...base, id: 'T2', ref: '', title: 'Redragon K552 Kumara', note: 'Use the white photo.', at: now - 26 * 3600_000, read: true, done: false, readAt: now - 20 * 3600_000 },
    { ...base, id: 'T3', ref: '', title: 'Samsung Odyssey G5 27"', note: 'Wrong warranty.', at: now - 3 * 86400_000, read: true, done: true, readAt: now - 3 * 86400_000, doneAt: now - 2 * 86400_000 },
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
    async send(x) {
      demo = [...demoList(), { ...cleanTask(x), id: `T${Date.now()}`, from: 'demo-you', fromName: 'You', at: Date.now(), read: false, done: false, readAt: 0, doneAt: 0 }]
      demoListeners.forEach((l) => l())
    },
    async markRead(t) { if (!t.read) demoChange(t.id, { read: true, readAt: Date.now() }) },
    async setDone(t, done) { demoChange(t.id, done ? { done: true, read: true, doneAt: Date.now(), readAt: t.readAt || Date.now() } : { done: false }) },
  }
}

export const tasks: TaskBackend = firestore ? firestoreTasks(firestore) : localTasks()

/**
 * The signed-in person's open notifications, kept live. Listening stops a minute after the app goes to the
 * background (every change that reaches an open listener costs a database read) and starts again when it is shown.
 */
export function useMyTasks(uid: string | undefined) {
  const [list, setList] = useState<Task[]>([])
  const [error, setError] = useState('')
  useEffect(() => {
    if (!uid) { setList([]); return }
    let stop: (() => void) | null = null
    const start = () => { if (!stop) stop = tasks.watchOpen(uid, (l) => { setList(l); setError('') }, (e) => setError(e.message)) }
    const pause = () => { stop?.(); stop = null }
    let timer: ReturnType<typeof setTimeout> | undefined
    const onVis = () => {
      clearTimeout(timer)
      if (document.hidden) timer = setTimeout(pause, 60_000)
      else start()
    }
    start()
    document.addEventListener('visibilitychange', onVis)
    return () => { clearTimeout(timer); document.removeEventListener('visibilitychange', onVis); pause() }
  }, [uid])
  return { list, error }
}
