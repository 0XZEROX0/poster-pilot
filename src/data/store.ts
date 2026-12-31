import { reportAppError } from './health'
import { GoogleAuthProvider, onAuthStateChanged, signInWithPopup, signInWithRedirect, signOut, type User } from 'firebase/auth'
import { useSyncExternalStore } from 'react'
import type { Backend } from './backend'
import { auth, firebaseConfigured, firestore } from './firebase'
import { createFirestoreBackend } from './firestoreBackend'
import { createLocalBackend } from './localBackend'
import { loadProfiles, myNameFor, pruneGone, syncMyProfile } from './profiles'
import { askToJoin, cancelRequest, findAccess, POST_PAGES, watchMembership, zonesFor, type Access, type Page, type Perm, type Standing } from './team'
import { commentDueNow, defaultLinkOf, productLinks } from './commentLink'
import { commentLinkOk, commentPatch } from './logic'
import { emptyData, type Data, type Post } from './types'
import { showToast } from '../components/ui'
import { t } from '../i18n'
import { forgetKept } from './kept'

export type Session = {
  /** 'demo' when Firebase is not configured; then nobody signs in. */
  mode: 'demo' | 'cloud'
  /** undefined while Firebase is still working out who is signed in. */
  user: User | null | undefined
  data: Data
  error: string
  /** Where the signed-in person stands: inside with a role, waiting for an answer, or outside. */
  access: Access
  /** 'owner' or the id of the person's role, its name, and what it may do. */
  role: string
  roleName: string
  perms: Perm[]
  /** The pages the person's role shows in the menu. */
  pages: Page[]
}

let state: Session = { mode: firebaseConfigured ? 'cloud' : 'demo', user: firebaseConfigured ? undefined : null, data: emptyData, error: '', access: firebaseConfigured ? 'checking' : 'in', role: firebaseConfigured ? '' : 'owner', roleName: '', perms: [], pages: [] }
const listeners = new Set<() => void>()
const set = (patch: Partial<Session>) => {
  state = { ...state, ...patch }
  listeners.forEach((l) => l())
}

export let backend: Backend

/** A change the person's role does not allow is refused by the database: say so instead of failing silently. */
function guarded(b: Backend): Backend {
  const tell = <A extends unknown[], R>(work: (...args: A) => Promise<R>) => (...args: A) =>
    work(...args).catch((e: { code?: string }) => {
      if (e.code === 'permission-denied') showToast(t('Your role does not allow this. Make sure the latest rules are published in Firebase.'))
      else reportAppError('Save', e)
      throw e
    })
  const updatePost = tell(b.updatePost)
  // The first comment is on by default: a post approved with its date and time gets its product's page as its comment.
  const withComment: Backend['updatePost'] = async (id, patch) => {
    const before = state.data.posts.find((p) => p.id === id)
    const due = commentDueNow(before, patch) && allowed('schedule') && allowed('schedule.comment')
    await updatePost(id, patch)
    if (due) void addDefaultComment(b, before!)
  }
  return { ...b, addPost: tell(b.addPost), updatePost: withComment, postTogether: tell(b.postTogether), removePost: tell(b.removePost), saveTemplates: tell(b.saveTemplates) }
}

/** A change of its own after the post's, so a problem here never stops the approval or the new time. */
async function addDefaultComment(b: Backend, post: Post) {
  try {
    const { loadWebProducts, pricesOnce } = await import('./prices')
    const { own } = productLinks(post, await pricesOnce())
    // Links saved without their page address: it comes from the website's product list.
    const pages = own.some((l) => !l.url) ? new Map((await loadWebProducts()).map((w) => [w.id, w.url])) : null
    const link = defaultLinkOf(post, own.map((l) => ({ url: l.url || pages?.get(l.id) || '' })))
    const now = state.data.posts.find((p) => p.id === post.id)
    // Someone set or turned off the comment meanwhile: theirs stays.
    if (!commentLinkOk(link) || !now || now.firstComment !== undefined) return
    await b.updatePost(post.id, commentPatch(now, link, false))
  } catch (e) {
    reportAppError('First comment', e)
  }
}
let stop = () => {}

function listen() {
  stop()
  stop = backend.subscribe(
    // Coming back from the background starts the listeners again from nothing. Until they have everything, keep
    // what is on screen: a half-loaded update would swap the page for "Loading…" and close any open window
    // (and the text typed in it).
    (data) => { if (data.loaded || !state.data.loaded) set({ data, error: '' }) },
    (message) => { set({ error: message }); reportAppError('Database', message) },
  )
}

if (firebaseConfigured && auth && firestore) {
  backend = guarded(createFirestoreBackend(firestore, () => (state.role === 'owner' || state.access === 'legacy' ? null : zonesFor(state.pages))))
  onAuthStateChanged(auth, (user) => {
    stop()
    stopWaiting()
    set({ user, data: emptyData, error: '', access: 'checking' })
    if (user) enter()
  })
  // Every change that reaches an open listener counts against the database's free daily reads.
  // So the app stops listening a minute after it goes to the background and picks up again when it
  // is shown. What is on screen stays, and the offline cache makes coming back cheap.
  let paused = false
  let timer: ReturnType<typeof setTimeout> | undefined
  document.addEventListener('visibilitychange', () => {
    clearTimeout(timer)
    if (document.hidden) {
      timer = setTimeout(() => {
        stop()
        stop = () => {}
        paused = true
      }, 60_000)
    } else if (paused) {
      paused = false
      if (state.user && inside()) listen()
    }
  })
} else {
  backend = guarded(createLocalBackend())
  listen()
}

const inside = () => state.access === 'legacy' || state.access === 'in'

/** The signed-in person's id. In the demo there is nobody, so every offer counts as someone else's. */
export const myId = () => state.user?.uid ?? ''
export const myName = () => myNameFor(state.user)
export const isOwner = () => state.mode === 'demo' || state.role === 'owner'

/** Whether the person may do this. Only hides what would be refused anyway: the database rules decide. */
export const allowed = (perm: Perm) => state.mode === 'demo' || state.access === 'legacy' || state.role === 'owner' || state.perms.includes(perm)
let stopWaiting = () => {}

// Where the person stood last time, kept on this device so the app opens at once instead of first asking the
// server (two round trips) on every load. The server is still asked right after, and its answer wins.
// Only what the screen shows depends on this: the database rules still check every read and change.
const STANDING_KEY = 'posterpilot.standing'
type Kept = { uid: string; s: Standing }
function keptStanding(uid: string): Standing | null {
  try {
    const k = JSON.parse(localStorage.getItem(STANDING_KEY) ?? 'null') as Kept | null
    return k && k.uid === uid && (k.s.access === 'in' || k.s.access === 'legacy') ? k.s : null
  } catch {
    return null
  }
}
function keepStanding(uid: string, s: Standing | null) {
  try {
    if (s && (s.access === 'in' || s.access === 'legacy')) localStorage.setItem(STANDING_KEY, JSON.stringify({ uid, s } satisfies Kept))
    else localStorage.removeItem(STANDING_KEY)
  } catch {
    // No storage: the app asks the server first, as before.
  }
}
const sameStanding = (a: Standing, b: Standing) => a.access === b.access && a.role === b.role && a.roleName === b.roleName && a.perms.join() === b.perms.join() && a.pages.join() === b.pages.join()

/** Works out whether the person is inside. Only then is any data read. */
async function enter() {
  const user = state.user
  if (!user || !firestore) return
  stopWaiting()
  // Opened before on this device: start with what it knew, and check with the server alongside.
  const known = keptStanding(user.uid)
  if (known) {
    set(known)
    listen()
    void syncMyProfile(user).then(loadProfiles).then(() => { if (allowed('people')) void pruneGone() })
  }
  try {
    const found = await findAccess(firestore, user)
    if (state.user !== user) return
    const access = found.access
    // Offline, with nothing more certain: keep going with what this device knew.
    if (known && access === 'checking') return
    keepStanding(user.uid, found)
    if (known && sameStanding(known, found)) return
    set(found)
    if (inside()) {
      // A changed role can read other kinds of posts: listen again with the new one.
      listen()
      if (!known) void syncMyProfile(user).then(loadProfiles).then(() => { if (allowed('people')) void pruneGone() })
    } else {
      stop()
      stop = () => {}
      set({ data: emptyData })
      // Someone waiting gets in the moment an owner or admin accepts, without reloading.
      if (access === 'waiting') stopWaiting = watchMembership(firestore, user.uid, () => { stopWaiting(); void enter() })
    }
  } catch (e) {
    set({ error: (e as Error).message })
  }
}

/** Sends a request to join with the system code. False when the code is wrong. */
export async function joinWithCode(code: string): Promise<boolean> {
  if (!firestore || !state.user) return false
  const ok = await askToJoin(firestore, state.user, code)
  if (ok) await enter()
  return ok
}

export async function withdrawRequest() {
  if (!firestore || !state.user) return
  stopWaiting()
  await cancelRequest(firestore, state.user.uid)
  set({ access: 'outside' })
}

export const useSession = () => useSyncExternalStore((l) => (listeners.add(l), () => listeners.delete(l)), () => state)

export async function signIn() {
  if (!auth) return
  const provider = new GoogleAuthProvider()
  try {
    await signInWithPopup(auth, provider)
  } catch (e) {
    // Popups are blocked in some in-app browsers: go through a full page sign-in then.
    if ((e as { code?: string }).code === 'auth/popup-blocked') await signInWithRedirect(auth, provider)
    else if ((e as { code?: string }).code !== 'auth/popup-closed-by-user') set({ error: (e as Error).message })
  }
}

export const signOutNow = () => {
  forgetKept()
  keepStanding('', null)
  return auth ? signOut(auth) : Promise.resolve()
}

/** Demo mode only: start again from the sample data. */
export function restartDemo() {
  if (state.mode !== 'demo') return
  backend = guarded(createLocalBackend())
  listen()
}

/** A member cannot decide on an offer they made themselves. The owner and roles that manage people can. */
export const ownOffer = (p: { createdBy?: string }) => p.createdBy === myId() && !isOwner() && !allowed('people')

/** Whether the person's role shows this page. The owner, the demo and the old access list see every page. */
export const seesPage = (page: string) => state.mode === 'demo' || state.access === 'legacy' || state.role === 'owner' || state.pages.includes(page as Page)

/**
 * What the Designer tab shows this person, in one place so the menu, the tab, its count and Home agree: designs to
 * approve, and posters being built. Offers have their own app in Shop again (see seesOffers).
 */
export const designer = () => ({
  designs: seesPage('review') && allowed('designs.approve'),
  building: (seesPage('review') || seesPage('offers')) && allowed('designs.building'),
})
/** The Offers app in Shop: its own permission and the Offers page (which lets the role read offers). */
export const seesOffers = () => seesPage('offers') && allowed('offers.page')
/** Whether the Designer tab is in this person's menu at all. */
export const seesDesigner = () => Object.values(designer()).some(Boolean)

/** Whether the person's role works with posts at all (a role with only Prices and Builder does not). */
export const postWork = () => POST_PAGES.some((p) => seesPage(p))
/** Whether the person may see and change the caption templates (its own permission; the owner always may). */
export const editsTemplates = () => allowed('templates.edit')

// Demo mode: the sample team.
if (!firebaseConfigured) void loadProfiles()
