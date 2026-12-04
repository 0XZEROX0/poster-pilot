import { useEffect, useRef, useState, type CSSProperties } from 'react'
import { createPortal } from 'react-dom'
import { allowed, myId } from '../data/store'
import { mayChat, seesHub } from '../data/hub'
import { tasks, unreadCount, useMyTasks, type Task, type TaskPen } from '../data/tasks'
import { isUnread, otherOf, useMyChats } from '../data/chats'
import { nameOf } from '../data/profiles'
import { fraction } from '../data/logic'
import { locale, t, tn } from '../i18n'
import { Avatar, Icon, agoLabel, showToast } from './ui'

/** Older than a day: the date instead of "x h ago". */
const when = (ms: number) => (Date.now() - ms < 86400_000 ? agoLabel(ms) : new Date(ms).toLocaleDateString(undefined, { day: 'numeric', month: 'short' }))

const APP_LABEL: Record<Task['app'], string> = { designs: 'Design', hub: 'Task', prices: 'Product', hr: 'Penalty' }

/** What a penalty takes off, in words: "1 day", "200 EGP", or that it is only a warning. */
export function penAmount(p: TaskPen): string {
  if (p.warn) return t('Warning only, nothing taken off')
  const many = p.amount > 1
  const a = p.unit === 'EGP' ? `${p.amount.toLocaleString(locale())} ${t('EGP')}` : `${fraction(p.amount)} ${t(p.unit === 'days' ? (many ? 'days' : 'day') : many ? 'hours' : 'hour')}`
  return tn('%a taken off', { a })
}
const dayText = (d: string) => (d ? new Date(`${d}T12:00:00`).toLocaleDateString(locale(), { weekday: 'short', day: 'numeric', month: 'short' }) : '')

/** Whether this person gets the bell. */
export const seesBell = () => allowed('notify') || seesHub() || mayChat() || allowed('hr.mypen')

/**
 * The bell next to Static OS: how many notifications are unread, and a drop-down list of what was sent to this
 * person, newest first. Opening one marks it read and opens it; Done takes it off the list.
 */
export function Bell({ onOpen, onAll, onChat }: { onOpen: (x: Task) => void; onAll?: () => void; onChat?: (uid: string) => void }) {
  // In the demo nobody is signed in: the samples are sent to 'demo-you'.
  const me = myId() || 'demo-you'
  const { list: all } = useMyTasks(seesBell() ? me : undefined)
  // Penalties and warnings show only with 'Penalty and warning notifications'.
  const list = allowed('hr.mypen') ? all : all.filter((x) => x.app !== 'hr')
  const [open, setOpen] = useState(false)
  const [done, setDone] = useState<Task[] | null>(null)
  const box = useRef<HTMLDivElement>(null)
  const pop = useRef<HTMLDivElement>(null)
  const [place, setPlace] = useState<CSSProperties>({})
  const { list: talks } = useMyChats(onChat && mayChat() ? me : undefined)
  const newChats = talks.filter((c) => isUnread(c, me))
  const unread = unreadCount(list) + newChats.length

  useEffect(() => {
    if (!open) return
    // The list hangs under the bell, kept inside the window. It sits on the page itself (not in the top bar,
    // whose blur would trap it), so it is placed from where the bell is.
    const fit = () => {
      const r = box.current?.getBoundingClientRect()
      if (!r) return
      const width = Math.min(380, innerWidth - 16)
      const left = Math.max(8, Math.min(r.left + r.width / 2 - width / 2, innerWidth - width - 8))
      setPlace({ top: r.bottom + 8, left, width, maxHeight: innerHeight - r.bottom - 24 })
    }
    fit()
    const away = (e: PointerEvent) => { const n = e.target as Node; if (!box.current?.contains(n) && !pop.current?.contains(n)) setOpen(false) }
    addEventListener('resize', fit)
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false) }
    document.addEventListener('pointerdown', away)
    document.addEventListener('keydown', esc)
    return () => { document.removeEventListener('pointerdown', away); document.removeEventListener('keydown', esc); removeEventListener('resize', fit) }
  }, [open])

  if (!seesBell()) return null
  const showDone = () => tasks.loadDone(me).then((l) => setDone(allowed('hr.mypen') ? l : l.filter((x) => x.app !== 'hr'))).catch(() => showToast(t('Could not load. Try again.')))
  const go = (x: Task) => { void tasks.markRead(x).catch(() => {}); setOpen(false); onOpen(x) }
  const finish = (x: Task, d: boolean) => tasks.setDone(x, d).then(() => { if (done) void showDone() }).catch(() => showToast(t('Could not save. Try again.')))
  const allRead = () => Promise.all(list.filter((x) => !x.read).map((x) => tasks.markRead(x))).catch(() => {})

  const row = (x: Task) => x.app === 'hr' && x.pen ? penRow(x, x.pen) : (
    <li key={x.id} className={`bell-item${x.read || x.done ? '' : ' bell-unread'}`}>
      <button className="bell-open" onClick={() => go(x)}>
        <Avatar uid={x.from} name={x.fromName} size={32} />
        <span className="bell-text">
          <span className="bell-line"><b dir="auto">{x.fromName || t('Someone')}</b> <span className="muted">{t('sent you a')} {t(APP_LABEL[x.app]).toLowerCase()}</span></span>
          <span className="bell-title" dir="auto">{x.title}</span>
          {x.note && <span className="bell-note" dir="auto">{x.note}</span>}
          <small className="muted">{when(x.at)}{x.done && x.doneAt ? ` · ${t('Done')} ${when(x.doneAt)}` : ''}</small>
        </span>
      </button>
      <button className={`btn bell-done${x.done ? ' btn-ghost' : ''}`} onClick={() => finish(x, !x.done)} title={t(x.done ? 'Put it back on the list' : 'Mark as done')}>
        {x.done ? t('Not done') : <><Icon name="check" size={16} />{t('Done')}</>}
      </button>
    </li>
  )

  // A penalty or warning: what was given, the reason, the day, and who gave it (or that it was automatic).
  const penRow = (x: Task, p: TaskPen) => (
    <li key={x.id} className={`bell-item bell-pen${p.warn ? ' warn' : ''}${x.read || x.done ? '' : ' bell-unread'}`}>
      <button className="bell-open" onClick={() => go(x)}>
        {p.auto ? <span className="bell-sys" aria-hidden="true"><Icon name="clock" size={17} /></span> : <Avatar uid={x.from} name={x.fromName} size={32} />}
        <span className="bell-text">
          <span className="bell-line"><b>{t(p.warn ? 'Warning' : 'Penalty')}</b> <span className="muted">{p.auto ? t('given automatically') : `${t('from')} ${x.fromName || t('Someone')}`}</span></span>
          <span className="bell-title">{penAmount(p)}</span>
          {x.note && <span className="bell-note" dir="auto">{x.note}</span>}
          <small className="muted">{[p.date ? `${t('For')} ${dayText(p.date)}` : '', when(x.at), x.done && x.doneAt ? `${t('Done')} ${when(x.doneAt)}` : ''].filter(Boolean).join(' · ')}</small>
        </span>
      </button>
      <button className={`btn bell-done${x.done ? ' btn-ghost' : ''}`} onClick={() => finish(x, !x.done)} title={t(x.done ? 'Put it back on the list' : 'Mark as done')}>
        {x.done ? t('Not done') : <><Icon name="check" size={16} />{t('Done')}</>}
      </button>
    </li>
  )

  return (
    <div className="bell" ref={box}>
      <button className="icon-btn bell-btn" onClick={() => { setOpen(!open); setDone(null) }} aria-label={t('Notifications')} title={t('Notifications')} aria-expanded={open} aria-haspopup="true">
        <Icon name="bell" size={21} />
        {unread > 0 && <i className="bell-count">{unread > 9 ? '9+' : unread}</i>}
      </button>
      {open && createPortal(
        <div className="bell-pop" ref={pop} style={place} role="dialog" aria-label={t('Notifications')}>
          <div className="bell-head">
            <strong>{t('Notifications')}</strong>
            {unreadCount(list) > 0 && <button className="link" onClick={allRead}>{t('Mark all as read')}</button>}
          </div>
          {newChats.length > 0 && (
            <ul className="bell-list">
              {newChats.map((c) => {
                const other = otherOf(c, me)
                const name = nameOf(other) || t('Someone')
                return (
                  <li key={c.id} className="bell-item bell-unread">
                    <button className="bell-open" onClick={() => { setOpen(false); onChat?.(other) }}>
                      <Avatar uid={other} name={name} size={32} />
                      <span className="bell-text">
                        <span className="bell-line"><b dir="auto">{name}</b> <span className="muted">{t('sent you a message')}</span></span>
                        <span className="bell-note" dir="auto">{c.lastText}</span>
                        <small className="muted">{when(c.lastAt)}</small>
                      </span>
                    </button>
                  </li>
                )
              })}
            </ul>
          )}
          {list.length ? <ul className="bell-list">{list.map(row)}</ul> : !newChats.length && <p className="bell-empty muted">{t('Nothing sent to you right now.')}</p>}
          {onAll && <button className="link bell-more" onClick={() => { setOpen(false); onAll() }}>{t('See all my tasks in the Hub')}</button>}
          {done === null
            ? <button className="link bell-more" onClick={showDone}>{t('Show done')}</button>
            : (
              <>
                <p className="bell-sub muted">{t('Done')}</p>
                {done.length ? <ul className="bell-list">{done.map(row)}</ul> : <p className="bell-empty muted">{t('Nothing done yet.')}</p>}
              </>
            )}
        </div>,
        document.body,
      )}
    </div>
  )
}
