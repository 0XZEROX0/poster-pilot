import { useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from 'react'
import { chatIdOf, chats, isUnread, MAX_TEXT, otherOf, useMyChats, type Chat } from '../data/chats'
import { addDays, cairoNow } from '../data/logic'
import { nameOf } from '../data/profiles'
import { allowed, myId } from '../data/store'
import { HUB_LEVEL_HINT, HUB_LEVEL_LABEL, HUB_LEVELS, inHub, loadHub, mayChat, mayManageHub, maySendTask, mayStartChat, setLevel, setLevelOf, useHubAccess, type HubLevel } from '../data/hub'
import { ALL_DONE_LIMIT, ASK_LABEL, isLate, isNews, STATUS_LABEL, statusOf, tasks, TASK_STATUSES, useMyTasks, type Task, type TaskStatus } from '../data/tasks'
import { useKept } from '../data/kept'
import { locale, t, tn } from '../i18n'
import { Sheet } from './Sheet'
import { useMembers } from './SendTo'
import { useDesktop } from './useDesktop'
import { Avatar, Empty, FilterBar, FilterPick, Icon, agoLabel, showToast } from './ui'
import { picked } from '../data/picks'

// The Hub: the team around the Static logo. Tap a member to send them a task. My tasks is everything sent to this
// person (designs sent back to them too), Sent tasks is what they sent and where each one stands.
//
// Reads: My tasks uses the bell's own listener (open tasks only); done and sent tasks are read once, when asked.

type View = 'team' | 'chats' | 'mine' | 'sent' | 'all' | 'members'
const VIEWS: View[] = ['team', 'chats', 'mine', 'sent', 'all', 'members']
const VIEW_LABEL: Record<View, string> = { team: 'Team', chats: 'Messages', mine: 'My tasks', sent: 'Sent tasks', all: 'All tasks', members: 'Hub members' }

/** The view in the address: #/hub, #/hub/chats, #/hub/mine, #/hub/sent, and #/hub/chat/<member> opens a conversation. */
const viewFromHash = (): View => {
  const v = location.hash.replace(/^#\/hub\/?/, '').split('/')[0] as View
  return VIEWS.includes(v) ? v : 'team'
}
const chatFromHash = () => location.hash.match(/^#\/hub\/chat\/([^/]+)/)?.[1] ?? null


/** 'See everyone's tasks': the All tasks tab. */
const seesAll = () => allowed('hub.all')
/** Penalty notices (HR) are never changed from the Hub. */
const managed = (x: Task) => x.app !== 'hr'

/**
 * Under a task someone else got: change its progress ('Change any task's progress'), what it says ('Edit any task')
 * or delete it ('Delete any task'). Each one only shows with its own permission.
 */
function TaskManage({ x, today, onChanged }: { x: Task; today: string; onChanged: () => void }) {
  const progress = allowed('hub.progress') && managed(x)
  const editing = allowed('hub.edit') && managed(x)
  const deleting = allowed('hub.delete') && managed(x)
  const [form, setForm] = useState<{ title: string; note: string; due: string } | null>(null)
  const [sure, setSure] = useState(false)
  const [busy, setBusy] = useState(false)
  if (!progress && !editing && !deleting) return null
  const run = async (p: Promise<void>, done: string) => {
    setBusy(true)
    try { await p; showToast(t(done)); setForm(null); setSure(false); onChanged() } catch (e) { refused(e) }
    setBusy(false)
  }
  if (form) return (
    <div className="form hub-edit">
      <label><span>{t('What should they do?')}</span><input dir="auto" value={form.title} maxLength={300} autoFocus onChange={(e) => setForm({ ...form, title: e.target.value })} /></label>
      <label><span>{t('Note (optional)')}</span><textarea dir="auto" rows={3} maxLength={1000} value={form.note} onChange={(e) => setForm({ ...form, note: e.target.value })} /></label>
      <label><span>{t('Done by (optional)')}</span><input type="date" value={form.due} max={addDays(today, 365)} onChange={(e) => setForm({ ...form, due: e.target.value })} /></label>
      <div className="actions">
        <button className="btn btn-primary" disabled={busy || (x.app === 'hub' && !form.title.trim())} onClick={() => run(tasks.edit(x, form), 'Saved')}>{t('Save')}</button>
        <button className="btn btn-ghost" onClick={() => setForm(null)}>{t('Cancel')}</button>
      </div>
    </div>
  )
  return (
    <div className="hub-actions hub-manage">
      {progress && (
        <select aria-label={t('Progress')} value={statusOf(x)} disabled={busy} onChange={(e) => void run(tasks.setStatus(x, e.target.value as TaskStatus), 'Saved')}>
          {TASK_STATUSES.map((st) => <option key={st} value={st}>{t(STATUS_LABEL[st])}</option>)}
        </select>
      )}
      {editing && <button className="btn" disabled={busy} onClick={() => setForm({ title: x.title, note: x.note, due: x.due })}>{t('Edit')}</button>}
      {deleting && !sure && <button className="btn btn-ghost" disabled={busy} onClick={() => setSure(true)}>{t('Delete')}</button>}
      {deleting && sure && <>
        <button className="btn btn-danger" disabled={busy} onClick={() => run(tasks.remove(x), 'Task deleted')}>{t('Delete this task')}</button>
        <button className="btn btn-ghost" onClick={() => setSure(false)}>{t('Cancel')}</button>
      </>}
    </div>
  )
}

const STATUS_TONE: Record<TaskStatus, string> = { new: 'chip-info', seen: '', doing: 'chip-warn', done: 'chip-good' }
const APP_LABEL: Record<Task['app'], string> = { designs: 'Design', hub: 'Task', prices: 'Product', hr: 'Penalty' }

const dayLabel = (date: string) => new Date(`${date}T12:00:00Z`).toLocaleDateString(locale(), { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' })
const when = (ms: number) => (Date.now() - ms < 86400_000 ? agoLabel(ms) : new Date(ms).toLocaleDateString(locale(), { day: 'numeric', month: 'short' }))
const refused = (e: unknown) => {
  console.error(e)
  showToast(/permission/i.test(String(e)) ? t('Your role does not allow this. Make sure the latest rules are published in Firebase.') : t('Could not save. Check the connection and try again.'))
}

/** "Due Fri 5 Dec", red once the day has passed. */
function DueChip({ x, today }: { x: Task; today: string }) {
  if (!x.due || x.done) return null
  if (x.due < today) return <span className="chip chip-bad">{tn('Late, due %d', { d: dayLabel(x.due) })}</span>
  if (x.due === today) return <span className="chip chip-warn">{t('Due today')}</span>
  return <span className="chip">{tn('Due %d', { d: dayLabel(x.due) })}</span>
}

export function StatusChip({ x }: { x: Task }) {
  const s = statusOf(x)
  return <span className={`chip ${STATUS_TONE[s]}`}>{t(STATUS_LABEL[s])}</span>
}

export function HubView({ onOpenTask }: { onOpenTask: (x: Task) => void }) {
  const desktop = useDesktop()
  const [view, setView] = useState<View>(viewFromHash)
  const [to, setTo] = useState<string | null>(chatFromHash)
  useEffect(() => {
    const onHash = () => { setView(viewFromHash()); const c = chatFromHash(); if (c) setTo(c) }
    addEventListener('hashchange', onHash)
    return () => removeEventListener('hashchange', onHash)
  }, [])
  const pick = (v: View) => { location.hash = v === 'team' ? '#/hub' : `#/hub/${v}` }
  const me = myId() || 'demo-you'
  // Penalties and warnings are news under the bell, not tasks.
  const { list: all } = useMyTasks(me)
  const open = useMemo(() => all.filter((x) => !isNews(x)), [all])
  const { list: talks } = useMyChats(mayChat() ? me : undefined)
  const today = cairoNow().date
  const waiting = open.filter((x) => !x.read).length
  const unread = talks.filter((c) => isUnread(c, me)).length
  useHubAccess()
  // Opening the Hub reads who is in it again, so a change made by another admin shows.
  useEffect(() => { void loadHub(true) }, [])
  const views = VIEWS.filter((v) => (v === 'chats' ? mayChat() : v === 'members' ? mayManageHub() : v === 'all' ? seesAll() : v === 'sent' ? maySendTask() || view === 'sent' : true))
  // Closing a conversation opened from the bell leaves the address on the Hub.
  const close = () => { setTo(null); if (chatFromHash()) history.replaceState(null, '', '#/hub') }

  return (
    <div className="mt hub">
      <div className="sections hub-tabs" role="tablist" aria-label={t('Hub')}>
        {views.map((v) => (
          <button key={v} role="tab" aria-selected={view === v} className={view === v ? 'on' : ''} onClick={() => pick(v)}>
            {t(VIEW_LABEL[v])}
            {v === 'mine' && open.length > 0 && <i className={`hub-count${waiting ? ' hub-count-new' : ''}`}>{open.length}</i>}
            {v === 'chats' && unread > 0 && <i className="hub-count hub-count-new">{unread}</i>}
          </button>
        ))}
      </div>
      {view === 'team' && (
        <div className={desktop ? 'hub-split' : ''}>
          <Orbit open={open} talks={talks} me={me} onPick={setTo} />
          {desktop && (
            <section className="hub-side">
              <h3>{t('Waiting for you')}</h3>
              {open.length === 0 ? <p className="muted">{t('Nothing sent to you right now.')}</p> : (
                <div className="mt-list">
                  {open.slice(0, 6).map((x) => <TaskCard key={x.id} x={x} today={today} mine onOpenTask={onOpenTask} />)}
                  {open.length > 6 && <button className="link" onClick={() => pick('mine')}>{tn('See all %n', { n: open.length })}</button>}
                </div>
              )}
            </section>
          )}
        </div>
      )}
      {view === 'chats' && <ChatList talks={talks} me={me} onPick={setTo} />}
      {view === 'mine' && <MyTasks me={me} open={open} today={today} onOpenTask={onOpenTask} />}
      {view === 'sent' && <SentTasks me={me} today={today} />}
      {view === 'all' && seesAll() && <AllTasks today={today} />}
      {view === 'members' && mayManageHub() && <HubMembers me={me} />}
      {to && <SendSheet uid={to} me={me} open={open} talk={talks.find((c) => c.id === chatIdOf(me, to))} today={today} onClose={close} onOpenTask={onOpenTask} />}
    </div>
  )
}

/**
 * The team as bubbles on rings around the Static logo. Up to 8 on the inner ring, the rest on the outer ones.
 * Each bubble shows how many open tasks that person sent this one.
 */
function Orbit({ open, talks, me, onPick }: { open: Task[]; talks: Chat[]; me: string; onPick: (uid: string) => void }) {
  useHubAccess()
  // Only people in the system now (removed ones drop off) and not taken out of the Hub.
  const members = useMembers().filter((m) => inHub(m.uid))
  const rings: { uid: string; name: string }[][] = []
  for (let rest = members, size = 8; rest.length; size += 6) { rings.push(rest.slice(0, size)); rest = rest.slice(size) }
  const fromCount = (uid: string) => open.filter((x) => x.from === uid).length
  const unreadFrom = new Set(talks.filter((c) => isUnread(c, me)).map((c) => otherOf(c, me)))
  // Ring radius as a share of the circle; more rings sit closer together.
  // Each ring starts at a different angle, so bubbles of two rings do not line up.
  const angle = (n: number, i: number, j: number) => (-90 + (360 / n) * j + i * 22) * (Math.PI / 180)
  const radius = (i: number) => (rings.length === 1 ? 34 : 24 + (i * 20) / Math.max(1, rings.length - 1))
  return (
    <section className={`hub-orbit rings-${Math.min(rings.length, 3)}`} aria-label={t('Team')}>
      {rings.map((_, i) => <span key={i} className="hub-ring" style={{ '--r': `${radius(i) * 2}%` } as CSSProperties} aria-hidden="true" />)}
      <svg className="hub-lines" viewBox="0 0 100 100" aria-hidden="true">
        {rings.flatMap((ring, i) => ring.map((m, j) => {
          const a = angle(ring.length, i, j)
          return <line key={m.uid} x1="50" y1="50" x2={50 + radius(i) * Math.cos(a)} y2={50 + radius(i) * Math.sin(a)} />
        }))}
      </svg>
      <div className="hub-core">
        <img src={`${import.meta.env.BASE_URL}static-logo.png`} alt="Static" />
      </div>
      {rings.flatMap((ring, i) => ring.map((m, j) => {
        const a = angle(ring.length, i, j)
        const r = radius(i)
        const n = fromCount(m.uid)
        return (
          <button key={m.uid} className="hub-bubble" style={{ left: `${50 + r * Math.cos(a)}%`, top: `${50 + r * Math.sin(a)}%`, '--d': `${(i * 7 + j) % 9}` } as CSSProperties}
            onClick={() => onPick(m.uid)} title={m.name}>
            <span className="hub-face">
              <Avatar uid={m.uid} name={m.name} size={56} />
              {n > 0 && <i className="badge" title={t('Open tasks from them')}>{n}</i>}
              {unreadFrom.has(m.uid) && <i className="hub-msg-dot" title={t('New message')}><Icon name="chat" size={12} /></i>}
            </span>
            <span className="hub-name" dir="auto">{m.name.split(/\s+/)[0]}</span>
          </button>
        )
      }))}
      {members.length === 0 && <p className="hub-alone muted">{t('Nobody else is in the system yet.')}</p>}
      <p className="hub-hint muted">{t(maySendTask() && mayChat() ? 'Tap someone to message them or send them a task.' : maySendTask() ? 'Tap someone to send them a task.' : mayChat() ? 'Tap someone to message them.' : 'Tap someone to see what they sent you.')}</p>
    </section>
  )
}

/** One task. `mine`: sent to this person (they can mark it); otherwise one they sent (they follow it). */
function TaskCard({ x, today, mine, both, onOpenTask, onChanged }: { x: Task; today: string; mine: boolean; both?: boolean; onOpenTask?: (x: Task) => void; onChanged?: () => void }) {
  const [busy, setBusy] = useState(false)
  const run = (p: Promise<void>) => { setBusy(true); p.catch(refused).finally(() => setBusy(false)) }
  const who = mine || both ? { uid: x.from, name: nameOf(x.from, x.fromName) } : { uid: x.to, name: nameOf(x.to, x.toName) }
  const s = statusOf(x)
  const stamp = s === 'done' ? x.doneAt : s === 'doing' ? x.doingAt : s === 'seen' ? x.readAt : 0
  return (
    <article className={`mt-card hub-task${isLate(x, today) ? ' late' : ''}${mine && !x.read ? ' hub-unread' : ''}`}>
      <span className="mt-row">
        <span className="hub-who"><Avatar uid={who.uid} name={who.name} size={28} /><span dir="auto">{both ? tn('%from to %to', { from: who.name, to: nameOf(x.to, x.toName) }) : mine ? who.name : tn('To %name', { name: who.name })}</span></span>
        <StatusChip x={x} />
      </span>
      {x.ask && <span className="hub-ask"><Icon name="prices" size={15} />{t(ASK_LABEL[x.ask])}</span>}
      <b dir="auto">{x.items.length > 1 ? tn('%n products', { n: x.items.length }) : x.title || t(APP_LABEL[x.app])}</b>
      {x.items.length > 1 && <ul className="hub-items">{x.items.slice(0, 6).map((i) => <li key={`${i.c}/${i.p}`} dir="auto">{i.n}</li>)}{x.items.length > 6 && <li className="muted">{tn('and %n more', { n: x.items.length - 6 })}</li>}</ul>}
      {x.note && <span className="t2 hub-note" dir="auto">{x.note}</span>}
      <span className="mt-row">
        <small className="muted">{x.app !== 'hub' ? `${t(APP_LABEL[x.app])} · ` : ''}{when(x.at)}{stamp ? ` · ${t(STATUS_LABEL[s])} ${when(stamp)}` : ''}</small>
        <DueChip x={x} today={today} />
      </span>
      {mine && (
        <div className="hub-actions">
          {x.app !== 'hub' && onOpenTask && <button className="btn" onClick={() => { void tasks.markRead(x).catch(() => {}); onOpenTask(x) }}>{t('Open')}</button>}
          {!x.done && <button className="btn" disabled={busy} onClick={() => run(tasks.setDoing(x, !x.doing))}>{t(x.doing ? 'Not started' : 'Working on it')}</button>}
          <button className={`btn${x.done ? ' btn-ghost' : ' btn-primary'}`} disabled={busy} onClick={() => run(tasks.setDone(x, !x.done))}>
            {x.done ? t('Not done') : <><Icon name="check" size={16} />{t('Done')}</>}
          </button>
        </div>
      )}
      {!mine && onChanged && <TaskManage x={x} today={today} onChanged={onChanged} />}
    </article>
  )
}

type MineShow = 'open' | 'late' | TaskStatus
function MyTasks({ me, open, today, onOpenTask }: { me: string; open: Task[]; today: string; onOpenTask: (x: Task) => void }) {
  const [show, setShow] = useKept<MineShow>('hub.mine.show', 'open')
  const [from, setFrom] = useKept('hub.mine.from', '')
  const [done, setDone] = useState<Task[] | null>(null)
  useEffect(() => {
    if (show === 'done' && !done) tasks.loadDone(me).then((l) => setDone(l.filter((x) => !isNews(x))), refused)
  }, [show, done, me])
  // A task marked done or put back moves between the two lists: read the done ones again next time.
  useEffect(() => { setDone(null) }, [open.length])
  const base = show === 'done' ? done ?? [] : open
  const inShow = (x: Task) => show === 'open' || show === 'done' ? true : show === 'late' ? isLate(x, today) : statusOf(x) === show
  const senders = [...new Map(base.map((x) => [x.from, nameOf(x.from, x.fromName)])).entries()].sort((a, b) => a[1].localeCompare(b[1]))
  const list = base.filter((x) => inShow(x) && picked(from, x.from))
    // Late first, then by the day due, then the newest.
    .sort((a, b) => Number(isLate(b, today)) - Number(isLate(a, today)) || (a.due || '9999').localeCompare(b.due || '9999') || b.at - a.at)
  const count = (f: (x: Task) => boolean) => open.filter(f).length
  return (
    <>
      <FilterBar>
        <FilterPick label={t('Show')} value={show} onChange={(v) => setShow(v as MineShow)}
          options={[
            { value: 'open', label: t('Open'), count: open.length },
            { value: 'late', label: t('Late'), count: count((x) => isLate(x, today)) },
            ...TASK_STATUSES.filter((s) => s !== 'done').map((s) => ({ value: s, label: t(STATUS_LABEL[s]), count: count((x) => statusOf(x) === s) })),
            { value: 'done', label: t('Done') },
          ]} />
        {senders.length > 1 && (
          <FilterPick multi label={t('From')} value={from} onChange={setFrom}
            options={[{ value: '', label: t('Everyone') }, ...senders.map(([uid, name]) => ({ value: uid, label: name }))]} />
        )}
      </FilterBar>
      <div className="mt-list hub-list">
        {show === 'done' && !done ? <p className="muted">{t('Loading…')}</p>
          : list.length === 0 ? <Empty icon="check" text={t(show === 'done' ? 'Nothing done yet.' : 'Nothing sent to you right now.')} />
            : list.map((x) => <TaskCard key={x.id} x={x} today={today} mine onOpenTask={onOpenTask} />)}
      </div>
    </>
  )
}

type SentShow = 'open' | 'late' | 'all' | TaskStatus
function SentTasks({ me, today }: { me: string; today: string }) {
  const [list, setList] = useState<Task[] | null>(null)
  const [show, setShow] = useKept<SentShow>('hub.sent.show', 'open')
  const [to, setTo] = useKept('hub.sent.to', '')
  const load = () => { setList(null); tasks.loadSent(me).then(setList, (e) => { setList([]); refused(e) }) }
  useEffect(load, [me])
  const all = list ?? []
  const inShow = (x: Task) => show === 'all' ? true : show === 'open' ? !x.done : show === 'late' ? isLate(x, today) : statusOf(x) === show
  const people = [...new Map(all.map((x) => [x.to, nameOf(x.to, x.toName)])).entries()].sort((a, b) => a[1].localeCompare(b[1]))
  const shown = all.filter((x) => inShow(x) && picked(to, x.to))
  const count = (f: (x: Task) => boolean) => all.filter((x) => f(x) && picked(to, x.to)).length
  return (
    <>
      <FilterBar>
        <FilterPick label={t('Show')} value={show} onChange={(v) => setShow(v as SentShow)}
          options={[
            { value: 'open', label: t('Not done yet'), count: count((x) => !x.done) },
            { value: 'late', label: t('Late'), count: count((x) => isLate(x, today)) },
            ...TASK_STATUSES.map((s) => ({ value: s, label: t(STATUS_LABEL[s]), count: count((x) => statusOf(x) === s) })),
            { value: 'all', label: t('All'), count: count(() => true) },
          ]} />
        {people.length > 1 && (
          <FilterPick multi label={t('Sent to')} value={to} onChange={setTo}
            options={[{ value: '', label: t('Everyone') }, ...people.map(([uid, name]) => ({ value: uid, label: name }))]} />
        )}
        <button className="btn btn-ghost hub-refresh" onClick={load}>{t('Refresh')}</button>
      </FilterBar>
      <div className="mt-list hub-list">
        {list === null ? <p className="muted">{t('Loading…')}</p>
          : shown.length === 0 ? <Empty icon="send" text={t('Nothing here. Tasks you send show here with where they stand.')} />
            : shown.map((x) => <TaskCard key={x.id} x={x} today={today} mine={false} onChanged={load} />)}
      </div>
    </>
  )
}

/** Every conversation, newest first, unread ones marked. */
function ChatList({ talks, me, onPick }: { talks: Chat[]; me: string; onPick: (uid: string) => void }) {
  if (!talks.length) return <Empty icon="chat" text={t('No messages yet. Tap someone in Team to write to them.')} />
  return (
    <div className="mt-list hub-list">
      {talks.map((c) => {
        const other = otherOf(c, me)
        const name = nameOf(other) || t('Someone')
        const unread = isUnread(c, me)
        return (
          <button key={c.id} className={`mt-card hub-chat-row${unread ? ' hub-unread' : ''}`} onClick={() => onPick(other)}>
            <span className="mt-row">
              <span className="hub-who"><Avatar uid={other} name={name} size={36} /><span dir="auto">{name}</span></span>
              <small className="muted">{when(c.lastAt)}</small>
            </span>
            <span className="t2 hub-last" dir="auto">{c.lastFrom === me ? `${t('You')}: ` : ''}{c.lastText}</span>
          </button>
        )
      })}
    </div>
  )
}

/** One conversation: the messages, newest at the bottom, and a box to write. Opening it marks it seen. */
function ChatBox({ me, uid, name, talk }: { me: string; uid: string; name: string; talk?: Chat }) {
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)
  const end = useRef<HTMLDivElement>(null)
  const msgs = talk?.msgs ?? []
  useLayoutEffect(() => { end.current?.scrollIntoView({ block: 'end' }) }, [msgs.length])
  useEffect(() => { if (talk && isUnread(talk, me)) void chats.markSeen(talk, me).catch(() => {}) }, [talk, me])
  async function send() {
    if (!text.trim() || busy) return
    setBusy(true)
    try {
      await chats.send(me, uid, text)
      setText('')
    } catch (e) { refused(e) }
    setBusy(false)
  }
  let lastDay = ''
  return (
    <div className="hub-chat">
      <div className="hub-msgs" role="log" aria-label={tn('Messages with %name', { name })}>
        {msgs.length === 0 && <p className="muted hub-chat-empty">{mayStartChat() ? tn('Write the first message to %name.', { name }) : t('You can answer messages here, but you cannot start one.')}</p>}
        {msgs.map((m, i) => {
          const day = new Date(m.at).toLocaleDateString(locale(), { weekday: 'long', day: 'numeric', month: 'long' })
          const head = day !== lastDay
          lastDay = day
          return (
            <div key={`${m.at}-${i}`} className="hub-msg-wrap">
              {head && <p className="hub-day muted">{day}</p>}
              <div className={`hub-msg${m.f === me ? ' hub-msg-me' : ''}`}>
                <span dir="auto">{m.t}</span>
                <small>{new Date(m.at).toLocaleTimeString(locale(), { hour: '2-digit', minute: '2-digit' })}</small>
              </div>
            </div>
          )
        })}
        <div ref={end} />
      </div>
      {(msgs.length > 0 || mayStartChat()) && <div className="hub-write">
        <textarea dir="auto" rows={1} value={text} maxLength={MAX_TEXT} placeholder={t('Write a message')} aria-label={t('Write a message')}
          onChange={(e) => setText(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); void send() } }} />
        <button className="btn btn-primary" disabled={busy || !text.trim()} onClick={send} aria-label={t('Send')} title={t('Send')}><Icon name="send" size={18} /></button>
      </div>}
    </div>
  )
}

/** Tapping a member: write to them, or send them a task, and see what they sent this person that is still open. */
function SendSheet({ uid, me, open, talk, today, onClose, onOpenTask }: { uid: string; me: string; open: Task[]; talk?: Chat; today: string; onClose: () => void; onOpenTask: (x: Task) => void }) {
  const name = nameOf(uid) || t('Someone')
  const [title, setTitle] = useState('')
  const [note, setNote] = useState('')
  const [due, setDue] = useState('')
  const [busy, setBusy] = useState(false)
  const may = maySendTask()
  const chat = mayChat()
  const [mode, setMode] = useState<'chat' | 'task'>(chat ? 'chat' : 'task')
  const theirs = open.filter((x) => x.from === uid)
  async function send() {
    if (!title.trim()) return showToast(t('Write what they should do.'))
    setBusy(true)
    try {
      await tasks.send({ app: 'hub', ref: '', title, note, due, to: uid, toName: name })
      showToast(tn('Sent to %name', { name }))
      onClose()
    } catch (e) { refused(e) }
    setBusy(false)
  }
  const taskMode = mode === 'task' || !chat
  return (
    <Sheet title={name} onClose={onClose}
      footer={taskMode && may ? <div className="actions"><button className="btn btn-primary" disabled={busy || !title.trim()} onClick={send}><Icon name="send" size={18} />{t('Send task')}</button><button className="btn btn-ghost" onClick={onClose}>{t('Cancel')}</button></div> : undefined}>
      <div className="hub-person">
        <Avatar uid={uid} name={name} size={56} />
        <b dir="auto">{name}</b>
        {chat && may && (
          <div className="seg" role="group" aria-label={t('Send')}>
            <button className={mode === 'chat' ? 'on' : ''} onClick={() => setMode('chat')}>{t('Message')}</button>
            <button className={mode === 'task' ? 'on' : ''} onClick={() => setMode('task')}>{t('Task')}{theirs.length > 0 && <i className="hub-count">{theirs.length}</i>}</button>
          </div>
        )}
      </div>
      {!taskMode ? <ChatBox me={me} uid={uid} name={name} talk={talk} /> : (
        <>
          {may ? (
            <div className="form">
              <label><span>{t('What should they do?')}</span><input dir="auto" value={title} maxLength={300} autoFocus onChange={(e) => setTitle(e.target.value)} placeholder={t('For example: make a post for the new mouse')} /></label>
              <label><span>{t('Note (optional)')}</span><textarea dir="auto" rows={3} maxLength={1000} value={note} onChange={(e) => setNote(e.target.value)} /></label>
              <label><span>{t('Done by (optional)')}</span><input type="date" value={due} min={today} max={addDays(today, 365)} onChange={(e) => setDue(e.target.value)} /></label>
            </div>
          ) : <p className="muted">{t('You can only receive tasks in the Hub.')}</p>}
          {theirs.length > 0 && (
            <section className="hub-theirs">
              <h3>{tn('Open tasks from %name', { name })}</h3>
              <div className="mt-list">{theirs.map((x) => <TaskCard key={x.id} x={x} today={today} mine onOpenTask={onOpenTask} />)}</div>
            </section>
          )}
        </>
      )}
    </Sheet>
  )
}

type MemberShow = 'all' | HubLevel | 'role'
/**
 * Hub members, like a group's members list: everyone in the system now, and what each may do in the Hub. "As their
 * role allows" follows Settings > Roles, so a new employee shows up by themselves.
 */
function HubMembers({ me }: { me: string }) {
  useHubAccess()
  const all = useMembers()
  const people = useMemo(() => [{ uid: me, name: nameOf(me) || t('You') }, ...all], [all, me])
  const [show, setShow] = useKept<MemberShow>('hub.members.show', 'all')
  const [busy, setBusy] = useState('')
  const levelOf = (uid: string): HubLevel | 'role' => setLevelOf(uid) || 'role'
  const shown = people.filter((p) => show === 'all' || levelOf(p.uid) === show)
  const count = (v: MemberShow) => people.filter((p) => levelOf(p.uid) === v).length
  async function change(uid: string, v: string) {
    setBusy(uid)
    try {
      await setLevel(uid, v === 'role' ? '' : v as HubLevel)
      showToast(t('Saved'))
    } catch (e) { refused(e) }
    setBusy('')
  }
  return (
    <>
      <p className="muted hub-members-hint">{t('Choose what each person can do in the Hub. "As their role allows" follows Settings > Roles, so new people join by themselves.')}</p>
      <FilterBar>
        <FilterPick label={t('Show')} value={show} onChange={(v) => setShow(v as MemberShow)}
          options={[
            { value: 'all', label: t('Everyone'), count: people.length },
            ...HUB_LEVELS.map((l) => ({ value: l, label: t(HUB_LEVEL_LABEL[l]), count: count(l) })),
            { value: 'role', label: t('As their role allows'), count: count('role') },
          ]} />
      </FilterBar>
      <div className="mt-list hub-list">
        {shown.length === 0 ? <Empty icon="users" text={t('Nobody here.')} /> : shown.map((p) => {
          const lv = levelOf(p.uid)
          return (
            <div key={p.uid} className={`mt-card hub-member${lv === 'out' ? ' hub-member-out' : ''}`}>
              <span className="hub-who"><Avatar uid={p.uid} name={p.name} size={36} /><span dir="auto">{p.name}{p.uid === me ? ` (${t('you')})` : ''}</span></span>
              <label className="hub-level">
                <select aria-label={tn('What %name can do in the Hub', { name: p.name })} value={lv} disabled={busy === p.uid} onChange={(e) => void change(p.uid, e.target.value)}>
                  <option value="role">{t('As their role allows')}</option>
                  {HUB_LEVELS.map((l) => <option key={l} value={l}>{t(HUB_LEVEL_LABEL[l])}</option>)}
                </select>
                <small className="muted">{lv === 'role' ? t('Follows Settings > Roles.') : t(HUB_LEVEL_HINT[lv])}</small>
              </label>
            </div>
          )
        })}
      </div>
    </>
  )
}

type AllShow = 'open' | 'late' | 'all' | TaskStatus
/**
 * Every task members sent each other ('See everyone's tasks'), and where each one stands. Open ones are read when the
 * tab opens; done ones only when Done is picked (the latest few hundred).
 */
function AllTasks({ today }: { today: string }) {
  const [show, setShow] = useKept<AllShow>('hub.all.show', 'open')
  const [from, setFrom] = useKept('hub.all.from', '')
  const [to, setTo] = useKept('hub.all.to', '')
  const [open, setOpen] = useState<Task[] | null>(null)
  const [done, setDone] = useState<Task[] | null>(null)
  const wantsDone = show === 'done' || show === 'all'
  const load = () => {
    setOpen(null); setDone(null)
    tasks.loadAll(false).then(setOpen, (e) => { setOpen([]); refused(e) })
  }
  useEffect(load, [])
  useEffect(() => {
    if (wantsDone && !done) tasks.loadAll(true).then(setDone, (e) => { setDone([]); refused(e) })
  }, [wantsDone, done])
  const base = [...(open ?? []), ...(wantsDone ? done ?? [] : [])]
  const inShow = (x: Task) => show === 'all' ? true : show === 'open' ? !x.done : show === 'late' ? isLate(x, today) : statusOf(x) === show
  const names = (key: 'from' | 'to') => [...new Map(base.map((x) => [x[key], nameOf(x[key], key === 'from' ? x.fromName : x.toName)])).entries()].sort((a, b) => a[1].localeCompare(b[1]))
  const who = (x: Task) => picked(from, x.from) && picked(to, x.to)
  const list = base.filter((x) => inShow(x) && who(x))
    .sort((a, b) => Number(isLate(b, today)) - Number(isLate(a, today)) || Number(a.done) - Number(b.done) || b.at - a.at)
  const count = (f: (x: Task) => boolean) => (open ?? []).filter((x) => f(x) && who(x)).length
  const loading = open === null || (wantsDone && done === null)
  return (
    <>
      <FilterBar>
        <FilterPick label={t('Show')} value={show} onChange={(v) => setShow(v as AllShow)}
          options={[
            { value: 'open', label: t('Not done yet'), count: count(() => true) },
            { value: 'late', label: t('Late'), count: count((x) => isLate(x, today)) },
            ...TASK_STATUSES.filter((s) => s !== 'done').map((s) => ({ value: s, label: t(STATUS_LABEL[s]), count: count((x) => statusOf(x) === s) })),
            { value: 'done', label: t('Done') },
            { value: 'all', label: t('All') },
          ]} />
        <FilterPick multi label={t('From')} value={from} onChange={setFrom}
          options={[{ value: '', label: t('Everyone') }, ...names('from').map(([uid, name]) => ({ value: uid, label: name }))]} />
        <FilterPick multi label={t('Sent to')} value={to} onChange={setTo}
          options={[{ value: '', label: t('Everyone') }, ...names('to').map(([uid, name]) => ({ value: uid, label: name }))]} />
        <button className="btn btn-ghost hub-refresh" onClick={load}>{t('Refresh')}</button>
      </FilterBar>
      {wantsDone && done && done.length >= ALL_DONE_LIMIT && <p className="muted">{tn('Showing %n done tasks at most.', { n: ALL_DONE_LIMIT })}</p>}
      <div className="mt-list hub-list">
        {loading ? <p className="muted">{t('Loading…')}</p>
          : list.length === 0 ? <Empty icon="check" text={t('No tasks here.')} />
            : list.map((x) => <TaskCard key={x.id} x={x} today={today} mine={false} both onChanged={load} />)}
      </div>
    </>
  )
}
