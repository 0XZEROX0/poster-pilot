import { arrayUnion, collection, doc, getDocs, limit, onSnapshot, orderBy, query, serverTimestamp, setDoc, updateDoc, type DocumentData } from 'firebase/firestore'
import { firestore } from './firebase'
import { me, type LeadFields } from './leads'
import { cairoNow } from './logic'

// Inbox: the shop's chats with customers on Facebook Messenger, Instagram and WhatsApp, kept in our own database.
//
//   inbox/{f|i|w}_{customer id}  { platform, personId, convId, name, username, link, msgs: Msg[], oldUntil, lastAt, lastOut,
//                                  lastText, inAt, ad, updatedAt          <- written only by n8n "Static OS - Messages" and "Static OS - WhatsApp"
//                                  seenAt, tags, notes, leadId }          <- written only by the team, here
//   inbox/{chat}/old/{time}      { at, msgs }   the older messages of a long chat, 100 or so a page
//   inboxSetup/tags              { items: Tag[] }   the team's own tags
//
// One document per chat: a new message costs one read for each person who has the Inbox open. Nothing here is sent to
// Meta: tags, notes and leads stay in Static OS.

export type FileKind = 'image' | 'video' | 'audio' | 'file' | 'link'
export type InboxFile = { k: FileKind; u: string; n: string }
export type InboxMsg = { id: string; at: number; out: boolean; t: string; files: InboxFile[] }
export type InboxNote = { at: number; by: string; byName: string; t: string }
/** The ad that brought the customer. Meta tells it only at the moment they write from the ad. */
export type InboxAd = { id: string; title: string; photo: string; post: string; ref: string; at: number }
export type InboxPlatform = 'facebook' | 'instagram' | 'whatsapp'
export const INBOX_PLATFORMS: InboxPlatform[] = ['facebook', 'instagram', 'whatsapp']
export type InboxChat = {
  id: string
  platform: InboxPlatform
  name: string
  username: string
  link: string
  /** Oldest first. */
  msgs: InboxMsg[]
  /** There are older messages than these, up to this time (0 = none). */
  oldUntil: number
  lastAt: number
  /** The last message is ours. */
  lastOut: boolean
  lastText: string
  /** The customer's last message. */
  inAt: number
  ad: InboxAd | null
  seenAt: number
  tags: string[]
  notes: InboxNote[]
  leadId: string
}

export const TONES = ['', 'info', 'good', 'warn', 'bad'] as const
export type Tone = (typeof TONES)[number]
export const TONE_LABEL: Record<Tone, string> = { '': 'Grey', info: 'Blue', good: 'Green', warn: 'Orange', bad: 'Red' }
export type Tag = { id: string; name: string; tone: Tone }

export const MAX_TAGS = 60
export const MAX_CHAT_TAGS = 20
export const MAX_NOTE = 1000
/** How many chats the list starts with, and how many more each time. */
export const PAGE = 50

export const chatUnread = (c: Pick<InboxChat, 'inAt' | 'seenAt'>) => c.inAt > c.seenAt
/** The customer wrote last and nobody answered. */
export const waitsForUs = (c: Pick<InboxChat, 'lastAt' | 'lastOut'>) => c.lastAt > 0 && !c.lastOut
/** How an ad is told apart in the filter: its id, or its title when Meta gave no id. */
export const adKey = (a: InboxAd) => a.id || a.title
export const adName = (a: InboxAd) => a.title || a.id

export function matchesChat(c: InboxChat, search: string): boolean {
  const q = search.trim().toLowerCase()
  if (!q) return true
  const hay = [c.name, c.username, chatPhone(c), c.ad?.title ?? '', ...c.notes.map((n) => n.t), ...c.msgs.map((m) => m.t)].join(' ').toLowerCase()
  return q.split(/\s+/).every((w) => hay.includes(w))
}

/** An Egyptian mobile number the customer typed in the chat, or ''. Arabic digits count too. */
export function phoneIn(msgs: Pick<InboxMsg, 'out' | 't'>[]): string {
  for (const m of [...msgs].reverse()) {
    if (m.out) continue
    const plain = m.t.replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d))).replace(/(\d)[\s-]+(?=\d)/g, '$1')
    const hit = plain.match(/(?<!\d)(?:\+?2|002)?(01[0125]\d{8})(?!\d)/)
    if (hit) return hit[1]
  }
  return ''
}

/** The customer's own number on a WhatsApp chat, the way we write it (01...), or ''. */
export function chatPhone(c: Pick<InboxChat, 'id' | 'platform'>): string {
  const n = c.platform === 'whatsapp' ? c.id.replace(/^w_/, '') : ''
  return /^201[0125]\d{8}$/.test(n) ? n.slice(1) : /^\d{8,15}$/.test(n) ? `+${n}` : ''
}

/** A new lead filled in from the chat. */
export function leadFrom(c: InboxChat): LeadFields {
  const m = me()
  return {
    name: c.name || c.username || 'Customer', phone: chatPhone(c) || phoneIn(c.msgs), username: c.username, chatUrl: c.link, platform: c.platform, seller: m.name, sellerId: m.uid,
    category: '', product: '', productId: '', date: cairoNow().date, status: 'new', nextOn: '',
    notes: c.ad ? `Ad: ${adName(c.ad)}` : '',
  }
}

/** The tags as they may be saved: named, once each. */
export function cleanTags(list: Tag[]): Tag[] {
  const names = new Set<string>()
  return list.map((x) => ({ id: x.id, name: x.name.trim().slice(0, 40), tone: TONES.includes(x.tone) ? x.tone : '' as Tone }))
    .filter((x) => { const k = x.name.toLowerCase(); if (!k || names.has(k)) return false; names.add(k); return true }).slice(0, MAX_TAGS)
}
export const newTagId = () => `t${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`

// ---------- Reading and writing ----------

const millis = (v: unknown) => (typeof v === 'number' ? v : (v as { toMillis?: () => number } | null)?.toMillis?.() ?? Date.now())
const str = (v: unknown) => (typeof v === 'string' ? v : '')
const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : 0)
const rows = (v: unknown) => (Array.isArray(v) ? v.filter((x) => x && typeof x === 'object') as Record<string, unknown>[] : [])
/** Only a web address is ever opened or shown as a picture. */
const web = (v: unknown) => (/^https:\/\//i.test(str(v)) ? str(v) : '')
const KINDS: FileKind[] = ['image', 'video', 'audio', 'file', 'link']

export const toMsgs = (v: unknown): InboxMsg[] => rows(v).map((m) => ({
  id: str(m.id), at: num(m.at), out: m.out === true, t: str(m.t),
  files: rows(m.files).map((f) => ({ k: KINDS.includes(f.k as FileKind) ? f.k as FileKind : 'file', u: web(f.u), n: str(f.n) })),
}))

/** Older pages put together: oldest first, each message once, and the photo itself rather than the empty place kept for it. */
export function inOrder(msgs: InboxMsg[]): InboxMsg[] {
  const once = new Map<string, InboxMsg>()
  const full = (m: InboxMsg) => m.t !== '' || m.files.some((f) => f.n !== '' || f.k !== 'file')
  for (const m of msgs) { const was = once.get(m.id); if (!was || (!full(was) && full(m))) once.set(m.id, m) }
  return [...once.values()].sort((a, b) => a.at - b.at)
}

export function toInboxChat(id: string, d: DocumentData): InboxChat {
  const ad = d.ad && typeof d.ad === 'object' ? d.ad as Record<string, unknown> : null
  return {
    id, platform: INBOX_PLATFORMS.includes(d.platform) ? d.platform : 'facebook', name: str(d.name), username: str(d.username), link: web(d.link),
    msgs: toMsgs(d.msgs), oldUntil: num(d.oldUntil), lastAt: num(d.lastAt), lastOut: d.lastOut === true, lastText: str(d.lastText), inAt: num(d.inAt),
    ad: ad ? { id: str(ad.id), title: str(ad.title), photo: web(ad.photo), post: str(ad.post), ref: str(ad.ref), at: num(ad.at) } : null,
    seenAt: d.seenAt === undefined ? 0 : millis(d.seenAt), tags: Array.isArray(d.tags) ? d.tags.map(String) : [],
    notes: rows(d.notes).map((n) => ({ at: num(n.at), by: str(n.by), byName: str(n.byName), t: str(n.t) })), leadId: str(d.leadId),
  }
}
export const toTags = (v: unknown): Tag[] => cleanTags(rows(v).map((x) => ({ id: str(x.id), name: str(x.name), tone: str(x.tone) as Tone })).filter((x) => x.id))

export interface InboxBackend {
  /** The newest `n` chats, kept live. */
  watch(n: number, onData: (list: InboxChat[]) => void, onError: (e: Error) => void): () => void
  watchTags(onData: (list: Tag[]) => void, onError: (e: Error) => void): () => void
  /** The messages before the ones on the chat, oldest first. */
  older(c: InboxChat): Promise<InboxMsg[]>
  markSeen(c: InboxChat): Promise<void>
  setTags(c: InboxChat, tags: string[]): Promise<void>
  addNote(c: InboxChat, text: string): Promise<void>
  setLead(c: InboxChat, leadId: string): Promise<void>
  saveTags(list: Tag[]): Promise<void>
}

const noteOf = (text: string): InboxNote => { const m = me(); return { at: Date.now(), by: m.uid, byName: m.name.slice(0, 200), t: text.trim().slice(0, MAX_NOTE) } }

function firestoreInbox(fs: NonNullable<typeof firestore>): InboxBackend {
  const col = collection(fs, 'inbox')
  const at = (c: InboxChat) => doc(col, c.id)
  return {
    watch: (n, onData, onError) => onSnapshot(query(col, orderBy('lastAt', 'desc'), limit(n)), (s) => onData(s.docs.map((x) => toInboxChat(x.id, x.data()))), onError),
    watchTags: (onData, onError) => onSnapshot(doc(fs, 'inboxSetup', 'tags'), (s) => onData(toTags(s.data()?.items)), onError),
    async older(c) {
      const s = await getDocs(query(collection(at(c), 'old'), orderBy('at', 'asc')))
      return inOrder(s.docs.flatMap((x) => toMsgs(x.data().msgs)))
    },
    async markSeen(c) { if (chatUnread(c)) await updateDoc(at(c), { seenAt: serverTimestamp() }) },
    async setTags(c, tags) { await updateDoc(at(c), { tags: [...new Set(tags)].slice(0, MAX_CHAT_TAGS) }) },
    async addNote(c, text) { await updateDoc(at(c), { notes: arrayUnion(noteOf(text)) }) },
    async setLead(c, leadId) { await updateDoc(at(c), { leadId }) },
    async saveTags(list) { await setDoc(doc(fs, 'inboxSetup', 'tags'), { items: cleanTags(list), at: serverTimestamp() }) },
  }
}

// ---------- Demo mode: kept for this visit ----------

let demoTags: Tag[] = [{ id: 'td1', name: 'Gaming PC', tone: 'info' }, { id: 'td2', name: 'Wants delivery', tone: 'good' }, { id: 'td3', name: 'Asked for discount', tone: 'warn' }, { id: 'td4', name: 'Spam', tone: 'bad' }]
let demo: InboxChat[] | null = null
const subs = new Set<() => void>()
function demoChats(): InboxChat[] {
  if (demo) return demo
  const now = Date.now()
  const mk = (id: string, platform: InboxPlatform, name: string, msgs: [boolean, string, number, InboxFile?][], more: Partial<InboxChat> = {}): InboxChat => {
    const list = msgs.map(([out, t, ago, f], i) => ({ id: `${id}-${i}`, at: now - ago * 60_000, out, t, files: f ? [f] : [] }))
    const last = list[list.length - 1], theirs = list.filter((m) => !m.out)
    return { id, platform, name, username: '', link: '', msgs: list, oldUntil: 0, lastAt: last.at, lastOut: last.out, lastText: last.t || '[Photo]', inAt: theirs.length ? theirs[theirs.length - 1].at : 0, ad: null, seenAt: now, tags: [], notes: [], leadId: '', ...more }
  }
  const rtx: InboxAd = { id: '1201', title: 'RTX 5060 gaming build', photo: '', post: '', ref: '', at: now - 3 * 60_000 }
  demo = [
    mk('f_1001', 'facebook', 'Ahmed Samy', [[false, 'السلام عليكم، التجميعة دي لسه متاحة؟', 9], [true, 'وعليكم السلام، أيوه متاحة يا فندم.', 6], [false, 'تمام، رقمي 01001234567 ممكن حد يكلمني؟', 3]], { ad: rtx, seenAt: 0, tags: ['td1'] }),
    mk('i_1002', 'instagram', 'Sara Mohamed', [[false, 'Is the Odyssey G5 in stock?', 55], [true, 'Yes, 27 inch at 165Hz. Would you like it delivered?', 50], [false, 'Yes please, to Smouha', 41]], { username: 'sara.m', link: 'https://ig.me/m/sara.m', seenAt: 0, tags: ['td2'] }),
    mk('f_1003', 'facebook', 'Omar Khaled', [[false, 'Can I get a better price on the B650 board?', 320], [true, 'We can do 200 EGP off with a processor.', 300]], { tags: ['td3'], notes: [{ at: now - 290 * 60_000, by: 'demo-2', byName: 'Mona', t: 'Will visit the shop on Saturday.' }] }),
    mk('f_1004', 'facebook', 'Mariam Adel', [[false, 'How much is the K552?', 1500], [true, 'Good evening, it is 1,450 EGP.', 1490]], { ad: { ...rtx, id: '1202', title: 'Keyboards week' } }),
  ]
  return demo
}
const change = (id: string, patch: (c: InboxChat) => Partial<InboxChat>) => { demo = demoChats().map((c) => (c.id === id ? { ...c, ...patch(c) } : c)); subs.forEach((f) => f()) }
const live = (send: () => void) => { send(); subs.add(send); return () => { subs.delete(send) } }
function localInbox(): InboxBackend {
  return {
    watch: (n, onData) => live(() => onData([...demoChats()].sort((a, b) => b.lastAt - a.lastAt).slice(0, n))),
    watchTags: (onData) => live(() => onData(demoTags)),
    async older() { return [] },
    async markSeen(c) { if (chatUnread(c)) change(c.id, () => ({ seenAt: Date.now() })) },
    async setTags(c, tags) { change(c.id, () => ({ tags })) },
    async addNote(c, text) { change(c.id, (x) => ({ notes: [...x.notes, noteOf(text)] })) },
    async setLead(c, leadId) { change(c.id, () => ({ leadId })) },
    async saveTags(list) { demoTags = cleanTags(list); subs.forEach((f) => f()) },
  }
}

export const inbox: InboxBackend = firestore ? firestoreInbox(firestore) : localInbox()
