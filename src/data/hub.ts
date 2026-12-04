import { deleteField, doc, getDoc, serverTimestamp, setDoc } from 'firebase/firestore'
import { useSyncExternalStore } from 'react'
import { firestore } from './firebase'
import { allowed, myId } from './store'

// Who is in the Hub, set in the Hub itself, like a group chat:
//
//   hub/access  { levels: { [member id]: 'admin' | 'send' | 'receive' | 'out' }, at, by }
//
// 'admin' adds people and says what they may do, 'send' sends tasks and starts messages, 'receive' only gets tasks
// and answers messages, 'out' is not in the Hub at all. Someone not listed goes by their role, as before, so a new
// employee shows up by themselves. One read a visit (and one more when the Hub is opened); the rules hold the same.

export const HUB_LEVELS = ['admin', 'send', 'receive', 'out'] as const
export type HubLevel = (typeof HUB_LEVELS)[number]
export const HUB_LEVEL_LABEL: Record<HubLevel, string> = { admin: 'Hub admin', send: 'Can send', receive: 'Only receives', out: 'Not in the Hub' }
export const HUB_LEVEL_HINT: Record<HubLevel, string> = {
  admin: 'Adds people, says what they may do, sends and receives.',
  send: 'Sends tasks and messages, and receives them.',
  receive: 'Gets tasks and answers messages, but cannot start one.',
  out: 'Does not see the Hub and cannot be sent Hub tasks.',
}

export type Levels = Record<string, HubLevel>

const isLevel = (v: unknown): v is HubLevel => typeof v === 'string' && (HUB_LEVELS as readonly string[]).includes(v)
export const cleanLevels = (v: unknown): Levels => {
  const out: Levels = {}
  if (v && typeof v === 'object') for (const [k, x] of Object.entries(v as Record<string, unknown>)) if (isLevel(x)) out[k] = x
  return out
}

/** What a person's role gives them when the Hub has not set them. */
export const levelFromRole = (can: { hub: boolean; task: boolean; chat: boolean; admin: boolean }): HubLevel =>
  can.admin ? 'admin' : can.task ? 'send' : can.hub || can.chat ? 'receive' : 'out'

let levels: Levels = {}
let loaded = false
const listeners = new Set<() => void>()
const tell = () => listeners.forEach((l) => l())
let demo: Levels = {}

/** Reads who is in the Hub. `again` reads it fresh (opening the Hub). A failure (older rules) keeps the roles. */
export async function loadHub(again = false) {
  if (!firestore) { levels = demo; loaded = true; tell(); return }
  if (loaded && !again) return
  try {
    const snap = await getDoc(doc(firestore, 'hub', 'access'))
    levels = cleanLevels(snap.data()?.levels)
    loaded = true
    tell()
  } catch { /* old rules: everyone goes by their role */ }
}

let version = 0
const snapshot = () => version
listeners.add(() => { version++ })
/** Re-renders when the Hub's list changes. */
export const useHubAccess = () => { useSyncExternalStore((l) => (listeners.add(l), () => listeners.delete(l)), snapshot); return levels }

/** The level set in the Hub for a person, or '' when they go by their role. */
export const setLevelOf = (uid: string): HubLevel | '' => levels[uid] ?? ''

/** This person's level: set in the Hub, else from their role. */
export function myLevel(): HubLevel {
  const set = setLevelOf(myId() || 'demo-you')
  if (set) return set
  return levelFromRole({ hub: allowed('hub'), task: allowed('hub.task'), chat: allowed('hub.chat'), admin: allowed('hub.admin') })
}
const listed = () => setLevelOf(myId() || 'demo-you') !== ''

/** Sees the Hub at all. */
export const seesHub = () => mayManageHub() || (listed() ? myLevel() !== 'out' : allowed('hub'))
/** Sends Hub tasks. */
export const maySendTask = () => (listed() ? ['admin', 'send'].includes(myLevel()) : allowed('hub.task'))
/** Reads and answers messages. */
export const mayChat = () => (listed() ? myLevel() !== 'out' : allowed('hub.chat'))
/** Starts a new conversation. */
export const mayStartChat = () => (listed() ? ['admin', 'send'].includes(myLevel()) : allowed('hub.chat'))
/** Opens Hub members: the owner, roles with 'Manage who is in the Hub', and Hub admins. */
export const mayManageHub = () => allowed('hub.admin') || setLevelOf(myId() || 'demo-you') === 'admin'
/** Shown in the Hub and can be sent Hub tasks: anyone not taken out. */
export const inHub = (uid: string) => setLevelOf(uid) !== 'out'

/** Sets a person's level, or '' to let their role decide again. */
export async function setLevel(uid: string, level: HubLevel | '') {
  if (!firestore) {
    demo = { ...demo }
    if (level) demo[uid] = level
    else delete demo[uid]
    levels = demo
    tell()
    return
  }
  await setDoc(doc(firestore, 'hub', 'access'), { levels: { [uid]: level || deleteField() }, at: serverTimestamp(), by: myId() }, { merge: true })
  const next = { ...levels }
  if (level) next[uid] = level
  else delete next[uid]
  levels = next
  tell()
}
