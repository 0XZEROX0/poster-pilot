import { useEffect, useMemo, useRef, useState } from 'react'
import { nameOf, useProfiles } from '../data/profiles'
import { ActivityFeed, actText, APP_LABEL, APPS, matches, PLACE_ICON, PLACE_LABEL, placeOf, PLACES, sectionOf, sectionsOf, type ActivityRow, type Place } from '../data/activity'
import { addDays, cairoNow } from '../data/logic'
import type { Data } from '../data/types'
import { locale, t, tn, useLang } from '../i18n'
import { useCostShown } from '../data/costs'
import { allowed } from '../data/store'
import { CostEye } from './CostEye'
import { Avatar, Chip, Empty, FilterBar, FilterDate, FilterPick, Icon, SearchBox } from './ui'
import { useKept } from '../data/kept'
import { keepPicks, onlyPick, picked, picksOf } from '../data/picks'

/** How many lines one "Load more" adds. Each line is about one database read. */
/** Price list lines for the website prices, left out for roles without 'See website prices'. */
const WEB_LABELS = ['Price before', 'Price after']
const PAGE = 100
const RANGES = [
  { id: 'today', label: 'Today', days: 0 },
  { id: '7', label: 'Last 7 days', days: 6 },
  { id: '30', label: 'Last 30 days', days: 29 },
  { id: 'custom', label: 'Dates', days: -1 },
] as const
type Range = (typeof RANGES)[number]['id']
/** How the lines are listed: under each day, each place, or each person. */
const SHOW_BY = [
  { id: 'day', label: 'Day' },
  { id: 'place', label: 'Where it happened' },
  { id: 'person', label: 'Person' },
] as const
type ShowBy = (typeof SHOW_BY)[number]['id']
type Group = { key: string; title: string; icon?: string; uid?: string; list: ActivityRow[] }

/** Midnight in Cairo at the start of a yyyy-mm-dd day, as a moment. */
function cairoMidnight(date: string): number {
  const noon = new Date(`${date}T12:00:00Z`)
  const asCairo = new Date(noon.toLocaleString('en-US', { timeZone: 'Africa/Cairo' }))
  const asUtc = new Date(noon.toLocaleString('en-US', { timeZone: 'UTC' }))
  return Date.parse(`${date}T00:00:00Z`) - (asCairo.getTime() - asUtc.getTime())
}
const cairoDay = (ms: number) => cairoNow(new Date(ms)).date
const dayTitle = (date: string) => new Date(`${date}T12:00:00Z`).toLocaleDateString(locale(), { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' })
const shortDay = (ms: number) => new Intl.DateTimeFormat(locale(), { timeZone: 'Africa/Cairo', weekday: 'short', day: 'numeric', month: 'short' }).format(new Date(ms))
const clock = (ms: number) => new Intl.DateTimeFormat(locale(), { timeZone: 'Africa/Cairo', hour: 'numeric', minute: '2-digit' }).format(new Date(ms))

const tone = (act: string) =>
  /(rejected|failed|error|refused|deleted|removed|remove|declined|cleared|cancel)/.test(act) ? 'log-bad' : /(approved|published|built|scheduled|accepted|saved|sent)$/.test(act) ? 'log-good' : ''

/** Everything anyone did in the app, newest first: who, what, when, with filters. Read a page at a time. */
export function ActivityView({ data, onOpen }: { data: Data; onOpen: (id: string) => void }) {
  useLang()
  const today = cairoNow().date
  const [range, setRange] = useKept<Range>('activity.range', '7')
  const [fromDay, setFromDay] = useKept('activity.from', addDays(today, -6))
  const [toDay, setToDay] = useKept('activity.to', today)
  const [who, setWho] = useKept('activity.who', '')
  const [app, setApp] = useKept('activity.app', '')
  const [act, setAct] = useKept('activity.act', '')
  const [search, setSearch] = useKept('activity.search', '')
  const [placeKept, setPlace] = useKept('activity.place', '')
  const [sectionKept, setSection] = useKept('activity.section', '')
  const [showByKept, setShowBy] = useKept<ShowBy>('activity.showBy', 'day')
  const [folded, setFolded] = useState<Set<string>>(() => new Set())
  // 'Activity by place': the Where and Section drop-downs and Show by. Without it the page keeps the App drop-down.
  const canWhere = allowed('activity.where')
  // Who, Where, Section, App and Action can each hold several choices (data/picks.ts). Section shows for one place only.
  const place = canWhere ? keepPicks(placeKept, (p) => (PLACES as readonly string[]).includes(p)) : ''
  const onePlace = onlyPick(place)
  const section = onePlace ? keepPicks(sectionKept, (s) => sectionsOf(onePlace).includes(s)) : ''
  const showBy: ShowBy = canWhere ? showByKept : 'day'
  const appPick = canWhere ? '' : app
  const [rows, setRows] = useState<ActivityRow[] | null>(null)
  const [busy, setBusy] = useState(false)
  const [errors, setErrors] = useState<string[]>([])
  const feed = useRef<ActivityFeed | null>(null)
  const seeCost = allowed('cost')
  const seeWeb = allowed('prices.web')
  const costOn = useCostShown()

  const pick = (id: Range) => {
    setRange(id)
    const r = RANGES.find((x) => x.id === id)!
    if (r.days >= 0) {
      setFromDay(addDays(today, -r.days))
      setToDay(today)
    }
  }

  // A new date range starts a new read. Filters only look through what is loaded.
  const from = cairoMidnight(fromDay <= toDay ? fromDay : toDay)
  const to = cairoMidnight(addDays(fromDay <= toDay ? toDay : fromDay, 1))
  useEffect(() => {
    // Cost changes are only readable (and only read) for roles with 'See and edit cost'.
    const f = new ActivityFeed(from, to, allowed('cost') ? ['activity', 'log', 'priceLog', 'costLog'] : undefined)
    feed.current = f
    setRows(null)
    setErrors([])
    setBusy(true)
    f.more(PAGE).then((list) => {
      if (feed.current !== f) return
      setRows(list)
      setErrors(f.errors)
    }).finally(() => feed.current === f && setBusy(false))
  }, [from, to])

  const loadMore = () => {
    const f = feed.current
    if (!f || busy) return
    setBusy(true)
    f.more(PAGE).then((list) => {
      if (feed.current !== f) return
      // The same line can arrive twice when two share a time; keep it once.
      setRows((old) => [...new Map([...(old ?? []), ...list].map((r) => [r.id, r])).values()])
      setErrors(f.errors)
    }).finally(() => feed.current === f && setBusy(false))
  }

  const all = useMemo(() => rows ?? [], [rows])
  const profiles = useProfiles()
  const people = useMemo(() => [...new Map(all.filter((r) => r.kind === 'person').map((r) => [r.by, nameOf(r.by, r.who)])).entries()].sort((a, b) => a[1].localeCompare(b[1])), [all, profiles])
  const kinds = useMemo(() => (['system', 'website', 'sheet'] as const).filter((k) => all.some((r) => r.kind === k)), [all])
  const acts = useMemo(() => [...new Set(all.filter((r) => picked(appPick, r.app) && picked(place, placeOf(r)) && picked(section, sectionOf(r))).map((r) => r.act))]
    .sort((a, b) => t(actText(a)).localeCompare(t(actText(b)))), [all, appPick, place, section])
  const shown = all.filter((r) => matches(r, { who, app: appPick, act, search, place, section }))
  const filtered = Boolean(who || appPick || place || act || search.trim())
  // The Where numbers follow the other filters, so a place at 0 still shows it has nothing here.
  const placeCounts = useMemo(() => {
    const n = new Map<string, number>()
    for (const r of all) if (matches(r, { who, app: '', act: '', search })) n.set(placeOf(r), (n.get(placeOf(r)) ?? 0) + 1)
    return n
  }, [all, who, search])
  const sectionCounts = useMemo(() => {
    const n = new Map<string, number>()
    for (const r of all) if (onePlace && matches(r, { who, app: '', act: '', search, place: onePlace })) n.set(sectionOf(r), (n.get(sectionOf(r)) ?? 0) + 1)
    return n
  }, [all, who, search, onePlace])
  const groups = (() => {
    const byKey = new Map<string, Group>()
    for (const r of shown) {
      const key = showBy === 'place' ? placeOf(r) : showBy === 'person' ? (r.kind === 'person' ? r.by : `kind:${r.kind}`) : cairoDay(r.at)
      let g = byKey.get(key)
      if (!g) {
        g = showBy === 'place' ? { key, title: t(PLACE_LABEL[key as Place]), icon: PLACE_ICON[key as Place], list: [] }
          : showBy === 'person' ? { key, title: r.kind === 'person' ? nameOf(r.by, r.who) : t(r.who), uid: r.kind === 'person' ? r.by : undefined, icon: r.kind === 'person' ? undefined : r.kind === 'website' ? 'globe' : 'engine', list: [] }
            : { key, title: dayTitle(key), list: [] }
        byKey.set(key, g)
      }
      g.list.push(r)
    }
    const list = [...byKey.values()]
    // Days stay newest first; places follow the home screen order; people go busiest first.
    if (showBy === 'place') list.sort((a, b) => PLACES.indexOf(a.key as Place) - PLACES.indexOf(b.key as Place))
    if (showBy === 'person') list.sort((a, b) => b.list.length - a.list.length || a.title.localeCompare(b.title))
    return list
  })()
  const fold = (key: string) => setFolded((old) => {
    const next = new Set(old)
    if (next.has(key)) next.delete(key)
    else next.add(key)
    return next
  })
  const postOf = (id?: string) => (id ? data.posts.find((p) => p.id === id) : undefined)
  const missingNew = errors.some((e) => e.startsWith('activity:'))
  const done = feed.current?.done ?? true

  return (
    <div className="view activity">
      <div className="act-search">
        <SearchBox value={search} onChange={setSearch} placeholder={t('Search names, products, notes')} />
        {seeCost && <CostEye />}
      </div>
      <FilterBar>
        <FilterPick label={t('Dates')} value={range} onChange={(v) => pick(v as typeof range)} options={RANGES.map((r) => ({ value: r.id, label: t(r.label) }))} />
        {range === 'custom' && (
          <>
            <FilterDate label={t('From')} value={fromDay} max={today} onChange={setFromDay} />
            <FilterDate label={t('To')} value={toDay} max={today} onChange={setToDay} />
          </>
        )}
        <FilterPick multi label={t('Who')} value={who} onChange={setWho}
          options={[{ value: '', label: t('Everyone') }, ...people.map(([id, name]) => ({ value: id, label: name })), ...kinds.map((k) => ({ value: `kind:${k}`, label: t(k === 'system' ? 'System' : k === 'website' ? 'Website' : 'Sheet') }))]} />
        {canWhere ? (
          <>
            <FilterPick multi label={t('Where')} value={place} onChange={(v) => { setPlace(v); setSection(''); setAct('') }}
              options={[{ value: '', label: t('Everywhere'), count: [...placeCounts.values()].reduce((a, b) => a + b, 0) }, ...PLACES.filter((p) => placeCounts.has(p) || picksOf(place).includes(p)).map((p) => ({ value: p, label: t(PLACE_LABEL[p]), count: placeCounts.get(p) ?? 0 }))]} />
            {onePlace && sectionsOf(onePlace).length > 0 && (
              <FilterPick multi label={t('Section')} value={section} onChange={(v) => { setSection(v); setAct('') }}
                options={[{ value: '', label: t('All sections'), count: placeCounts.get(onePlace) ?? 0 }, ...sectionsOf(onePlace).map((s) => ({ value: s, label: t(s), count: sectionCounts.get(s) ?? 0 }))]} />
            )}
          </>
        ) : (
          <FilterPick multi label={t('App')} value={app} onChange={(v) => { setApp(v); setAct('') }} options={[{ value: '', label: t('All apps') }, ...APPS.map((a) => ({ value: a, label: t(APP_LABEL[a]) }))]} />
        )}
        <FilterPick multi label={t('Action')} value={act} onChange={setAct} options={[{ value: '', label: t('All actions') }, ...[...new Set([...acts, ...picksOf(act)])].map((a) => ({ value: a, label: t(actText(a)) }))]} />
        {canWhere && <FilterPick label={t('Show by')} value={showBy} onChange={(v) => setShowBy(v as ShowBy)} options={SHOW_BY.map((o) => ({ value: o.id, label: t(o.label) }))} />}
      </FilterBar>
      <p className="hint">
        {rows === null ? t('Loading…') : filtered ? tn('%shown of %n loaded lines match.', { shown: shown.length, n: all.length }) : tn('%n lines loaded.', { n: all.length })}
        {' '}{t('Cairo time. Nobody can change or remove a line.')}
      </p>
      {missingNew && <p className="small alert">{t('Quotes, people and settings lines cannot be read yet: publish the new database rules.')}</p>}
      {errors.filter((e) => !e.startsWith('activity:')).map((e) => <p key={e} className="small alert" dir="ltr">{e}</p>)}

      {rows !== null && !shown.length ? (
        <Empty icon="clock" text={t(filtered && !done ? 'Nothing matches in the lines loaded so far. Load more to look further back.' : 'Nothing recorded in these dates.')} />
      ) : groups.map((g) => {
        const open = !folded.has(g.key)
        return (
          <section key={g.key} className="act-day">
            <h3 className="act-day-title">
              <button className="act-group" aria-expanded={open} onClick={() => fold(g.key)}>
                <span className={`act-caret${open ? ' open' : ''}`}><Icon name="right" size={14} /></span>
                {g.uid ? <Avatar uid={g.uid} name={g.title} size={22} /> : g.icon && <Icon name={g.icon} size={16} />}
                <span dir="auto">{g.title}</span>
                <span className="muted small">{g.list.length.toLocaleString(locale())}</span>
              </button>
            </h3>
            {open && (
              <ol className="log">
                {g.list.map((r) => {
                  const post = postOf(r.postId)
                  const where = placeOf(r)
                  const part = sectionOf(r)
                  return (
                    <li key={r.id} className={`log-line ${tone(r.act)}`}>
                      <div className="log-head">
                        <b>{t(actText(r.act))}</b>
                        <span className="act-meta">
                          {showBy !== 'person' && r.kind === 'person' && <Avatar uid={r.by} name={nameOf(r.by, r.who)} size={22} />}
                          {showBy !== 'person' && <Chip tone={r.kind === 'person' ? 'neutral' : 'info'}>{r.kind === 'person' ? nameOf(r.by, r.who) : t(r.who)}</Chip>}
                          {canWhere ? (
                            (showBy !== 'place' || part) && (
                              <span className="act-place muted small">
                                {showBy !== 'place' && <Icon name={PLACE_ICON[where]} size={13} />}
                                {[showBy !== 'place' && t(PLACE_LABEL[where]), part && t(part)].filter(Boolean).join(' · ')}
                              </span>
                            )
                          ) : <span className="muted small">{t(APP_LABEL[r.app])}</span>}
                          <time className="muted small" dateTime={new Date(r.at).toISOString()}>{showBy === 'day' ? clock(r.at) : `${shortDay(r.at)}, ${clock(r.at)}`}</time>
                        </span>
                      </div>
                      {(r.what || post) && (
                        post ? <button className="link act-what" onClick={() => onOpen(post.id)} dir="auto">{r.what || post.items.map((i) => i.name).join(' + ')}<Icon name="right" size={14} /></button>
                          : <span className="act-what" dir="auto">{r.what}</span>
                      )}
                      {r.note && <p className="small" dir="auto">{r.note}</p>}
                      {r.changes?.filter((c) => seeWeb || r.app !== 'prices' || !WEB_LABELS.includes(c.f)).map((c, i) => (
                        <p key={i} className="small log-change" dir="auto">
                          <span className="muted">{t(c.f)}:</span> {r.act === 'cost.edit' && !costOn ? <span>{t('Hidden. Press the eye to see it.')}</span> : <>{c.from && <><s dir="auto">{c.from}</s> → </>}<span dir="auto">{c.to || '-'}</span></>}
                        </p>
                      ))}
                    </li>
                  )
                })}
              </ol>
            )}
          </section>
        )
      })}
      {rows !== null && !done && (
        <button className="btn act-more" disabled={busy} onClick={loadMore}>{busy ? t('Loading…') : t('Load older lines')}</button>
      )}
    </div>
  )
}
