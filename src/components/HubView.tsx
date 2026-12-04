import { useEffect, useMemo, useState, type CSSProperties } from 'react'
import { addDays, cairoNow } from '../data/logic'
import { nameOf } from '../data/profiles'
import { allowed, myId } from '../data/store'
import { isLate, STATUS_LABEL, statusOf, tasks, TASK_STATUSES, useMyTasks, type Task, type TaskStatus } from '../data/tasks'
import { useKept } from '../data/kept'
import { locale, t, tn } from '../i18n'
import { Sheet } from './Sheet'
import { useMembers } from './SendTo'
import { useDesktop } from './useDesktop'
import { Avatar, Empty, FilterBar, FilterPick, Icon, agoLabel, showToast } from './ui'

// The Hub: the team around the Static logo. Tap a member to send them a task. My tasks is everything sent to this
// person (designs sent back to them too), Sent tasks is what they sent and where each one stands.
//
// Reads: My tasks uses the bell's own listener (open tasks only); done and sent tasks are read once, when asked.

type View = 'team' | 'mine' | 'sent'
const VIEWS: View[] = ['team', 'mine', 'sent']
const VIEW_LABEL: Record<View, string> = { team: 'Team', mine: 'My tasks', sent: 'Sent tasks' }

/** The view in the address: #/hub, #/hub/mine, #/hub/sent. */
const viewFromHash = (): View => {
  const v = location.hash.replace(/^#\/hub\/?/, '').split('/')[0] as View
  return VIEWS.includes(v) ? v : 'team'
}

export const seesHub = () => allowed('hub')
export const maySendTask = () => allowed('hub.task')

const STATUS_TONE: Record<TaskStatus, string> = { new: 'chip-info', seen: '', doing: 'chip-warn', done: 'chip-good' }
const APP_LABEL: Record<Task['app'], string> = { designs: 'Design', hub: 'Task' }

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
  useEffect(() => {
    const onHash = () => setView(viewFromHash())
    addEventListener('hashchange', onHash)
    return () => removeEventListener('hashchange', onHash)
  }, [])
  const pick = (v: View) => { location.hash = v === 'team' ? '#/hub' : `#/hub/${v}` }
  const me = myId() || 'demo-you'
  const { list: open } = useMyTasks(me)
  const [to, setTo] = useState<string | null>(null)
  const today = cairoNow().date
  const waiting = open.filter((x) => !x.read).length

  return (
    <div className="mt hub">
      <div className="sections hub-tabs" role="tablist" aria-label={t('Hub')}>
        {VIEWS.map((v) => (
          <button key={v} role="tab" aria-selected={view === v} className={view === v ? 'on' : ''} onClick={() => pick(v)}>
            {t(VIEW_LABEL[v])}
            {v === 'mine' && open.length > 0 && <i className={`hub-count${waiting ? ' hub-count-new' : ''}`}>{open.length}</i>}
          </button>
        ))}
      </div>
      {view === 'team' && (
        <div className={desktop ? 'hub-split' : ''}>
          <Orbit open={open} onPick={setTo} />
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
      {view === 'mine' && <MyTasks me={me} open={open} today={today} onOpenTask={onOpenTask} />}
      {view === 'sent' && <SentTasks me={me} today={today} />}
      {to && <SendSheet uid={to} open={open} today={today} onClose={() => setTo(null)} onOpenTask={onOpenTask} />}
    </div>
  )
}

/**
 * The team as bubbles on rings around the Static logo. Up to 8 on the inner ring, the rest on the outer ones.
 * Each bubble shows how many open tasks that person sent this one.
 */
function Orbit({ open, onPick }: { open: Task[]; onPick: (uid: string) => void }) {
  const members = useMembers()
  const rings = useMemo(() => {
    const out: { uid: string; name: string }[][] = []
    let rest = members
    let size = 8
    while (rest.length) { out.push(rest.slice(0, size)); rest = rest.slice(size); size += 6 }
    return out
  }, [members])
  const fromCount = (uid: string) => open.filter((x) => x.from === uid).length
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
            <span className="hub-face"><Avatar uid={m.uid} name={m.name} size={56} />{n > 0 && <i className="badge">{n}</i>}</span>
            <span className="hub-name" dir="auto">{m.name.split(/\s+/)[0]}</span>
          </button>
        )
      }))}
      {members.length === 0 && <p className="hub-alone muted">{t('Nobody else is in the system yet.')}</p>}
      <p className="hub-hint muted">{t(maySendTask() ? 'Tap someone to send them a task.' : 'Tap someone to see what they sent you.')}</p>
    </section>
  )
}

/** One task. `mine`: sent to this person (they can mark it); otherwise one they sent (they follow it). */
function TaskCard({ x, today, mine, onOpenTask }: { x: Task; today: string; mine: boolean; onOpenTask?: (x: Task) => void }) {
  const [busy, setBusy] = useState(false)
  const run = (p: Promise<void>) => { setBusy(true); p.catch(refused).finally(() => setBusy(false)) }
  const who = mine ? { uid: x.from, name: nameOf(x.from, x.fromName) } : { uid: x.to, name: nameOf(x.to, x.toName) }
  const s = statusOf(x)
  const stamp = s === 'done' ? x.doneAt : s === 'doing' ? x.doingAt : s === 'seen' ? x.readAt : 0
  return (
    <article className={`mt-card hub-task${isLate(x, today) ? ' late' : ''}${mine && !x.read ? ' hub-unread' : ''}`}>
      <span className="mt-row">
        <span className="hub-who"><Avatar uid={who.uid} name={who.name} size={28} /><span dir="auto">{mine ? who.name : tn('To %name', { name: who.name })}</span></span>
        <StatusChip x={x} />
      </span>
      <b dir="auto">{x.title || t(APP_LABEL[x.app])}</b>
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
    </article>
  )
}

type MineShow = 'open' | 'late' | TaskStatus
function MyTasks({ me, open, today, onOpenTask }: { me: string; open: Task[]; today: string; onOpenTask: (x: Task) => void }) {
  const [show, setShow] = useKept<MineShow>('hub.mine.show', 'open')
  const [from, setFrom] = useKept('hub.mine.from', '')
  const [done, setDone] = useState<Task[] | null>(null)
  useEffect(() => {
    if (show === 'done' && !done) tasks.loadDone(me).then(setDone, refused)
  }, [show, done, me])
  // A task marked done or put back moves between the two lists: read the done ones again next time.
  useEffect(() => { setDone(null) }, [open.length])
  const base = show === 'done' ? done ?? [] : open
  const inShow = (x: Task) => show === 'open' || show === 'done' ? true : show === 'late' ? isLate(x, today) : statusOf(x) === show
  const senders = [...new Map(base.map((x) => [x.from, nameOf(x.from, x.fromName)])).entries()].sort((a, b) => a[1].localeCompare(b[1]))
  const list = base.filter((x) => inShow(x) && (!from || x.from === from))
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
          <FilterPick label={t('From')} value={from} onChange={setFrom}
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
  const shown = all.filter((x) => inShow(x) && (!to || x.to === to))
  const count = (f: (x: Task) => boolean) => all.filter((x) => f(x) && (!to || x.to === to)).length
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
          <FilterPick label={t('Sent to')} value={to} onChange={setTo}
            options={[{ value: '', label: t('Everyone') }, ...people.map(([uid, name]) => ({ value: uid, label: name }))]} />
        )}
        <button className="btn btn-ghost hub-refresh" onClick={load}>{t('Refresh')}</button>
      </FilterBar>
      <div className="mt-list hub-list">
        {list === null ? <p className="muted">{t('Loading…')}</p>
          : shown.length === 0 ? <Empty icon="send" text={t('Nothing here. Tasks you send show here with where they stand.')} />
            : shown.map((x) => <TaskCard key={x.id} x={x} today={today} mine={false} />)}
      </div>
    </>
  )
}

/** Tapping a member: send them a task, and see what they sent this person that is still open. */
function SendSheet({ uid, open, today, onClose, onOpenTask }: { uid: string; open: Task[]; today: string; onClose: () => void; onOpenTask: (x: Task) => void }) {
  const name = nameOf(uid) || t('Someone')
  const [title, setTitle] = useState('')
  const [note, setNote] = useState('')
  const [due, setDue] = useState('')
  const [busy, setBusy] = useState(false)
  const may = maySendTask()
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
  return (
    <Sheet title={name} onClose={onClose}
      footer={may ? <div className="actions"><button className="btn btn-primary" disabled={busy || !title.trim()} onClick={send}><Icon name="send" size={18} />{t('Send task')}</button><button className="btn btn-ghost" onClick={onClose}>{t('Cancel')}</button></div> : undefined}>
      <div className="hub-person"><Avatar uid={uid} name={name} size={64} /><b dir="auto">{name}</b></div>
      {may ? (
        <div className="form">
          <label><span>{t('What should they do?')}</span><input dir="auto" value={title} maxLength={300} autoFocus onChange={(e) => setTitle(e.target.value)} placeholder={t('For example: make a post for the new mouse')} /></label>
          <label><span>{t('Note (optional)')}</span><textarea dir="auto" rows={3} maxLength={1000} value={note} onChange={(e) => setNote(e.target.value)} /></label>
          <label><span>{t('Done by (optional)')}</span><input type="date" value={due} min={today} max={addDays(today, 365)} onChange={(e) => setDue(e.target.value)} /></label>
        </div>
      ) : <p className="muted">{t('Your role cannot send tasks.')}</p>}
      {theirs.length > 0 && (
        <section className="hub-theirs">
          <h3>{tn('Open tasks from %name', { name })}</h3>
          <div className="mt-list">{theirs.map((x) => <TaskCard key={x.id} x={x} today={today} mine onOpenTask={onOpenTask} />)}</div>
        </section>
      )}
    </Sheet>
  )
}
