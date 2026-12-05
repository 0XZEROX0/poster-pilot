import { type User } from 'firebase/auth'
import { dropProfile, myNameFor } from './profiles'
import { track } from './activity'
import { collection, deleteDoc, doc, getDoc, getDocFromServer, getDocs, onSnapshot, serverTimestamp, setDoc, updateDoc, writeBatch, type Firestore } from 'firebase/firestore'

// Who may use the system (see firestore.rules):
//   members/{uid}    { email, name, role, joinedAt }    the people inside
//   requests/{uid}   { email, name, code, createdAt }   someone who typed the code and waits
//   secret/code      { code, changedAt, resetAt, lastJoin }   the system code, seen by owner and admins; a new one after every accept
//   config/access    { emails }                         the first list, from before codes existed

//   roles/{id}       { name, perms, pages }                    the roles the owner made, and what each may do

/** What a role may do. The same list is in firestore.rules, which is what really enforces it. */
export const PERMS = ['offers.view', 'offers.create', 'offers.approve', 'offers.manage', 'designs.approve', 'designs.redonote', 'fix', 'templates.edit', 'delete', 'schedule', 'brainstorm', 'social.delete', 'people', 'prices.edit', 'prices.web', 'cost', 'prices.designer', 'quotes.all', 'quotes.edit', 'activity.view', 'health.view', 'tickets', 'orders', 'orders.edit', 'orders.delete', 'hr.clock', 'hr', 'hr.fix', 'hr.pen', 'hr.report', 'hr.kpis', 'hr.bonus', 'leads', 'hub', 'hub.task', 'hub.admin'] as const
export type Perm = (typeof PERMS)[number]
export const PERM_LABEL: Record<Perm, [string, string]> = {
  'offers.view': ['See offers', 'See the offers in Designer and their price comparison, without approving or changing anything.'],
  'offers.create': ['Create offers', 'Make a new post and edit its items, prices and caption.'],
  'offers.approve': ['Approve offers', 'Approve or send back offers made by other people, and choose which member a sent-back offer or design goes to, with a note.'],
  'offers.manage': ['Manage all offers', 'For management: edit any offer (products, prices, caption), also after it was approved, and delete it, as long as it is not on the Facebook schedule or posted. Approved offers wait in the Planner.'],
  'designs.approve': ['Approve designs', 'Approve, redo or skip finished posters (Designs).'],
  'designs.redonote': ['Redo with instructions', 'Pressing Redo on a design opens a box to type what is wrong (for example "scale the CPU up a little" or "the cut-out should include the case with the power supply"). Claude reads the note and the poster, turns it into poster settings (size, position, front or back, cut-out) and the design is made again with them. Left empty, it is a plain Redo. A sent-back design goes back to waiting for offer approval. Each note uses the Claude API.'],
  fix: ['Fix problems', 'In Fix: retry, change photos, ignore errors, and change a post\'s products (and the parts of a PC build), then the poster is made again and comes back to Review. In Designer: choose the photo of each part of a PC build.'],
  'templates.edit': ['Edit templates', 'Change the caption templates in Settings, Posters, and save, change and delete the first comment templates (the ready texts before and after the website link).'],
  delete: ['Delete posts', 'Delete posts that are not on the schedule.'],
  schedule: ['Schedule and post', 'Set, move and cancel times in the Planner, post several designs together (one album on Facebook and a carousel on Instagram), and add a website link as the first comment, also one on each photo of an album.'],
  brainstorm: ['Brainstorm posts', 'Use the Brainstorm page: plan which approved post goes out on which day of a week. It is only a plan and never schedules anything.'],
  'social.delete': ['Delete from Facebook and Instagram', 'Take a published post off the Facebook Page and Instagram for good. This cannot be undone. The owner always may.'],
  people: ['Manage people', 'See the system code, accept and remove people.'],
  'prices.edit': ['Edit prices', 'Change prices; add, hide and delete products; tick many products to change or delete them together; add, rename and delete categories; and make PC builds and bundles with their own fixed price.'],
  'prices.web': ['See website prices', 'See Price before and Price after (the static-eg.com prices) in Prices, the product form and the price changes. Hidden from everyone else. The owner always sees them.'],
  cost: ['See and edit cost', 'See and change what each product costs the shop, in Prices and in the Builder, with the profit. Hidden from everyone else.'],
  'prices.designer': ['Send to Designer', 'Send products, bundles and PC builds from Prices to Designer as offers, choosing the design and caption there. Works without Create offers. With Approve designs too, these offers skip offer approval and go straight to their design.'],
  'quotes.all': ["See everyone's quotes", "Watch the quote each person is building, live, and see everyone's saved quotes with who made them. Without it, people see only their own."],
  'quotes.edit': ['Edit live quotes and give extra discount', "Change someone's quote while they build it (from Live quotes): parts, quantities, build discount and extra discount. They see each change at once, with your name."],
  'activity.view': ['See the activity log', 'Open Activity: everything everyone did in the app (offers, prices, quotes, people, settings, engine and website), with filters. Nobody can change or remove a line. The owner always sees it.'],
  'health.view': ['See system health', 'Open System health: whether the server, its internet, n8n, the workflows, the website and Facebook/Instagram are working, failed runs and app errors, and the red banner when the server stops answering. The owner always sees it.'],
  tickets: ['Maintenance tickets', 'See the Maintenance page, open tickets, change their details and add steps to their log (given to warranty, fixed, replaced, delivered and so on), print the receipt and message the customer on WhatsApp. Only the owner can delete a ticket or take a step out.'],
  orders: ['See website orders', 'See the Orders page: the orders customers place on static-eg.com, with their name, phone, address, items, payments and log, and message them on WhatsApp. Without Handle orders, nothing can be changed.'],
  'orders.edit': ['Handle orders', 'Confirm, complete and cancel orders (the website order changes too), set the pickup or delivery date and time, the agreed price and payments, add steps to the log, and change what an order holds (items, quantities, delivery, fee, name, phone, address). Removing an order needs Delete orders. Only the owner can take a step out.'],
  'orders.delete': ['Delete orders', 'Remove an order from the app for good (a website order stays on the website). The owner can always do it.'],
  'hr.clock': ['Clock in and out', "Open HR to clock in and out at the shop (only from inside the shop's location), see their own shifts, late minutes, penalties and KPIs, and get a notification when they are given a penalty or a warning."],
  hr: ['Manage HR', "Everything in HR: the shop location, everyone's shifts and days off, leave balances and rules, the penalty list and automatic penalties, the attendance device, employees without an account, fixing clock-ins, giving penalties, and everyone's attendance."],
  'hr.fix': ['Fix clock-ins and clock-outs', 'Add or correct a clock-in or clock-out for anyone who forgot, from HR (Today and Report). Cannot give penalties, change shifts or see employee files.'],
  'hr.pen': ['Add penalties quickly', 'An Add penalty button at the top of HR and on each person in Today: choose the person, the rule (or type one), the day, and save. They can see earlier penalties to count repeats, but cannot take a penalty back, change shifts or see employee files.'],
  'hr.report': ['Month-end report', "Open HR, Report and print or download the month-end report for everyone: days worked, days off by kind, absences, late and early, overtime and penalties. Read only: it changes nothing and takes nothing off any salary."],
  'hr.kpis': ['KPIs and targets', "Open HR, KPIs and targets: set the measures (like Sales), give each person their monthly targets, and at the end of the month type in what each one really did. Sees everyone's targets and scores."],
  'hr.bonus': ['Bonuses', 'Open HR, Bonuses: set the perfect-attendance bonus (how much, and how many absences or late days still count as perfect), give one-time bonuses with the reason, and take any back. Recorded for the month-end report; nothing is paid yet.'],
  leads: ['Leads', 'See the Leads page, add leads, log follow-ups and status changes, change any lead, and delete a lead with its whole follow-up log.'],
  hub: ['Open the Hub', 'Open the Hub: the team around the Static logo, My tasks (mark them Working on it or Done), Sent tasks, and messages with any member, one conversation per person. New tasks and messages show under the bell.'],
  'hub.task': ['Send tasks to a member', 'Send a member a task with a note and, if needed, the day: from the Hub, or by ticking products in Prices (make a design, an ad, post it, add it to the website, check the price). It shows under their bell and in their Hub tasks.'],
  'hub.admin': ['Manage who is in the Hub', 'In the Hub, open Hub members to add or take out people and choose who can send tasks and messages and who only receives. The owner always can.'],
}
/** 'owner', or the id of a role in `roles`. */
export type Role = string
/** The pages a role can be shown or not. Home and Settings are always there. */
export const PAGES = ['prices', 'builder', 'offers', 'review', 'fix', 'calendar', 'posted', 'database'] as const
export type Page = (typeof PAGES)[number]
/** The pages that show posts. Which of them a role sees decides which posts it may read. */
export const POST_PAGES: Page[] = ['offers', 'review', 'fix', 'calendar', 'posted', 'database']
/** The app where offers and their designs are approved (it was Offers and Review, then Offers & Approvals). */
export const OFFERS_APP = 'Designer'
export const PAGE_LABEL: Record<Page, string> = { prices: 'Prices', builder: 'Builder', offers: OFFERS_APP, review: 'Designs', fix: 'Fix', calendar: 'Planner', posted: 'Posted', database: 'Database' }
/**
 * Stored page ids that are one app in the menu now. Offers and Review (designs) became the one Designer app, but roles
 * keep both ids (they also decide which posts a role may read, in the rules too), so Settings > Roles shows one
 * Designer page that gives or takes both together. A role saved with only one of them keeps what it had until changed.
 */
export const PAGE_PARTS: Partial<Record<Page, Page[]>> = { offers: ['offers', 'review'] }
export const partsOf = (p: Page): Page[] => PAGE_PARTS[p] ?? [p]
/** Whether a role has a menu page: 'all' of its stored ids, 'some' of them, or 'none'. */
export const pageState = (pages: Page[], p: Page): 'all' | 'some' | 'none' => {
  const n = partsOf(p).filter((x) => pages.includes(x)).length
  return n === 0 ? 'none' : n === partsOf(p).length ? 'all' : 'some'
}
/** The pages as Settings > Roles shows them (Designs is part of Designer). */
export const MENU_PAGES: Page[] = PAGES.filter((p) => !Object.entries(PAGE_PARTS).some(([k, parts]) => k !== p && parts!.includes(p)))
/** One part of the app in Settings > Roles: the pages it adds to the menu and its permissions, in small sections. */
export type PermGroup = { id: string; title: string; hint: string; icon: string; pages: Page[]; sections: { title: string; perms: Perm[] }[]; perms: Perm[] }
const group = (g: Omit<PermGroup, 'perms'>): PermGroup => ({ ...g, perms: g.sections.flatMap((x) => x.perms) })
/**
 * How Settings > Roles groups the tick boxes, by the app they belong to. Every permission must be in a group, or nobody
 * can be given it. Only the screen is arranged here: the stored permission ids never change.
 */
export const PERM_GROUPS: PermGroup[] = [
  group({ id: 'prices', title: 'Prices and Builder', hint: 'The price list, PC builds and bundles, and quotes.', icon: 'prices', pages: ['prices', 'builder'], sections: [
    { title: 'Price list', perms: ['prices.edit', 'prices.designer'] },
    { title: 'Hidden prices', perms: ['prices.web', 'cost'] },
    { title: 'Quotes', perms: ['quotes.all', 'quotes.edit'] },
  ] }),
  group({ id: 'designer', title: OFFERS_APP, hint: 'Offers and their designs in one place, fixing problems, and the database.', icon: 'designer', pages: ['offers', 'fix', 'database'], sections: [
    { title: 'Offers', perms: ['offers.view', 'offers.create', 'offers.approve', 'offers.manage'] },
    { title: 'Designs', perms: ['designs.approve', 'designs.redonote'] },
    { title: 'Fixes and templates', perms: ['fix', 'templates.edit'] },
    { title: 'Deleting', perms: ['delete'] },
  ] }),
  group({ id: 'planner', title: 'Planner and posting', hint: 'When posts go out on Facebook and Instagram.', icon: 'calendar', pages: ['calendar', 'posted'], sections: [
    { title: 'Schedule', perms: ['schedule', 'brainstorm'] },
    { title: 'Facebook and Instagram', perms: ['social.delete'] },
  ] }),
  group({ id: 'orders', title: 'Orders', hint: 'Orders from static-eg.com and orders added by hand.', icon: 'cart', pages: [], sections: [
    { title: '', perms: ['orders', 'orders.edit', 'orders.delete'] },
  ] }),
  group({ id: 'leads', title: 'Leads', hint: 'Customers who asked about a product online, and following up with them.', icon: 'user', pages: [], sections: [
    { title: '', perms: ['leads'] },
  ] }),
  group({ id: 'tickets', title: 'Maintenance', hint: 'Maintenance and warranty tickets.', icon: 'wrench', pages: [], sections: [
    { title: '', perms: ['tickets'] },
  ] }),
  group({ id: 'hr', title: 'HR', hint: 'Clocking in, shifts, days off, penalties, KPIs and bonuses.', icon: 'clock', pages: [], sections: [
    { title: 'For every employee', perms: ['hr.clock'] },
    { title: 'Managing', perms: ['hr', 'hr.fix', 'hr.pen'] },
    { title: 'Pay and reports', perms: ['hr.kpis', 'hr.bonus', 'hr.report'] },
  ] }),
  group({ id: 'hub', title: 'Hub', hint: 'The team, and tasks members send each other.', icon: 'hub', pages: [], sections: [
    { title: '', perms: ['hub', 'hub.task', 'hub.admin'] },
  ] }),
  group({ id: 'people', title: 'People and system', hint: 'Who is in the system, what everyone did, and how the system is doing.', icon: 'users', pages: [], sections: [
    { title: '', perms: ['people', 'activity.view', 'health.view'] },
  ] }),
]
/**
 * The kinds of posts a set of pages may read. Every post carries a `zone` the engine keeps up to date
 * (offer, design, fix, approved, posted). The database rules hold the same table. Null means everything.
 */
export function zonesFor(pages: Page[]): string[] | null {
  if (POST_PAGES.every((p) => pages.includes(p))) return null
  const has = (...list: Page[]) => list.some((p) => pages.includes(p))
  return [has('offers') && 'offer', has('review', 'database') && 'design', has('review', 'fix', 'database') && 'fix', has('calendar', 'database') && 'approved', has('calendar', 'posted', 'database') && 'posted'].filter((z): z is string => Boolean(z))
}
/** `pages` is what the role sees in the menu. A page also needs its permission, so this can only hide. */
export type RoleDef = { id: string; name: string; perms: Perm[]; pages: Page[] }
/** The two roles every system starts with. The owner can change what they may do. */
export const BUILT_IN: RoleDef[] = [
  { id: 'admin', name: 'Admin', perms: [...PERMS], pages: [...PAGES] },
  { id: 'member', name: 'Member', perms: ['offers.view', 'offers.create', 'offers.approve', 'designs.approve', 'fix', 'templates.edit', 'delete', 'schedule', 'brainstorm', 'prices.edit', 'prices.web', 'prices.designer', 'tickets', 'hub', 'hub.task'], pages: [...PAGES] },
]
export type Member = { uid: string; email: string; name: string; role: Role; joinedAt: number }
export type JoinRequest = { uid: string; email: string; name: string; createdAt: number }
/** Where a signed-in person stands. 'legacy' means the database still runs the old access list. */
export type Access = 'checking' | 'legacy' | 'in' | 'outside' | 'waiting'
/** Where the person stands, and with which role once inside. */
export type Standing = { access: Access; role: Role; roleName: string; perms: Perm[]; pages: Page[] }

/** A request nobody answered for this long no longer counts. */
export const REQUEST_DAYS = 7

const denied = (e: unknown) => (e as { code?: string }).code === 'permission-denied'
const millis = (v: unknown) => (typeof v === 'number' ? v : (v as { toMillis?: () => number } | null)?.toMillis?.() ?? 0)

/** A new system code: easy to copy and paste, far too long to guess. */
export function newCode(): string {
  const abc = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'
  const bytes = crypto.getRandomValues(new Uint8Array(16))
  const letters = [...bytes].map((b) => abc[b % abc.length]).join('')
  return `STATIC-${letters.match(/.{4}/g)!.join('-')}`
}

const out = (access: Access): Standing => ({ access, role: '', roleName: '', perms: [], pages: [] })
/**
 * Roles saved before version 17 hold the older, longer list of permissions. They are read through the steps below, so
 * nobody loses anything: first the permissions that came later (given then to roles saved before them), then each
 * older permission becomes the one it was merged into. The owner's app writes every such role again in the new form
 * (upgradeRoles), and the database rules only know the new list.
 */
const ROLE_VERSION = 17
/** Permissions every role saved before them got, by version. */
const ADDED_IN: [number, string][] = [[2, 'prices.web'], [4, 'prices.quick'], [9, 'notify'], [10, 'hub'], [11, 'hub.chat'], [13, 'prices.tags'], [15, 'hr.mypen']]
/** Permissions a role saved before them got when it had any of the listed ones. */
const ADDED_IF: [number, string, string[]][] = [[5, 'prices.bundles.send', ['designs.approve', 'prices.designer']], [6, 'prices.builds.send', ['designs.approve', 'prices.designer']],
  [7, 'builds.photos', ['offers.create', 'designs.approve', 'fix', 'offers.manage']],
  [8, 'designs.building', ['offers.create', 'offers.approve', 'designs.approve', 'fix', 'offers.manage', 'prices.designer', 'prices.bundles.send', 'prices.builds.send']],
  [9, 'designs.sendto', ['offers.approve']], [10, 'hub.task', ['people', 'designs.sendto']], [12, 'prices.sendto', ['prices.edit', 'prices.designer']],
  [14, 'hub.admin', ['people']], [16, 'fix.items', ['offers.approve', 'designs.approve', 'offers.manage']]]
/**
 * Version 17 merged permissions that always went together. Each older id here now lives inside the one it points to.
 * Ids that are gone without a target either only worked together with another permission (which the role keeps), or
 * are now there for everyone: Quick view, New arrival / Back in stock tags, posters being built, the bell, and an
 * employee's own KPIs and penalty notifications (with Clock in and out).
 */
export const MERGED: Record<string, Perm> = {
  'prices.categories': 'prices.edit', 'prices.bundles.send': 'prices.designer', 'prices.builds.send': 'prices.designer', 'prices.sendto': 'hub.task',
  'quotes.discount': 'quotes.edit', 'builds.photos': 'fix', 'fix.items': 'fix', 'comment.templates': 'templates.edit',
  'schedule.together': 'schedule', 'schedule.comment': 'schedule', 'comment.photos': 'schedule', 'orders.change': 'orders.edit',
  'leads.edit': 'leads', 'leads.delete': 'leads', 'tickets.edit': 'tickets', 'hub.chat': 'hub',
  'hr.staff': 'hr', 'hr.device': 'hr', 'hr.leave': 'hr', 'hr.rules': 'hr', 'hr.auto': 'hr',
}
type SavedRole = { name?: string; perms?: string[]; pages?: string[]; v?: number }
/** What a role saved before version 17 held, in the old ids, with the permissions it got later. */
function olderPerms(data: SavedRole): string[] {
  const v = typeof data.v === 'number' ? data.v : 1
  const had = data.perms ?? []
  const more = [...ADDED_IN.filter(([n]) => v < n).map(([, q]) => q), ...ADDED_IF.filter(([n, , any]) => v < n && any.some((x) => had.includes(x))).map(([, q]) => q)]
  return [...new Set([...had, ...more])]
}
/** The new permissions of a saved role. */
export function permsOfSaved(data: SavedRole): Perm[] {
  const v = typeof data.v === 'number' ? data.v : 1
  const had = v >= ROLE_VERSION ? (data.perms ?? []) : olderPerms(data)
  return PERMS.filter((p) => had.includes(p) || had.some((o) => MERGED[o] === p))
}
const asRole = (id: string, data: SavedRole | undefined): RoleDef | null => {
  if (!data) return null
  // A role saved before pages existed sees every page.
  return { id, name: data.name ?? id, perms: permsOfSaved(data), pages: PAGES.filter((p) => !Array.isArray(data.pages) || data.pages.includes(p)) }
}
/**
 * Writes every role saved before version 17 again in the new form, when the owner opens the app. Until the new database
 * rules are published it also keeps the old ids, so the rules that are still live see the same role as before.
 */
export async function upgradeRoles(db: Firestore) {
  // Once done on this device, it is not read again (the roles stay in the new form).
  const KEY = `posterpilot.roles.v${ROLE_VERSION}`
  try { if (localStorage.getItem(KEY)) return } catch { /* no storage: check every time */ }
  const saved = await getDocs(collection(db, 'roles'))
  let done = true
  for (const d of saved.docs) {
    const data = d.data() as SavedRole
    if (typeof data.v === 'number' && data.v >= ROLE_VERSION) continue
    const perms = permsOfSaved(data)
    const base = { name: data.name ?? d.id, ...(Array.isArray(data.pages) ? { pages: data.pages } : {}), v: ROLE_VERSION }
    // The new rules refuse the old ids: then the new ones alone.
    await setDoc(doc(db, 'roles', d.id), { ...base, perms: [...new Set([...perms, ...olderPerms(data)])] })
      .catch((e) => (denied(e) ? setDoc(doc(db, 'roles', d.id), { ...base, perms }) : Promise.reject(e)))
      .catch(() => { done = false })
  }
  if (done) try { localStorage.setItem(KEY, '1') } catch { /* no storage */ }
}

/** What a role may do. A built-in role the owner never saved works as it always did. */
async function standing(db: Firestore, role: Role): Promise<Standing> {
  if (role === 'owner') return { access: 'in', role, roleName: 'Owner', perms: [...PERMS], pages: [...PAGES] }
  const fallback = BUILT_IN.find((r) => r.id === role) ?? { id: role, name: role, perms: [], pages: [...PAGES] }
  const snap = await getDoc(doc(db, 'roles', role)).catch(() => null)
  const def = (snap?.exists() ? asRole(role, snap.data()) : null) ?? fallback
  return { access: 'in', role, roleName: def.name, perms: def.perms, pages: def.pages }
}

const profile = (user: User, role: Role) => ({ email: user.email ?? '', name: myNameFor(user), role, joinedAt: Date.now() })

/**
 * Finds out where the person stands, and lets the people of the first list in: the owner is its
 * first email, the others become members. Everyone else has to ask with the code.
 */
export async function findAccess(db: Firestore, user: User): Promise<Standing> {
  const mine = doc(db, 'members', user.uid)
  try {
    const snap = await getDocFromServer(mine)
    if (snap.exists()) return standing(db, snap.data().role as Role)
  } catch (e) {
    // Old rules know nothing about members: carry on as before.
    if (denied(e)) return out('legacy')
    // Offline: trust what this device last saw.
    const cached = await getDoc(mine).catch(() => null)
    return cached?.exists() ? standing(db, cached.data().role as Role) : out('checking')
  }
  for (const role of ['owner', 'member'] as const) {
    try {
      await setDoc(mine, profile(user, role))
      if (role === 'owner') await setDoc(doc(db, 'secret', 'code'), { code: newCode(), changedAt: Date.now() }).catch(() => {})
      return standing(db, role)
    } catch (e) {
      if (!denied(e)) throw e
    }
  }
  const asked = await getDocFromServer(doc(db, 'requests', user.uid)).catch(() => null)
  return out(asked?.exists() && Date.now() - millis(asked.data().createdAt) < REQUEST_DAYS * 86400000 ? 'waiting' : 'outside')
}

/** Asks to join with the system code. Returns false when the code is not the right one. */
export async function askToJoin(db: Firestore, user: User, code: string): Promise<boolean> {
  try {
    await setDoc(doc(db, 'requests', user.uid), { email: user.email ?? '', name: myNameFor(user), code: code.trim().toUpperCase(), createdAt: serverTimestamp() })
    return true
  } catch (e) {
    if (denied(e)) return false
    throw e
  }
}

export const cancelRequest = (db: Firestore, uid: string) => deleteDoc(doc(db, 'requests', uid))

/** Tells a waiting person the moment they are let in. */
export const watchMembership = (db: Firestore, uid: string, onRole: (role: Role) => void) =>
  onSnapshot(doc(db, 'members', uid), (snap) => snap.exists() && onRole(snap.data().role as Role), () => {})

export type Team = { code: string; members: Member[]; requests: JoinRequest[]; roles: RoleDef[] }

/** Everything the Members section shows. Read once when it opens, not listened to. */
export async function loadTeam(db: Firestore): Promise<Team> {
  const [code, members, requests, saved] = await Promise.all([getDoc(doc(db, 'secret', 'code')), getDocs(collection(db, 'members')), getDocs(collection(db, 'requests')), getDocs(collection(db, 'roles')).catch(() => null)])
  const roles = (saved?.docs ?? []).map((d) => asRole(d.id, d.data())!).filter(Boolean)
  for (const r of [...BUILT_IN].reverse()) if (!roles.some((x) => x.id === r.id)) roles.unshift(r)
  const rank = (role: Role) => (role === 'owner' ? -1 : roles.findIndex((r) => r.id === role))
  const order = { get: rank }
  return {
    roles,
    code: (code.data()?.code as string | undefined) ?? '',
    members: members.docs.map((d) => ({ ...(d.data() as Omit<Member, 'uid'>), uid: d.id })).sort((a, b) => order.get(a.role) - order.get(b.role) || a.email.localeCompare(b.email)),
    requests: requests.docs
      .map((d) => ({ uid: d.id, email: d.data().email as string, name: d.data().name as string, createdAt: millis(d.data().createdAt) }))
      .filter((r) => Date.now() - r.createdAt < REQUEST_DAYS * 86400000)
      .sort((a, b) => a.createdAt - b.createdAt),
  }
}

export async function accept(db: Firestore, r: JoinRequest) {
  const run = (rotate: boolean) => {
    const batch = writeBatch(db)
    batch.set(doc(db, 'members', r.uid), { email: r.email, name: r.name, role: 'member', joinedAt: Date.now() })
    batch.delete(doc(db, 'requests', r.uid))
    // The code is used up: the next person needs the new one. The database insists on this.
    if (rotate) batch.set(doc(db, 'secret', 'code'), { code: newCode(), changedAt: Date.now(), lastJoin: r.uid }, { merge: true })
    return batch.commit()
  }
  // A database still on the earlier rules knows nothing about changing the code here.
  await run(true).catch((e) => (denied(e) ? run(false) : Promise.reject(e)))
  track('people', 'join.accepted', { what: personLabel(r), ref: r.uid })
}

/** How a person is named in the activity log. */
const personLabel = (p: { name?: string; email?: string }) => [p.name, p.email].filter(Boolean).join(' · ')

export async function decline(db: Firestore, r: JoinRequest) {
  await deleteDoc(doc(db, 'requests', r.uid))
  track('people', 'join.declined', { what: personLabel(r), ref: r.uid })
}

/** Removes a person, and takes them off the first list so they cannot walk back in. */
export async function removeMember(db: Firestore, m: Member) {
  const list = doc(db, 'config', 'access')
  const emails = ((await getDoc(list).catch(() => null))?.data()?.emails as string[] | undefined) ?? []
  if (emails.includes(m.email) && emails[0] !== m.email) await updateDoc(list, { emails: emails.filter((e) => e !== m.email) })
  await deleteDoc(doc(db, 'members', m.uid))
  // Their picture goes too, so the Hub and Send to stop listing them.
  await deleteDoc(doc(db, 'profiles', m.uid)).catch(() => {})
  dropProfile(m.uid)
  track('people', 'member.removed', { what: personLabel(m), ref: m.uid })
}

/** Gives a person a role. The database accepts only a role that exists. */
export async function setRole(db: Firestore, m: Member, role: Role, names: { from: string; to: string }) {
  await updateDoc(doc(db, 'members', m.uid), { role })
  track('people', 'member.role', { what: personLabel(m), note: `${names.from} → ${names.to}`, ref: m.uid })
}

export async function saveRole(db: Firestore, r: RoleDef) {
  await setDoc(doc(db, 'roles', r.id), { name: r.name.trim(), perms: r.perms, pages: r.pages, v: ROLE_VERSION })
  track('people', 'role.saved', { what: r.name.trim(), note: `${r.perms.length} permissions: ${r.perms.join(', ') || '-'} · pages: ${r.pages.join(', ') || '-'}`, ref: r.id })
}
export async function deleteRole(db: Firestore, r: { id: string; name: string }) {
  await deleteDoc(doc(db, 'roles', r.id))
  track('people', 'role.deleted', { what: r.name, ref: r.id })
}
/** An id for a new role: short, and never one of the reserved names. */
export const newRoleId = () => `r${Date.now().toString(36)}`

/** A new code. Requests made with the old one can no longer be accepted. */
export async function resetCode(db: Firestore): Promise<string> {
  const code = newCode()
  await setDoc(doc(db, 'secret', 'code'), { code, changedAt: Date.now(), resetAt: serverTimestamp() })
  // The code itself is never written into the log.
  track('people', 'code.reset')
  return code
}
