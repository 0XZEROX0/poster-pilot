import { useEffect, useRef, useState, useSyncExternalStore, type KeyboardEvent as KeyEvent, type MouseEvent, type ReactNode } from 'react'
import { useProfiles } from '../data/profiles'
import { addDays, cairoNow, categoryOf } from '../data/logic'
import { keepPicks, picked, picksOf, togglePick } from '../data/picks'
import { allowed } from '../data/store'
import type { Post } from '../data/types'
import { locale, t } from '../i18n'

const paths: Record<string, string> = {
  home: 'M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6h-6v6H4a1 1 0 0 1-1-1z',
  offer: 'M4 12.5V5h7.5l8.5 8.5-7 7zM8.5 9.5h.01',
  // The Designer app: a pen nib, as in design tools.
  designer: 'M14 19.5l5.5-5.5 2 2-5.5 5.5zM18.5 13l-1.6-7.1L3.5 3l2.9 13.4 7.1 1.6M3.5 3l6.3 6.3M13 11a2 2 0 1 1-4 0 2 2 0 0 1 4 0',
  review: 'M4 5h16v11H4zM8 20h8M12 16v4M9 10.5l2 2 4-4',
  fix: 'M12 3 2.5 20h19zM12 10v4.5M12 17.2v.3',
  calendar: 'M4 6h16v14H4zM4 10h16M8 3v4M16 3v4',
  posted: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM8 12.5l2.8 2.8L16 9.8',
  settings: 'M12 15.2a3.2 3.2 0 1 0 0-6.4 3.2 3.2 0 0 0 0 6.4zM19.4 13.5a7.6 7.6 0 0 0 0-3l2-1.5-2-3.4-2.3.9a7.6 7.6 0 0 0-2.6-1.5L14 2.5h-4l-.5 2.5a7.6 7.6 0 0 0-2.6 1.5l-2.3-.9-2 3.4 2 1.5a7.6 7.6 0 0 0 0 3l-2 1.5 2 3.4 2.3-.9a7.6 7.6 0 0 0 2.6 1.5l.5 2.5h4l.5-2.5a7.6 7.6 0 0 0 2.6-1.5l2.3.9 2-3.4z',
  plus: 'M12 5v14M5 12h14',
  lock: 'M6 11h12v10H6zM8.5 11V7.5a3.5 3.5 0 0 1 7 0V11',
  close: 'M6 6l12 12M18 6 6 18',
  check: 'M5 12.5l4.5 4.5L19 7.5',
  redo: 'M20 11a8 8 0 1 0-2.3 5.7M20 4v7h-7',
  turnl: 'M4 11a8 8 0 1 1 2.3 5.7M4 4v7h7',
  move: 'M12 3v18M3 12h18M9 6l3-3 3 3M9 18l3 3 3-3M6 9l-3 3 3 3M18 9l3 3-3 3',
  up: 'M6 15l6-6 6 6',
  skip: 'M5 5l8 7-8 7zM18 5v14',
  trash: 'M5 7h14M10 7V4h4v3M7 7l1 13h8l1-13',
  clock: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 7v5l3.5 2',
  left: 'M15 5l-7 7 7 7',
  right: 'M9 5l7 7-7 7',
  handle: 'M5 8h14M5 12h14M5 16h14',
  link: 'M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1',
  image: 'M4 5h16v14H4zM4 16l4.5-4.5 4 4 2.5-2.5L20 18M15.5 9.5v.01',
  edit: 'M4 20h4L19 9l-4-4L4 16zM13.5 6.5l4 4',
  minus: 'M5 12h14',
  database: 'M4 6c0-1.7 3.6-3 8-3s8 1.3 8 3-3.6 3-8 3-8-1.3-8-3zM4 6v6c0 1.7 3.6 3 8 3s8-1.3 8-3V6M4 12v6c0 1.7 3.6 3 8 3s8-1.3 8-3v-6',
  down: 'M6 9l6 6 6-6',
  expand: 'M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5',
  builder: 'M7 7h10v10H7zM10 10h4v4h-4zM9 3v4M15 3v4M9 17v4M15 17v4M3 9h4M3 15h4M17 9h4M17 15h4',
  print: 'M7 9V3h10v6M7 17H4v-7h16v7h-3M7 14h10v7H7z',
  rows: 'M4 6h16M4 12h16M4 18h16',
  cards: 'M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z',
  search: 'M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14zM20 20l-4-4',
  prices: 'M9 6h11M9 12h11M9 18h11M4.5 6h.01M4.5 12h.01M4.5 18h.01',
  user: 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4 21a8 8 0 0 1 16 0',
  users: 'M9 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7zM2.5 20a6.5 6.5 0 0 1 13 0M16 4.2a3.5 3.5 0 0 1 0 6.6M18 14.5a6.5 6.5 0 0 1 3.5 5.5',
  shield: 'M12 3 4.5 6v5.5c0 4.6 3.2 8.2 7.5 9.5 4.3-1.3 7.5-4.9 7.5-9.5V6zM8.5 12l2.5 2.5 4.5-5',
  idea: 'M9 18h6M10 21h4M12 3a6 6 0 0 0-3.6 10.8c.7.6 1.1 1.3 1.1 2.2h5c0-.9.4-1.6 1.1-2.2A6 6 0 0 0 12 3z',
  send: 'M21 3 10 14M21 3l-7 18-4-7-7-4z',
  // The Hub: the team around one centre.
  hub: 'M12 14.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5zM12 6a2 2 0 1 0 0-4 2 2 0 0 0 0 4zM19 19a2 2 0 1 0 0-4 2 2 0 0 0 0 4zM5 19a2 2 0 1 0 0-4 2 2 0 0 0 0 4zM12 6v3.5M17.3 16l-3.2-2.3M6.7 16l3.2-2.3',
  chat: 'M4 5h16v11H9l-5 4z',
  bell: 'M6 16V11a6 6 0 0 1 12 0v5l1.5 2h-15zM10 20.5a2.2 2.2 0 0 0 4 0',
  globe: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM3 12h18M12 3c2.5 2.5 3.8 5.5 3.8 9s-1.3 6.5-3.8 9c-2.5-2.5-3.8-5.5-3.8-9S9.5 5.5 12 3z',
  eye: 'M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12zM12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z',
  eyeOff: 'M4 4l16 16M9.9 5.8A9.6 9.6 0 0 1 12 5.5c6 0 9.5 6.5 9.5 6.5a17 17 0 0 1-3 3.7M6.6 7.3A16.5 16.5 0 0 0 2.5 12S6 18.5 12 18.5c1.6 0 3-.4 4.2-1M9.9 9.9a3 3 0 0 0 4.2 4.2',
  cart: 'M3 4h2.2l2.1 10.2a1.5 1.5 0 0 0 1.5 1.2h8.4a1.5 1.5 0 0 0 1.4-1.1L20.5 8H6.2M9.5 20h.01M17 20h.01',
  wrench: 'M14.7 6.3a4 4 0 0 0-5.4 5.4L3.5 17.5a1.8 1.8 0 0 0 2.5 2.5l5.8-5.8a4 4 0 0 0 5.4-5.4l-2.6 2.6-2.4-.5-.5-2.4z',
  // A phone handset, for calling a customer.
  phone: 'M5 4h3.5l1.5 4-2 1.5a11 11 0 0 0 6.5 6.5l1.5-2 4 1.5V19a1.5 1.5 0 0 1-1.5 1.5A15.5 15.5 0 0 1 3.5 5.5 1.5 1.5 0 0 1 5 4z',
  whatsapp: 'M4 20l1.3-4A8 8 0 1 1 8.2 19zM9 8.5c0 3.5 3 6.5 6.5 6.5l1-1.6-2-1-1 .9a5 5 0 0 1-2.8-2.8l.9-1-1-2z',
  server: 'M4 4h16v6H4zM4 14h16v6H4zM8 7h.01M8 17h.01M12 7h4M12 17h4',
  engine: 'M12 8a4 4 0 100 8 4 4 0 000-8zM12 2v3M12 19v3M2 12h3M19 12h3M4.9 4.9l2.1 2.1M17 17l2.1 2.1M4.9 19.1L7 17M17 7l2.1-2.1',
  pulse: 'M3 12h4l3-7 4 14 3-7h4',
  apps: 'M4 4h4v4H4zM10 4h4v4h-4zM16 4h4v4h-4zM4 10h4v4H4zM10 10h4v4h-4zM16 10h4v4h-4zM4 16h4v4H4zM10 16h4v4h-4zM16 16h4v4h-4z',
  heart: 'M12 20s-7.5-4.6-7.5-10A4.3 4.3 0 0 1 12 7.3 4.3 4.3 0 0 1 19.5 10c0 5.4-7.5 10-7.5 10z',
  grip: 'M9 6v.01M15 6v.01M9 12v.01M15 12v.01M9 18v.01M15 18v.01',
  text: 'M5 6h14M5 11h14M5 16h9',
  video: 'M3 6h12v12H3zM15 10.5l6-3.5v10l-6-3.5',
  play: 'M8 5.5v13l10.5-6.5z',
  badge: 'M4 6h16v14H4zM9 6V3.5h6V6M9.5 13.5a2 2 0 1 0 0-4 2 2 0 0 0 0 4zM6.5 17.5a3 3 0 0 1 6 0M14.5 11h3.5M14.5 14.5h2.5',
}

export function Icon({ name, size = 22 }: { name: keyof typeof paths | string; size?: number }) {
  return (
    <svg className="icon" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={paths[name]} />
    </svg>
  )
}

export function Chip({ tone = 'neutral', children }: { tone?: 'neutral' | 'good' | 'warn' | 'bad' | 'info'; children: ReactNode }) {
  return <span className={`chip chip-${tone}`}>{children}</span>
}

/** "Today", "Tomorrow", or a short date such as "Sat 14 Nov". */
export function dayLabel(date: string): string {
  const today = cairoNow().date
  if (date === today) return t('Today')
  if (date === addDays(today, 1)) return t('Tomorrow')
  if (date === addDays(today, -1)) return t('Yesterday')
  return new Date(`${date}T12:00:00Z`).toLocaleDateString(locale(), { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' })
}

/** "17:15" as "5:15 PM". */
export function timeLabel(time: string): string {
  const [h, m] = time.split(':').map(Number)
  return new Date(Date.UTC(2000, 0, 1, h, m)).toLocaleTimeString(locale(), { hour: 'numeric', minute: '2-digit', timeZone: 'UTC' })
}

// One short message at the bottom of the screen after an action.
let toast = ''
let toastTimer: ReturnType<typeof setTimeout> | undefined
const toastListeners = new Set<() => void>()
export function showToast(message: string) {
  toast = message
  toastListeners.forEach((l) => l())
  clearTimeout(toastTimer)
  toastTimer = setTimeout(() => {
    toast = ''
    toastListeners.forEach((l) => l())
  }, 2200)
}
export function Toast() {
  const message = useSyncExternalStore((l) => (toastListeners.add(l), () => toastListeners.delete(l)), () => toast)
  return message ? <div className="toast" role="status">{message}</div> : null
}

export function Empty({ icon, text }: { icon: string; text: string }) {
  return (
    <div className="empty">
      <Icon name={icon} size={36} />
      <p>{text}</p>
    </div>
  )
}

/** A search field with a clear button. */
/** `autoFocus` puts the cursor in the box when it appears, so the person can type at once. */
export function SearchBox({ value, onChange, placeholder, autoFocus }: { value: string; onChange: (v: string) => void; placeholder?: string; autoFocus?: boolean }) {
  return (
    <span className="search">
      <Icon name="search" size={18} />
      <input type="search" autoFocus={autoFocus} enterKeyHint="search" value={value} placeholder={placeholder ?? t('Search by item name…')} onChange={(e) => onChange(e.target.value)} aria-label={t('Search')} />
      {value && <button onClick={() => onChange('')} aria-label={t('Clear')}><Icon name="close" size={16} /></button>}
    </span>
  )
}

/**
 * The chosen styles (one or several, see data/picks.ts) that these posts still use. A style whose last post
 * left drops out; with none left the filter shows everything.
 */
const liveStyles = (posts: { style: string }[], style: string): Set<string> => {
  const want = picksOf(style)
  return new Set(want.length ? want.filter((x) => posts.some((p) => p.style === x)) : [])
}
/** Whether any chosen style is one these posts use. */
export const styleOn = (posts: { style: string }[], style: string) => liveStyles(posts, style).size > 0
/** A test for the Style filter over these posts: a post passes when its style is one of the chosen ones (or none apply). */
export const styleTest = (posts: { style: string }[], style: string) => {
  const live = liveStyles(posts, style)
  return (p: { style: string }) => live.size === 0 || live.has(p.style)
}

/** One choice in a filter drop-down. `count` shows after the name, as "Name (3)". */
export type FilterOption = { value: string; label: string; count?: number }

/**
 * The row every page uses for its filters: labelled drop-downs side by side (two to a row on the phone),
 * so every option is in reach and nothing hides off screen.
 */
export function FilterBar({ children, className = '' }: { children: ReactNode; className?: string }) {
  return <div className={`fbar ${className}`}>{children}</div>
}

/**
 * A labelled filter drop-down, the one look used on every page. You can type into it to find an option (see FindPick).
 * `multi`: with 'Choose several options in filters', tapping an option ticks it and leaves the list open, so several
 * can be chosen at once (the value holds them all, see data/picks.ts); the first option ("All …") clears them.
 */
export function FilterPick(props: { label: string; value: string; onChange: (v: string) => void; options: FilterOption[]; disabled?: boolean; multi?: boolean }) {
  return <FindPick {...props} />
}

/** Whether filters marked `multi` take several choices for the signed-in person. */
export const multiPicks = () => allowed('filters.multi')

/**
 * A drop-down you can type into: tap it, type a few letters, and the list shrinks to what matches.
 * Enter picks the highlighted one (the first match), arrows move, Escape closes. Same look as FilterPick;
 * `form` gives it the look of a field in a form instead. `several`: a field that always takes several choices, not a filter.
 */
export function FindPick({ label, value, onChange, options, disabled, form, placeholder, several, multi: filterMulti }: { label: string; value: string; onChange: (v: string) => void; options: FilterOption[]; disabled?: boolean; form?: boolean; placeholder?: string; several?: boolean; multi?: boolean }) {
  const multiAsked = several || filterMulti
  const multi = several || (Boolean(filterMulti) && multiPicks())
  const [open, setOpen] = useState(false)
  const [q, setQ] = useState('')
  const [at, setAt] = useState(0)
  const box = useRef<HTMLDivElement>(null)
  const [toEnd, setToEnd] = useState(false)
  const list = useRef<HTMLUListElement>(null)
  const text = (o: FilterOption) => (o.count !== undefined ? `${o.label} (${o.count.toLocaleString(locale())})` : o.label)
  // With several chosen, the box names them all (it cuts off with … when they do not fit).
  // The first option is "All …" (whatever its value, '' or 'all'): it clears the choices.
  const none = options[0]?.value ?? ''
  const ticked = multiAsked && value !== none ? picksOf(value).map((v) => options.find((o) => o.value === v)).filter((o): o is FilterOption => Boolean(o)) : []
  const chosen: FilterOption | undefined = ticked.length > 1
    ? { value, label: ticked.map((o) => o.label).join(', ') }
    : ticked[0] ?? options.find((o) => o.value === value) ?? options[0]
  const isOn = (o: FilterOption) => (multiAsked && value !== none && o.value !== none ? picked(value, o.value) : o.value === value)
  const needle = q.trim().toLowerCase()
  // Names that start with what was typed come first, then names that have it anywhere (any word).
  const shown = !needle ? options : [
    ...options.filter((o) => o.label.toLowerCase().startsWith(needle)),
    ...options.filter((o) => !o.label.toLowerCase().startsWith(needle) && o.label.toLowerCase().includes(needle)),
  ]
  useEffect(() => {
    if (!open) return
    const away = (e: PointerEvent) => { if (box.current && !box.current.contains(e.target as Node)) setOpen(false) }
    document.addEventListener('pointerdown', away)
    return () => document.removeEventListener('pointerdown', away)
  }, [open])
  useEffect(() => { list.current?.querySelector<HTMLElement>('[aria-selected="true"]')?.scrollIntoView({ block: 'nearest' }) }, [at, open])
  const start = () => { if (disabled) return; setQ(''); setAt(Math.max(0, options.findIndex(isOn)))
    // Near the far edge of the screen the list opens toward the other side, so it never runs off screen.
    const r = box.current?.getBoundingClientRect()
    const rtl = document.documentElement.dir === 'rtl'
    setToEnd(r ? (rtl ? r.right - 260 < 0 : r.left + 260 > window.innerWidth) : false)
    setOpen(true) }
  const pick = (o: FilterOption | undefined) => {
    if (!o) return
    // Several at once: tick or untick and keep the list open. The first option ("All …") clears and closes.
    if (multi && o.value !== none) {
      const next = keepPicks(togglePick(value === none ? '' : value, o.value), (v) => v !== none && options.some((x) => x.value === v))
      onChange(next || none); return
    }
    setOpen(false); if (o.value !== value) onChange(o.value)
  }
  const onKey = (e: KeyEvent<HTMLInputElement>) => {
    if (e.key === 'ArrowDown') { e.preventDefault(); setAt((i) => Math.min(shown.length - 1, i + 1)) }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setAt((i) => Math.max(0, i - 1)) }
    else if (e.key === 'Enter') { e.preventDefault(); pick(shown[at]) }
    else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); setOpen(false) }
    else if (e.key === 'Tab') setOpen(false)
  }
  return (
    <div className={`findpick ${form ? 'findpick-form' : 'ff'}${open ? ' open' : ''}`} ref={box}>
      <span>{label}</span>
      <button type="button" className="findpick-btn" disabled={disabled} aria-haspopup="listbox" aria-expanded={open} aria-label={`${label}: ${chosen ? chosen.label : ''}`} onClick={() => (open ? setOpen(false) : start())}>
        <b dir="auto">{chosen ? text(chosen) : ''}</b>
      </button>
      {open && (
        <div className={`findpick-pop${toEnd ? ' to-end' : ''}`}>
          <span className="search">
            <Icon name="search" size={16} />
            <input autoFocus value={q} placeholder={placeholder ?? t('Type to find…')} aria-label={t('Search')} onChange={(e) => { setQ(e.target.value); setAt(0) }} onKeyDown={onKey} />
          </span>
          <ul role="listbox" ref={list} aria-label={label}>
            {shown.map((o, i) => (
              <li key={o.value} role="option" aria-selected={i === at} aria-checked={multi && o.value !== none ? isOn(o) : undefined} className={`${isOn(o) ? 'on' : ''}${multi && o.value !== none ? ' multi' : ''}`} onPointerEnter={() => setAt(i)} onPointerDown={(e) => { if (multi) e.preventDefault() }} onClick={() => pick(o)} dir="auto">
                {multi && o.value !== none && <b className="tick-box" aria-hidden="true">{isOn(o) && <Icon name="check" size={14} />}</b>}<span>{o.label}</span>
                {o.count !== undefined && <i>{o.count.toLocaleString(locale())}</i>}
              </li>
            ))}
            {shown.length === 0 && <li className="none">{t('Nothing matches')}</li>}
          </ul>
        </div>
      )}
    </div>
  )
}

/** A labelled date box that sits in a FilterBar beside the drop-downs (From and To). */
export function FilterDate({ label, value, max, onChange }: { label: string; value: string; max?: string; onChange: (v: string) => void }) {
  return <label className="ff"><span>{label}</span><input type="date" value={value} max={max} onChange={(e) => e.target.value && onChange(e.target.value)} /></label>
}

/** A Style drop-down, one choice per style the posts use, each with its count. Hidden when there is only one style. */
export function StylePick({ posts, from = posts, value, onChange }: { posts: { style: string }[]; from?: { style: string }[]; value: string; onChange: (style: string) => void }) {
  // The choices come from `from` (every post the page shows), the numbers from `posts` (what the other filters leave).
  const counts = new Map<string, number>()
  for (const p of from) if (p.style) counts.set(p.style, 0)
  for (const p of posts) if (p.style && counts.has(p.style)) counts.set(p.style, counts.get(p.style)! + 1)
  if (counts.size < 2) return null
  const options = [...counts].sort((a, b) => a[0].localeCompare(b[0])).map(([name, n]) => ({ value: name, label: name, count: n }))
  return <FilterPick multi label={t('Style')} value={keepPicks(value, (v) => counts.has(v))} onChange={onChange} options={[{ value: '', label: t('All styles'), count: posts.length }, ...options]} />
}

/** The chosen categories (one or several) that still have posts in the list. */
const liveCategories = (posts: (Pick<Post, 'items'> & Partial<Pick<Post, 'variants'>>)[], category: string): Set<string> => {
  const want = picksOf(category)
  if (!want.length) return new Set()
  const have = new Set(posts.map(categoryOf))
  return new Set(want.filter((c) => have.has(c)))
}
/** Whether the category filter applies: a chosen category still has posts in the list. */
export const categoryOn = (posts: (Pick<Post, 'items'> & Partial<Pick<Post, 'variants'>>)[], category: string) => liveCategories(posts, category).size > 0
/** A test for the Category filter over these posts: a post passes when its category is one of the chosen ones (or none apply). */
export const categoryTest = (posts: (Pick<Post, 'items'> & Partial<Pick<Post, 'variants'>>)[], category: string) => {
  const live = liveCategories(posts, category)
  return (p: Pick<Post, 'items'> & Partial<Pick<Post, 'variants'>>) => live.size === 0 || live.has(categoryOf(p))
}

/** A Category drop-down with Bundle last. Hidden when the posts are all of one category. */
type Catd = Pick<Post, 'items'> & Partial<Pick<Post, 'variants'>>
export function CategoryPick({ posts, from = posts, value, onChange }: { posts: Catd[]; from?: Catd[]; value: string; onChange: (category: string) => void }) {
  // The choices come from `from` (every post the page shows), the numbers from `posts` (what the other filters leave).
  const counts = new Map<string, number>()
  for (const p of from) counts.set(categoryOf(p), 0)
  for (const p of posts) { const c = categoryOf(p); if (counts.has(c)) counts.set(c, counts.get(c)! + 1) }
  if (counts.size < 2) return null
  const options = [...counts].sort((a, b) => (a[0] === 'Bundle' ? 1 : b[0] === 'Bundle' ? -1 : a[0].localeCompare(b[0])))
    .map(([name, n]) => ({ value: name, label: name === 'Bundle' || name === 'Other' ? t(name) : name, count: n }))
  return <FindPick multi label={t('Category')} value={keepPicks(value, (v) => counts.has(v))} onChange={onChange} options={[{ value: '', label: t('All categories'), count: posts.length }, ...options]} />
}

/**
 * A round picture of a person: their Google picture or the one they chose, else the first letter of
 * their name. `photo` wins over the saved one (the signed-in person's own Google picture).
 */
export function Avatar({ uid, name, photo, size, title }: { uid?: string; name: string; photo?: string; size?: number; title?: string }) {
  const saved = useProfiles()
  const mine = uid !== undefined ? saved.get(uid) : undefined
  const src = mine ? mine.photo : photo || ''
  const [broken, setBroken] = useState('')
  const style = size ? { width: size, height: size, fontSize: Math.round(size * 0.42) } : undefined
  const letter = (name || '?').trim().slice(0, 1).toUpperCase()
  return (
    <span className="avatar" style={style} title={title}>
      {src && broken !== src ? <img src={src} alt="" referrerPolicy="no-referrer" loading="lazy" onError={() => setBroken(src)} /> : letter}
    </span>
  )
}

/** "5 min ago", "2 h ago". */
export function agoLabel(ms: number): string {
  const min = Math.round((Date.now() - ms) / 60000)
  if (min < 1) return t('just now')
  if (min < 60) return `${min} ${t('min ago')}`
  return `${Math.round(min / 60)} ${t('h ago')}`
}

/**
 * A link to one app page (#/id). A plain click opens it here as before; a middle click,
 * Ctrl/Cmd+click or Shift+click lets the browser open it in a new tab or window.
 */
export function NavLink({ to, onGo, className = '', children, ...rest }: { to: string; onGo: () => void; className?: string; children: ReactNode; 'aria-current'?: 'page'; 'aria-label'?: string; 'aria-pressed'?: boolean; title?: string }) {
  const click = (e: MouseEvent<HTMLAnchorElement>) => {
    if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return
    e.preventDefault()
    onGo()
  }
  return <a href={`#/${to}`} className={`nav-link${className ? ` ${className}` : ''}`} onClick={click} {...rest}>{children}</a>
}

/**
 * A clickable box whose text can still be selected and copied (a <button> blocks that).
 * Opens on click, Enter or Space, but not when the click only ended a text selection.
 */
export function Pressable({ className, title, onPress, children }: { className: string; title?: string; onPress: () => void; children: ReactNode }) {
  const down = useRef<{ x: number; y: number } | null>(null)
  return (
    <div
      className={className}
      role="button"
      tabIndex={0}
      title={title}
      onPointerDown={(e) => { down.current = { x: e.clientX, y: e.clientY } }}
      onClick={(e) => {
        // A drag (selecting text) or a double/triple click (selecting a word or line) is not a press.
        const at = down.current
        const dragged = at ? Math.hypot(e.clientX - at.x, e.clientY - at.y) > 5 : false
        if (!dragged && e.detail <= 1) onPress()
      }}
      onKeyDown={(e) => { if (e.target === e.currentTarget && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); onPress() } }}
    >
      {children}
    </div>
  )
}
