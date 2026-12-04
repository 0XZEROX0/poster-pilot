import { useEffect, useRef, useState } from 'react'
import { STORIES_ON } from './StoryBox'
import { addDays, addMinutes, cairoNow, categoryOf, matchesSearch, onFacebook, problemOf, stageOf, storyWhenOf, titleOf, whenOf } from '../data/logic'
import { allowed, backend } from '../data/store'
import { BulkBar, BulkToggle, Pick, useBulk, type BulkAction } from './Bulk'
import type { Data, Post } from '../data/types'
import { locale, t } from '../i18n'
import { byWhen } from './HomeView'
import { Poster } from './Poster'
import { PostCard } from './PostRow'
import { CardSize } from './CardSize'
import { draftWasOpen, mayMakeCustom, NewCustomPostSheet } from './CustomPost'
import { CategoryPick, categoryOn, Empty, FilterBar, Icon, SearchBox, StylePick, styleOn, dayLabel, showToast, timeLabel } from './ui'
import { useKept } from '../data/kept'
import { canGoTogether, inAlbum } from '../data/together'
import { mayPostTogether, PostTogetherSheet } from './PostTogether'

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
/** The steps of the day view, in minutes, from widest to finest. */
const ZOOMS = [60, 30, 15]
const ZOOM_LABEL: Record<number, string> = { 60: '1 hour', 30: '30 min', 15: '15 min' }
const ZOOM_KEY = 'posterpilot.zoom'
/** The day view opens at noon, as most posts go out between noon and midnight. */
const DAY_START = 12 * 60
/** Facebook needs some notice before a post goes out. */
const NOTICE_MIN = 20

const hhmm = (mins: number) => `${String(Math.floor(mins / 60)).padStart(2, '0')}:${String(mins % 60).padStart(2, '0')}`
const minsOf = (time: string) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5))

/** Approved and still movable: on the schedule, or held back by a publishing problem a new time can fix. */
function movable(p: Post): boolean {
  const stage = stageOf(p)
  if (stage === 'scheduled') return true
  const kind = problemOf(p)?.kind
  return stage === 'fix' && p.feedback === 'Done' && (kind === 'facebook' || kind === 'instagram')
}

function savedZoom(): number {
  try {
    const v = Number(localStorage.getItem(ZOOM_KEY))
    if (ZOOMS.includes(v)) return v
  } catch {
    // No storage: use the default.
  }
  return 30
}

type Drag = { id: string; x: number; y: number; over: string | null }

/** Where the planner is, read from the address: #/calendar (this month), #/calendar/2026-12 or #/calendar/2026-11-16 (a day). */
function routeOf(hash: string, today: string): { month: string; day: string | null } {
  const part = hash.split('/')[2] ?? ''
  if (/^\d{4}-\d{2}-\d{2}$/.test(part)) return { month: part.slice(0, 7), day: part }
  if (/^\d{4}-\d{2}$/.test(part)) return { month: part, day: null }
  return { month: today.slice(0, 7), day: null }
}

/**
 * The planner's month and day live in the address, so every move (a day, a month, back to the month) is a step
 * the browser's and the phone's Back and Forward go through.
 */
function usePlannerRoute(today: string) {
  const [hash, setHash] = useState(location.hash)
  useEffect(() => {
    const onHash = () => setHash(location.hash)
    window.addEventListener('hashchange', onHash)
    return () => window.removeEventListener('hashchange', onHash)
  }, [])
  const go = (part: string) => { location.hash = `#/calendar/${part}` }
  return { ...routeOf(hash, today), go }
}

/** The planner: a month to pick a day from, then that day as a timeline to drop approved posts on. */
export function PlannerView({ data, onOpen }: { data: Data; onOpen: (id: string) => void }) {
  const today = cairoNow().date
  const { month, day, go } = usePlannerRoute(today)
  const setMonth = go
  const setDay = (d: string | null) => go(d ?? month)
  const [style, setStyle] = useKept('planner.style', '')
  const [category, setCategory] = useKept('planner.category', '')
  // "New post": a text, photo or video post for the day in view (today from the month).
  // If the app was closed while one was being written (the phone ends a page left in the background), it opens again.
  const [making, setMaking] = useState<string | null>(() => (mayMakeCustom() && draftWasOpen() ? (day && day > today ? day : today) : null))
  const sheet = making && <NewCustomPostSheet data={data} day={making} onClose={() => setMaking(null)} />
  const newPost = (d: string) => (mayMakeCustom() ? <button className="btn btn-primary new-post-btn" onClick={() => setMaking(d)}><Icon name="plus" size={18} />{t('New post')}</button> : null)

  const [together, setTogether] = useState<string[] | null>(null)
  const byDay = new Map<string, Post[]>()
  const waiting: Post[] = []
  for (const p of data.posts) {
    // A design that went into a "Post together" post is posted with it, not on its own.
    if (inAlbum(p, data.posts)) continue
    const stage = stageOf(p)
    if (stage !== 'posted' && !movable(p)) continue
    const when = whenOf(p)
    if (!when) waiting.push(p)
    else byDay.set(when.date, [...(byDay.get(when.date) ?? []), p])
  }

  const allComing = [...byDay.values()].flat().filter((p) => stageOf(p) !== 'posted').sort(byWhen)
  // One set of filters for both lists under the month.
  const pool = [...waiting, ...allComing]
  const keep = (p: Post) => (!styleOn(pool, style) || p.style === style) && (!categoryOn(pool, category) || categoryOf(p) === category)
  const shownWaiting = waiting.filter(keep)
  const coming = allComing.filter(keep)
  const bulk = useBulk([...shownWaiting, ...coming].map((p) => p.id))
  const post = (id: string) => data.posts.find((p) => p.id === id)
  const free = (id: string) => { const p = post(id); return p && !onFacebook(p) && p.feedback !== 'Cancel' ? p : null }
  const actions: BulkAction[] = [
    // Several designs (for example one product in 4 colours) as one Facebook album and one Instagram carousel.
    ...(mayPostTogether() ? [{ label: 'Post together', icon: 'image', tone: 'primary' as const, min: 2, group: (ids: string[]) => setTogether(ids) }] : []),
    // The engine takes the post off Facebook, empties its date and time and leaves it approved.
    ...(allowed('schedule') ? [{ label: 'Cancel schedule', run: (id: string) => { const p = post(id); return p && p.feedback === 'Done' && whenOf(p) ? backend.updatePost(id, { feedback: 'Cancel' }) : false } }] : []),
    ...(allowed('designs.approve') ? [{ label: 'Back to review', icon: 'redo', run: (id: string) => (free(id) ? backend.updatePost(id, { feedback: '' }) : false) }] : []),
    ...(allowed('delete') ? [{ label: 'Delete', icon: 'trash', tone: 'danger' as const, confirm: true, run: (id: string) => (free(id) ? backend.removePost(id) : false) }] : []),
  ]

  if (day) return <>{<DayView day={day} setDay={setDay} data={data} onOpen={onOpen} newPost={newPost(day < today ? today : day)} />}{sheet}</>

  const first = `${month}-01`
  const lead = new Date(`${first}T12:00:00Z`).getUTCDay()
  const days = new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5, 7)), 0)).getUTCDate()
  const cells: (string | null)[] = [...Array<null>(lead).fill(null), ...Array.from({ length: days }, (_, i) => addDays(first, i))]
  const shift = (n: number) => {
    const d = new Date(`${first}T12:00:00Z`)
    d.setUTCMonth(d.getUTCMonth() + n)
    setMonth(d.toISOString().slice(0, 7))
  }

  return (
    <div className="view">
      {mayMakeCustom() && <div className="planner-new">{newPost(month === today.slice(0, 7) ? today : month > today ? `${month}-01` : today)}</div>}
      <div className="cal">
        <div className="cal-head">
          <button className="icon-btn" onClick={() => shift(-1)} aria-label={t('Previous month')}><Icon name="left" /></button>
          <b>{new Date(`${first}T12:00:00Z`).toLocaleDateString(locale(), { month: 'long', year: 'numeric', timeZone: 'UTC' })}</b>
          <button className="icon-btn" onClick={() => shift(1)} aria-label={t('Next month')}><Icon name="right" /></button>
        </div>
        <div className="cal-grid">
          {WEEKDAYS.map((w) => <span key={w} className="cal-wd">{t(w)}</span>)}
          {cells.map((date, i) => {
            if (!date) return <span key={`x${i}`} />
            const posts = byDay.get(date) ?? []
            const posted = posts.filter((p) => stageOf(p) === 'posted').length
            return (
              <button key={date} className={`cal-day${date === today ? ' cal-today' : ''}${date < today ? ' cal-past' : ''}`} onClick={() => setDay(date)}>
                <span>{Number(date.slice(8))}</span>
                {posts.length > 0 && <i className={posted === posts.length ? 'dot dot-done' : 'dot'}>{posts.length}</i>}
              </button>
            )
          })}
        </div>
        <p className="hint cal-hint">{t('Pick a day to plan its posts.')}</p>
      </div>
      {pool.length > 0 && (
        <FilterBar>
          {/* Each number counts what the other filter leaves. */}
          <CategoryPick posts={pool.filter((p) => !styleOn(pool, style) || p.style === style)} from={pool} value={category} onChange={setCategory} />
          <StylePick posts={pool.filter((p) => !categoryOn(pool, category) || categoryOf(p) === category)} from={pool} value={style} onChange={setStyle} />
        </FilterBar>
      )}
      {pool.length > 0 && (
        <div className="review-bar tools">
          {actions.length > 0 && <BulkToggle bulk={bulk} />}
          <CardSize />
        </div>
      )}
      {shownWaiting.length > 0 && (
        <section>
          <h2 className="group">{t('Approved, no time yet')} <span className="group-count">{shownWaiting.length}</span></h2>
          <div className="cards cards-sm">{shownWaiting.map((p) => <Pick key={p.id} bulk={bulk} id={p.id} show={actions.length > 0}><PostCard post={p} onOpen={onOpen} /></Pick>)}</div>
        </section>
      )}
      {coming.length > 0 && (
        <section>
          <h2 className="group">{t('On the schedule')} <span className="group-count">{coming.length}</span></h2>
          <div className="cards cards-sm">{coming.map((p) => <Pick key={p.id} bulk={bulk} id={p.id} show={actions.length > 0}><PostCard post={p} onOpen={onOpen} /></Pick>)}</div>
        </section>
      )}
      <BulkBar bulk={bulk} actions={actions} />
      {together && <PostTogetherSheet data={data} ids={together} day={today} onClose={() => setTogether(null)} onDone={bulk.stop} />}
      {sheet}
    </div>
  )
}

/** One day as a timeline. Approved posts wait at the side and are dragged, or tapped, onto a time. */
function DayView({ day, setDay, data, onOpen, newPost }: { day: string; setDay: (d: string | null) => void; data: Data; onOpen: (id: string) => void; newPost: React.ReactNode }) {
  // Designs that went into a "Post together" post are posted with it, not on their own.
  const posts = data.posts.filter((p) => !inAlbum(p, data.posts))
  // Ticked posts (in the order they were ticked), to post together at one time. Dropping one of them on a time,
  // or "Post together", opens the window that makes them one post.
  const [ticked, setTicked] = useState<string[]>([])
  const [together, setTogether] = useState<{ ids: string[]; time?: string } | null>(null)
  const canTick = mayPostTogether()
  const tickedNow = ticked.filter((id) => posts.some((p) => p.id === id && movable(p)))
  const tick = (id: string) => setTicked((cur) => (cur.includes(id) ? cur.filter((x) => x !== id) : [...cur, id]))
  const tickBox = (id: string) => canTick && posts.some((p) => p.id === id && canGoTogether(p)) && (
    <button
      type="button"
      className={`tick${tickedNow.includes(id) ? ' on' : ''}`}
      role="checkbox"
      aria-checked={tickedNow.includes(id)}
      aria-label={t('Tick to post together')}
      title={t('Tick to post together')}
      onPointerDown={(e) => e.stopPropagation()}
      onClick={(e) => { e.stopPropagation(); tick(id) }}
    >
      {tickedNow.includes(id) && <Icon name="check" size={14} />}
    </button>
  )
  const [zoom, setZoom] = useState(savedZoom)
  const [early, setEarly] = useState(false)
  const [picked, setPicked] = useState<string | null>(null)
  const [drag, setDrag] = useState<Drag | null>(null)
  const [query, setQuery] = useKept('planner.day.search', '')
  const [style, setStyle] = useKept('planner.day.style', '')
  const [category, setCategory] = useKept('planner.day.category', '')
  const timeline = useRef<HTMLDivElement>(null)
  const justDragged = useRef(false)
  const now = cairoNow()

  const onDay = posts.filter((p) => (stageOf(p) === 'posted' || movable(p)) && whenOf(p)?.date === day).sort(byWhen)
  // The side list holds only posts still waiting for a time. Once a post is scheduled (on Facebook's schedule, or
  // waiting to post at its minute from the app) it leaves the list; cancelling its schedule brings it back.
  // A post whose publishing failed stays, so it can be given a new time.
  const allTray = posts.filter((p) => movable(p) && whenOf(p)?.date !== day && (!whenOf(p) || Boolean(problemOf(p))))
  const active = styleOn(allTray, style) ? style : ''
  const tray = allTray.filter((p) => (!active || p.style === active) && (!categoryOn(allTray, category) || categoryOf(p) === category) && matchesSearch(p, query)).sort(byWhen)
  // Posts with no time come first, then failed ones that need a new time.
  tray.sort((a, b) => Number(Boolean(whenOf(a))) - Number(Boolean(whenOf(b))))

  const firstPost = onDay.length ? Math.floor(minsOf(whenOf(onDay[0])!.time) / 60) * 60 : DAY_START
  const start = early ? 0 : Math.min(DAY_START, firstPost)
  const slots = Array.from({ length: (24 * 60 - start) / zoom }, (_, i) => start + i * zoom)
  const open = (time: string) => day > now.date || (day === now.date && time > addMinutes(now.time, NOTICE_MIN))
  const inSlot = (slot: number) => onDay.filter((p) => { const m = minsOf(whenOf(p)!.time); return m >= slot && m < slot + zoom })

  function changeZoom(step: number) {
    const next = ZOOMS[Math.max(0, Math.min(ZOOMS.length - 1, ZOOMS.indexOf(zoom) + step))]
    setZoom(next)
    try {
      localStorage.setItem(ZOOM_KEY, String(next))
    } catch {
      // No storage: the choice lasts for this visit.
    }
  }

  function place(id: string, time: string) {
    setPicked(null)
    if (!open(time)) return showToast(t('That time has passed. Pick a later one.'))
    // A ticked post brings the other ticked posts with it: they become one post at that time.
    if (tickedNow.length >= 2 && tickedNow.includes(id)) return setTogether({ ids: tickedNow, time })
    const post = posts.find((p) => p.id === id)
    const when = post && whenOf(post)
    if (when?.date === day && when.time === time) return
    // A new time for a post whose cancel is still pending replaces the cancel.
    // A new time also replaces a "Post now" the engine has not carried out yet.
    backend.updatePost(id, { postDate: day, postTime: time, ...(post?.feedback === 'Cancel' ? { feedback: 'Done' as const } : {}), ...(post?.postNow ? { postNow: '' } : {}) }).then(() => showToast(`${t('Set for')} ${dayLabel(day)} · ${timeLabel(time)}`))
  }

  /** Dragging with the mouse from anywhere on a card, and with a finger from its grip. */
  function startDrag(e: React.PointerEvent, id: string) {
    if (e.button !== 0) return
    if (e.pointerType !== 'mouse' && !(e.target as Element).closest('.grip')) return
    const sx = e.clientX, sy = e.clientY
    let active = false
    let y = sy
    let over: string | null = null
    // Near the top or bottom edge the timeline scrolls, so any time can be reached in one drag.
    const scroller = window.setInterval(() => {
      if (!active) return
      const box = timeline.current
      const own = box && box.scrollHeight > box.clientHeight + 4
      const top = own ? box.getBoundingClientRect().top : 60
      const bottom = own ? box.getBoundingClientRect().bottom : window.innerHeight - 70
      const by = y < top + 50 ? -14 : y > bottom - 50 ? 14 : 0
      if (!by) return
      if (own) box.scrollBy(0, by)
      else (document.querySelector('.desk-main') ?? window).scrollBy(0, by)
    }, 30)
    const move = (ev: PointerEvent) => {
      if (!active && Math.hypot(ev.clientX - sx, ev.clientY - sy) < 6) return
      active = true
      y = ev.clientY
      over = document.elementFromPoint(ev.clientX, ev.clientY)?.closest<HTMLElement>('[data-slot]')?.dataset.slot ?? null
      setDrag({ id, x: ev.clientX, y: ev.clientY, over })
    }
    const end = (ev: PointerEvent) => {
      window.clearInterval(scroller)
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', end)
      window.removeEventListener('pointercancel', end)
      setDrag(null)
      if (!active) return
      // The click that follows a drag must not also pick the card.
      justDragged.current = true
      setTimeout(() => { justDragged.current = false }, 0)
      if (ev.type === 'pointerup' && over) place(id, over)
    }
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', end)
    window.addEventListener('pointercancel', end)
  }
  /** Tapping a post opens it to edit. Its handle picks it up, to then tap a time. */
  const tap = (e: React.MouseEvent, id: string) => {
    e.stopPropagation()
    if (justDragged.current) return
    if ((e.target as Element).closest('.grip')) setPicked((cur) => (cur === id ? null : id))
    else onOpen(id)
  }

  // Escape lets go of a picked post.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setPicked(null)
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  const dragged = drag && posts.find((p) => p.id === drag.id)
  const holding = drag?.id ?? picked
  const cardProps = (p: Post) => ({
    onPointerDown: (e: React.PointerEvent) => startDrag(e, p.id),
    onDragStart: (e: React.DragEvent) => e.preventDefault(),
  })

  return (
    <div className={`view planner${drag ? ' dragging' : ''}`}>
      <div className="day-bar">
        <button className="btn" onClick={() => setDay(null)}><Icon name="calendar" size={18} />{t('Month')}</button>
        <div className="day-nav">
          <button className="icon-btn" onClick={() => setDay(addDays(day, -1))} aria-label={t('Previous day')}><Icon name="left" /></button>
          <b>{new Date(`${day}T12:00:00Z`).toLocaleDateString(locale(), { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' })}</b>
          <button className="icon-btn" onClick={() => setDay(addDays(day, 1))} aria-label={t('Next day')}><Icon name="right" /></button>
        </div>
        <div className="zoom" role="group" aria-label={t('Time steps')}>
          <button className="icon-btn" disabled={zoom === ZOOMS[0]} onClick={() => changeZoom(-1)} aria-label={t('Wider steps')}><Icon name="minus" size={18} /></button>
          <span>{t(ZOOM_LABEL[zoom])}</span>
          <button className="icon-btn" disabled={zoom === ZOOMS[ZOOMS.length - 1]} onClick={() => changeZoom(1)} aria-label={t('Finer steps')}><Icon name="plus" size={18} /></button>
        </div>
        {newPost}
      </div>

      <div className="day-grid">
        <div className="tl" ref={timeline}>
          {start > 0 && <button className="link tl-more" onClick={() => setEarly(true)}>{t('Show earlier hours')}</button>}
          {slots.map((slot) => {
            const time = hhmm(slot)
            const here = inSlot(slot)
            const can = open(time)
            return (
              <div
                key={slot}
                data-slot={time}
                className={`tl-row${slot % 60 === 0 ? ' tl-hour' : ''}${can ? '' : ' tl-past'}${drag?.over === time ? ' tl-over' : ''}${picked && can ? ' tl-target' : ''}`}
                style={{ minHeight: zoom === 60 ? 68 : zoom === 30 ? 54 : 44 }}
                onClick={picked ? () => place(picked, time) : undefined}
              >
                <span className="tl-time">{slot % 60 === 0 || zoom < 60 ? timeLabel(time) : ''}</span>
                <div className="tl-posts">
                  {here.map((p) => {
                    const posted = stageOf(p) === 'posted'
                    const at = whenOf(p)!.time
                    return (
                      <div
                        key={p.id}
                        className={`tl-post${posted ? ' tl-done' : ''}${holding === p.id ? ' held' : ''}${problemOf(p) ? ' tl-bad' : ''}${tickedNow.includes(p.id) ? ' ticked' : ''}`}
                        {...(posted ? {} : cardProps(p))}
                        onClick={(e) => tap(e, p.id)}
                      >
                        {!posted && tickBox(p.id)}
                        {!posted && <span className="grip" title={t('Move to another time')}><Icon name="grip" size={18} /></span>}
                        <span className={STORIES_ON && p.story ? 'story-ring' : undefined} title={STORIES_ON && p.story ? t('Also post as a story') : undefined}><Poster post={p} small /></span>
                        <span className="tl-text">
                          <b>{timeLabel(at)}{posted && <> · {t('Published')}</>}{STORIES_ON && p.story && <> · {t('Story')}{storyWhenOf(p) && storyWhenOf(p)!.time !== at ? ` ${timeLabel(storyWhenOf(p)!.time)}` : ''}</>}</b>
                          <span dir="auto">{titleOf(p)}</span>
                        </span>
                      </div>
                    )
                  })}
                </div>
              </div>
            )
          })}
        </div>

        <aside className="tray">
          <div className="review-bar"><h2>{t('Approved posts')} <span className="group-count">{tray.length}</span></h2><CardSize /></div>
          <p className="hint">{picked ? t('Now tap a time to place it.') : t('Tap a post to edit it. To plan it, drag it onto a time, or tap its handle and then a time.')}{canTick && !picked && <> {t('To post several together as one album, tick them and drag one onto a time.')}</>}</p>
          {allTray.length > 4 || query ? <SearchBox value={query} onChange={setQuery} /> : null}
          <FilterBar>
            <CategoryPick posts={allTray.filter((p) => (!active || p.style === active) && matchesSearch(p, query))} from={allTray} value={category} onChange={setCategory} />
            <StylePick posts={allTray.filter((p) => (!categoryOn(allTray, category) || categoryOf(p) === category) && matchesSearch(p, query))} from={allTray} value={style} onChange={setStyle} />
          </FilterBar>
          {tray.length ? (
            <div className="tray-list">
              {tray.map((p) => {
                const when = whenOf(p)
                return (
                  <div key={p.id} className={`tray-card${holding === p.id ? ' held' : ''}${tickedNow.includes(p.id) ? ' ticked' : ''}`} {...cardProps(p)} onClick={(e) => tap(e, p.id)}>
                    <Poster post={p} small />
                    {tickBox(p.id)}
                    <span className="grip" title={t('Move to another time')}><Icon name="grip" size={18} /></span>
                    <span className="tray-title" dir="auto">{titleOf(p)}</span>
                    <span className={`tray-when${when ? '' : ' tray-none'}${problemOf(p) ? ' bad' : ''}`}>{when ? `${dayLabel(when.date)} · ${timeLabel(when.time)}` : t('No time yet')}</span>
                  </div>
                )
              })}
            </div>
          ) : (
            <Empty icon="review" text={query.trim() ? t('No post matches your search.') : t('No other approved posts. Approve offers and their designs first.')} />
          )}
        </aside>
      </div>

      {canTick && tickedNow.length > 0 && (
        <div className="bulk-bar" role="toolbar" aria-label={t('Ticked posts')}>
          <span className="bulk-count"><b>{tickedNow.length}</b> {t('ticked')}</span>
          <span className="bulk-actions">
            <button className="btn btn-small btn-primary" disabled={tickedNow.length < 2} onClick={() => setTogether({ ids: tickedNow })}><Icon name="image" size={16} />{t('Post together')}</button>
          </span>
          <button className="icon-btn" onClick={() => setTicked([])} aria-label={t('Cancel')}><Icon name="close" size={18} /></button>
        </div>
      )}
      {together && <PostTogetherSheet data={data} ids={together.ids} day={day} time={together.time} onClose={() => setTogether(null)} onDone={() => setTicked([])} />}

      {dragged && drag && (
        <div className="ghost" style={{ left: drag.x, top: drag.y }}>
          <Poster post={dragged} small />
          <span dir="auto">{drag.over ? timeLabel(drag.over) : titleOf(dragged)}</span>
        </div>
      )}
    </div>
  )
}
