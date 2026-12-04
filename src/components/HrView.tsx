import { useEffect, useMemo, useState } from 'react'
import { useKept } from '../data/kept'
import { createPortal } from 'react-dom'
import { track } from '../data/activity'
import { addDays, cairoNow } from '../data/logic'
import { allowed } from '../data/store'
import {
  addMonths, cairoMs, dateOf, myself, fromDevice, isStaffId, clock12, clockOf, h12, windowText, DAY_NAMES, DEFAULT_SETTINGS, devicesOf, hm, hr, judgeDay, judgeMonth, leavePending, leaveRequests, metersPerLng, monthOf, myUid, openDay, giveTemplate, shiftOn, templateOf, weeklyOff, withWeeklyOff, UNITS, WEEK, weekdayOf, withDate, withPlan,
  type DayResult, type DayState, type DeviceInfo, type DeviceUser, type HrSettings, type Month, type Penalty, type Person, type Place, type Shift, type Shifts, type Template, type Totals, type Unit,
} from '../data/hr'
import { locale, t, tn } from '../i18n'
import { Sheet } from './Sheet'
import { useDesktop } from './useDesktop'
import { LeaveBoard, MyDaysOff, StaffFiles, useLeaves } from './HrRecords'
import type { Leave } from '../data/staff'
import { leaveRules, DEFAULT_RULES, type LeaveRules } from '../data/leave'
import { LeaveWhy, locate, locateError, punchNow, type PunchResult } from './HrClock'
import { Avatar, Empty, Icon, showToast } from './ui'
import { printSheet } from './hrPrint'
import { GivePenalty, PenaltyRulesBoard, penText, timeText, type GivePen } from './HrPenalties'
import { penaltyRules, DEFAULT_PENALTY_RULES, type PenaltyRules } from '../data/penalties'
import { MonthEndReport } from './HrMonthEnd'
import { KpiBoard, MyKpis } from './HrKpis'
import { BonusBoard, MyBonuses } from './HrBonus'

type Section = 'me' | 'leave' | 'today' | 'shifts' | 'report' | 'kpis' | 'bonus' | 'files' | 'rules' | 'setup' | 'device'
const SECTION_LABEL: Record<Section, string> = { me: 'My attendance', leave: 'Days off', today: 'Today', shifts: 'Shifts', report: 'Report', kpis: 'KPIs and targets', bonus: 'Bonuses', files: 'Employee files', rules: 'Penalty rules', setup: 'Shop location', device: 'Attendance device' }

const STATE_LABEL: Record<DayState, string> = { off: 'Day off', upcoming: 'Shift later', notIn: 'Not in yet', absent: 'Absent', working: 'Working', noOut: 'No clock-out', done: 'Done', extra: 'Extra day' }
const STATE_TONE: Record<DayState, string> = { off: '', upcoming: '', notIn: 'chip-warn', absent: 'chip-bad', working: 'chip-info', noOut: 'chip-warn', done: 'chip-good', extra: 'chip-info' }
const UNIT_LABEL: Record<Unit, string> = { EGP: 'EGP', hours: 'hours', days: 'days' }

const dayLabel = (date: string) => new Date(`${date}T12:00:00Z`).toLocaleDateString(locale(), { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' })
const monthLabel = (month: string) => new Date(`${month}-15T12:00:00Z`).toLocaleDateString(locale(), { month: 'long', year: 'numeric', timeZone: 'UTC' })
const shiftText = (s: Shift) => (s ? `${h12(s.s)} – ${h12(s.e)}` : t('Off'))
const mapLink = (lat: number, lng: number) => `https://www.google.com/maps?q=${lat.toFixed(6)},${lng.toFixed(6)}`
const refused = (e: unknown) => {
  console.error(e)
  showToast(/permission/i.test(String(e)) ? t('Your role does not allow this. Make sure the latest rules are published in Firebase.') : t('Could not save. Check the connection and try again.'))
}

export function HrView() {
  const manager = allowed('hr')
  const clocks = allowed('hr.clock') || manager
  // 'Fix clock-ins and clock-outs' without Manage HR: Today and Report, to add or correct someone's times.
  const canFix = manager || allowed('hr.fix')
  // 'Attendance device': which employee each person on the face/fingerprint machine is, and whether it syncs.
  const canDevice = manager || allowed('hr.device') || allowed('hr.staff')
  // 'Leave balances and rules': yearly days of each kind, notice, when the leave year starts.
  const canRules = allowed('hr.leave')
  // 'Penalty rules': changes the shop's penalty list. Everyone who clocks in reads it.
  const canPenRules = allowed('hr.rules')
  // 'Automatic penalties': on or off, the first day, people left out.
  const canAuto = allowed('hr.auto')
  // 'Month-end report': reads everyone's month (Report page) and prints or downloads it. Changes nothing.
  const canMonthEnd = manager || allowed('hr.report')
  // 'KPIs and targets': measures, monthly targets and the real numbers typed at month end.
  const canKpis = manager || allowed('hr.kpis')
  // 'Bonuses': the perfect-attendance bonus and one-time bonuses with a reason.
  const canBonus = manager || allowed('hr.bonus')
  // 'Add penalties quickly': the Add penalty button at the top of HR and on each person in Today.
  const canQuickPen = allowed('hr.pen')
  const [quickPen, setQuickPen] = useState<{ uid?: string } | null>(null)
  const sections: Section[] = [...(clocks ? ['me' as const] : []), ...(manager ? ['today', 'leave', 'shifts', 'report', 'files'] as const : [...(canFix ? ['today', 'report'] as const : canMonthEnd ? ['report' as const] : []), ...(canRules ? ['leave' as const] : [])]), ...(canKpis ? ['kpis' as const] : []), ...(canBonus ? ['bonus' as const] : []), ...(clocks || canPenRules || canAuto || canQuickPen ? ['rules' as const] : []), ...(manager ? ['setup' as const] : []), ...(canDevice ? ['device' as const] : [])]
  const [section, setSection] = useKept<Section>('hr.section', canFix ? 'today' : clocks ? 'me' : canMonthEnd ? 'report' : canRules ? 'leave' : canQuickPen && !canDevice ? 'rules' : 'device', (v) => sections.includes(v as Section))
  useEffect(() => {
    const on = (e: Event) => { const s = (e as CustomEvent<Section>).detail; if (sections.includes(s)) setSection(s) }
    addEventListener('pp:hr-section', on)
    return () => removeEventListener('pp:hr-section', on)
  })
  const [settings, setSettings] = useState<HrSettings | null>(null)
  const [rules, setRules] = useState<LeaveRules | null>(null)
  const [penRules, setPenRules] = useState<PenaltyRules | null>(null)
  const [shifts, setShifts] = useState<Shifts | null>(null)
  const [people, setPeople] = useState<{ uid: string; name: string }[]>([])
  const [error, setError] = useState('')
  const thisMonth = monthOf(cairoNow().date)
  const [month, setMonth] = useKept('hr.month', thisMonth, (v) => typeof v === 'string' && /^\d{4}-\d{2}$/.test(v))
  const [mine, setMine] = useState<Month | undefined>()
  const [all, setAll] = useState<Month[] | null>(null)

  const reload = () => {
    hr.loadSettings().then(setSettings, (e) => { setSettings(DEFAULT_SETTINGS); setError(String(e)) })
    hr.loadShifts().then(setShifts, (e) => { setShifts({}); setError(String(e)) })
    // Older rules (before leave balances) refuse hr/leave: the shop's default numbers are used until they are published.
    leaveRules.load().then(setRules, () => setRules(DEFAULT_RULES))
    // The same for the penalty rules: the starting list shows until the new rules are published.
    penaltyRules.load().then(setPenRules, () => setPenRules(structuredClone(DEFAULT_PENALTY_RULES)))
  }
  useEffect(reload, [])
  useEffect(() => { if (canFix || canDevice) hr.loadPeople().then(setPeople, () => setPeople([])) }, [canFix, canDevice])
  // My own month: one document. Everyone's month only for a manager, and only on the pages that show it.
  useEffect(() => hr.watchMine(thisMonth, setMine, (e) => setError(String(e))), [thisMonth])
  const wantAll = (canFix && section === 'today') || ((canFix || canMonthEnd) && section === 'report')
  const watchMonth = section === 'today' ? thisMonth : month
  useEffect(() => {
    if (!wantAll) return
    setAll(null)
    return hr.watchAll(watchMonth, setAll, (e) => setError(String(e)))
  }, [wantAll, watchMonth])

  const pending = all && settings && shifts && watchMonth === thisMonth ? leaveRequests(all, shifts, settings.grace).length : 0
  // Days-off requests: HR watches this year's (a handful of documents, for the badge); others only their own, on the Days off page.
  const leaves = useLeaves(manager, section === 'leave' || section === 'me', rules?.yearStart ?? null)
  const waitingLeaves = (leaves.all ?? []).filter((l) => l.state === 'pending').length
  if (!settings || !shifts || !rules || !penRules) return <div className="hr"><p className="muted">{t('Loading…')}</p></div>
  const side = sections.length > 3
  return (
    <div className={`hr${side ? ' hr-side' : ''}`}>
      {sections.length > 1 && <HrNav sections={sections} section={section} onPick={setSection} badges={{ today: pending, leave: waitingLeaves }} />}
      <div className="hr-main">
      {(error || leaves.error) && <p className="banner banner-bad hr-banner" dir="ltr">{/permission/i.test(error || leaves.error) ? t('Your role does not allow this. Make sure the latest rules are published in Firebase.') : error || leaves.error}</p>}
      {canQuickPen && <div className="hr-quick"><button className="btn btn-small btn-primary" onClick={() => setQuickPen({})}><Icon name="plus" size={16} />{t('Add penalty')}</button></div>}
      {quickPen && <QuickPenalty people={peopleOf(shifts, null, people)} first={quickPen.uid} rules={penRules} onClose={() => setQuickPen(null)} />}
      {section === 'me' && <MyAttendance settings={settings} person={shifts[myUid()]} mine={mine} leaves={leaves.mine} rules={rules} />}
      {section === 'today' && <TodayBoard settings={settings} shifts={shifts} months={all} people={people} manager={manager} onPen={canQuickPen ? (uid) => setQuickPen({ uid }) : undefined} />}
      {section === 'shifts' && <ShiftsBoard shifts={shifts} people={people} onSaved={(changed) => setShifts({ ...shifts, ...changed })} />}
      {section === 'report' && <Report settings={settings} shifts={shifts} months={all} month={month} setMonth={setMonth} people={people} manager={manager} canFix={canFix} canMonthEnd={canMonthEnd} penRules={penRules} />}
      {section === 'bonus' && <BonusBoard shifts={shifts} people={peopleOf(shifts, null, people)} grace={settings.grace} />}
      {section === 'kpis' && <KpiBoard people={peopleOf(shifts, null, people)} />}
      {section === 'leave' && <LeaveBoard manager={manager} canAsk={clocks} canRules={canRules} all={leaves.all} mine={leaves.mine} shifts={shifts} rules={rules} onRules={setRules} people={peopleOf(shifts, null, people)} onShiftsSaved={(changed) => setShifts({ ...shifts, ...changed })} />}
      {section === 'files' && <StaffFiles people={peopleOf(shifts, null, people)} all={leaves.all} shifts={shifts} grace={settings.grace} rules={rules} />}
      {section === 'rules' && <PenaltyRulesBoard rules={penRules} canEdit={canPenRules} canAuto={canAuto} people={peopleOf(shifts, null)} onSaved={setPenRules} />}
      {section === 'setup' && <Setup settings={settings} onSaved={setSettings} />}
      {section === 'device' && <DeviceBoard people={[...peopleOf(shifts, null), ...people.filter((p) => !shifts[p.uid])]} onStaff={(uid, name) => setShifts({ ...shifts, [uid]: { name, plans: [], dates: {}, noAccount: true } })} />}
      </div>
    </div>
  )
}

const NAV_GROUPS: { title: string; list: Section[] }[] = [
  { title: 'Me', list: ['me'] },
  { title: 'Team', list: ['today', 'leave', 'shifts', 'report', 'kpis', 'bonus', 'files'] },
  { title: 'Rules and setup', list: ['rules', 'setup', 'device'] },
]
const SECTION_ICON: Record<Section, string> = { me: 'clock', today: 'users', leave: 'calendar', shifts: 'rows', report: 'database', kpis: 'pulse', bonus: 'heart', files: 'user', rules: 'shield', setup: 'globe', device: 'server' }

/**
 * HR's pages. Three or fewer: one row of buttons. More (HR managers): a menu down the side on a wide screen,
 * and one drop-down on a phone, so the page starts with its content instead of rows of buttons.
 */
function HrNav({ sections, section, onPick, badges }: { sections: Section[]; section: Section; onPick: (s: Section) => void; badges: Partial<Record<Section, number>> }) {
  const desktop = useDesktop()
  const label = (s: Section) => t(SECTION_LABEL[s])
  if (sections.length <= 3) {
    return (
      <div className="sections hr-tabs" role="tablist" aria-label={t('HR')}>
        {sections.map((s) => <button key={s} role="tab" aria-selected={section === s} className={section === s ? 'on' : ''} onClick={() => onPick(s)}>{label(s)}{(badges[s] ?? 0) > 0 && <span className="hr-badge">{badges[s]}</span>}</button>)}
      </div>
    )
  }
  const groups = NAV_GROUPS.map((g) => ({ ...g, list: g.list.filter((s) => sections.includes(s)) })).filter((g) => g.list.length)
  const waiting = Object.values(badges).reduce((a: number, n) => a + (n ?? 0), 0)
  if (!desktop) {
    return (
      <div className="hr-pick-nav">
        <span className="hr-pick-icon"><Icon name={SECTION_ICON[section]} size={20} /></span>
        <select value={section} onChange={(e) => onPick(e.target.value as Section)} aria-label={t('HR page')}>
          {groups.map((g) => <optgroup key={g.title} label={t(g.title)}>{g.list.map((s) => <option key={s} value={s}>{label(s)}{badges[s] ? ` (${badges[s]})` : ''}</option>)}</optgroup>)}
        </select>
        <span className="hr-pick-caret" aria-hidden="true" />
        {waiting > 0 && <span className="hr-badge" title={t('Waiting for you')}>{waiting}</span>}
      </div>
    )
  }
  return (
    <nav className="hr-sidenav" aria-label={t('HR')}>
      {groups.map((g) => (
        <div key={g.title} className="hr-sidenav-group">
          <span className="hr-sidenav-title">{t(g.title)}</span>
          {g.list.map((s) => (
            <button key={s} className={section === s ? 'on' : ''} aria-current={section === s ? 'page' : undefined} onClick={() => onPick(s)}>
              <Icon name={SECTION_ICON[s]} size={18} /><span>{label(s)}</span>{(badges[s] ?? 0) > 0 && <span className="hr-badge">{badges[s]}</span>}
            </button>
          ))}
        </div>
      ))}
    </nav>
  )
}

function MyAttendance({ settings, person, mine, leaves, rules }: { settings: HrSettings; person?: Person; mine?: Month; leaves: Leave[] | null; rules: LeaveRules }) {
  const [now, setNow] = useState(Date.now())
  useEffect(() => { const id = setInterval(() => setNow(Date.now()), 20_000); return () => clearInterval(id) }, [])
  const today = cairoNow(new Date(now)).date
  const dd = today.slice(8, 10)
  const day = mine?.days[dd]
  const open = openDay(mine, today, person, now)
  const shift = shiftOn(person, today)
  const r = judgeDay(today, shift, day, settings.grace, now)
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState<PunchResult | null>(null)
  const [why, setWhy] = useState('')
  const month = judgeMonth(monthOf(today), person, mine, settings.grace, now)
  const doneToday = Boolean(day?.in && day.out) && !open

  async function punch() {
    setMsg(null)
    setBusy(true)
    const r = await punchNow(settings, open, today, person, why)
    setMsg(r)
    if (!r.bad) setWhy('')
    setBusy(false)
  }

  const hour = Number(cairoNow(new Date(now)).time.slice(0, 2))
  const hello = t(hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening')
  const first = myself().name.split(' ')[0]
  return (
    <div className="hr-me">
      <div className="hr-me-top">
        <section className="hr-clock">
          <div className="hr-clock-head">
            <b dir="auto">{first ? `${hello}, ${first}` : hello}</b>
            <span className="muted">{dayLabel(today)}</span>
          </div>
          <p className="hr-now" dir="ltr">{clock12(now)}</p>
          <p className="hr-shift">{shift ? <><span className="muted">{t('Shift')}</span> <b dir="ltr">{shiftText(shift)}</b></> : <span className="muted">{person ? t('Day off today') : t('No shift set for you yet')}</span>}</p>
          <div className="hr-state">
            <span className={`chip ${STATE_TONE[r.state]}`}>{t(STATE_LABEL[r.state])}</span>
            {day?.in && <span className="chip">{tn('In %t', { t: clock12(day.in) })}</span>}
            {day?.out && <span className="chip">{tn('Out %t', { t: clock12(day.out) })}</span>}
            {r.late > 0 && <span className="chip chip-bad">{tn('%m late', { m: hm(r.late) })}</span>}
            {r.early > 0 && <span className="chip chip-warn">{tn('Left %m early', { m: hm(r.early) })}</span>}
          </div>
          {doneToday ? (
            <p className="hr-done"><Icon name="check" size={18} />{t('You are done for today.')}</p>
          ) : (
            <button className={`hr-punch${open ? ' out' : ''}`} onClick={punch} disabled={busy}>
              <Icon name="clock" size={24} />
              {busy ? t('Checking your location…') : open ? t('Clock out') : t('Clock in')}
            </button>
          )}
          {msg && <p className={msg.bad ? 'banner banner-bad hr-msg' : 'banner hr-msg'}>{msg.text}</p>}
          {msg?.needWhy && open && <LeaveWhy why={why} setWhy={setWhy} busy={busy} onGo={punch} />}
          <div className="hr-clock-foot">
            <p>{t('Your location is checked when you tap, and only then. It must be inside the shop.')}</p>
            {(settings.inFrom || settings.inTo || settings.outFrom || settings.outTo) && (
              <p dir="auto">{[windowText(settings.inFrom, settings.inTo) && `${t('Clock in')} ${windowText(settings.inFrom, settings.inTo)}`, windowText(settings.outFrom, settings.outTo) && `${t('Clock out')} ${windowText(settings.outFrom, settings.outTo)}`].filter(Boolean).join(' · ')}</p>
            )}
          </div>
        </section>
        <MyDaysOff mine={leaves} rules={rules} person={person} />
        <MyBonuses person={person} mine={mine} grace={settings.grace} />
        {allowed('hr.mykpi') && <MyKpis />}
      </div>
      <Penalties list={mine?.pens ?? []} replies={mine?.replies} mine onReply={mine ? async (p, text) => {
        try { await hr.reply(mine.month, p.at, text); showToast(t(text.trim() ? 'Sent to HR.' : 'Reply taken back.')); return true } catch (e) { refused(e); return false }
      } : undefined} />
      <h3 className="hr-h">{tn('This month · %m', { m: monthLabel(monthOf(today)) })}</h3>
      <TotalsTiles totals={month.totals} />
      <MonthDays days={month.days} />
    </div>
  )
}

function Stat({ value, label, sub, tone = '' }: { value: string | number; label: string; sub?: string; tone?: 'good' | 'bad' | 'warn' | '' }) {
  return <div className={`hr-stat${tone ? ` ${tone}` : ''}`}><b>{value}</b><span>{label}</span>{sub && <small>{sub}</small>}</div>
}

function TotalsTiles({ totals }: { totals: Totals }) {
  return (
    <div className="hr-stats">
      <Stat value={hm(totals.workedMin)} label={t('Worked')} sub={tn('of %s in shifts', { s: hm(totals.shiftMin) })} tone="good" />
      <Stat value={hm(totals.missingMin)} label={t('Missing')} sub={totals.excusedMin ? tn('%e excused', { e: hm(totals.excusedMin) }) : t('late, early, absent')} tone={totals.missingMin ? 'bad' : ''} />
      <Stat value={totals.lateDays} label={t('Late days')} sub={hm(totals.lateMin)} tone={totals.lateDays ? 'bad' : ''} />
      <Stat value={totals.absent} label={t('Absent')} sub={tn('Left early %n×', { n: totals.earlyDays })} tone={totals.absent ? 'bad' : totals.earlyDays ? 'warn' : ''} />
      <Stat value={hm(totals.overtimeMin)} label={t('Overtime')} sub={tn('%n days', { n: totals.otDays })} tone={totals.overtimeMin ? 'good' : ''} />
    </div>
  )
}

/** A late or early chip: red when it counts, crossed out and green when it was excused. */
function MinChip({ raw, counted, label, tone }: { raw: number; counted: number; label: string; tone: string }) {
  if (!raw) return null
  return counted ? <span className={`chip ${tone}`}>{tn(label, { m: hm(raw) })}</span> : <span className="chip chip-good"><s>{tn(label, { m: hm(raw) })}</s> · {t('excused')}</span>
}

function MonthDays({ days, onFix, onExcuse }: { days: DayResult[]; onFix?: (r: DayResult) => void; onExcuse?: (r: DayResult) => void }) {
  const desktop = useDesktop()
  const list = [...days].reverse().filter((r) => r.state !== 'off' || r.day)
  if (!list.length) return <Empty icon="calendar" text={t('Nothing this month yet.')} />
  const canExcuse = (r: DayResult) => Boolean(onExcuse && (r.rawLate || r.rawEarly))
  const reason = (r: DayResult) => [r.day?.leaveWhy && tn('Their reason: %r', { r: r.day.leaveWhy }), r.day?.why, r.day?.note].filter(Boolean).join(' · ')
  if (desktop) {
    return (
      <div className="hr-week-wrap">
        <table className="hr-report hr-att">
          <thead><tr><th>{t('Day')}</th><th>{t('Shift')}</th><th>{t('In')}</th><th>{t('Out')}</th><th>{t('Worked')}</th><th>{t('Late')}</th><th>{t('Left early')}</th><th>{t('Missing')}</th><th>{t('Overtime')}</th><th>{t('Reason / note')}</th>{(onFix || onExcuse) && <th />}</tr></thead>
          <tbody>
            {list.map((r) => (
              <tr key={r.date} className={r.state === 'absent' ? 'absent' : ''}>
                <th>{dayLabel(r.date)}</th>
                <td className="muted" dir="ltr">{shiftText(r.shift)}</td>
                <td dir="ltr">{r.day?.in ? clock12(r.day.in) : r.state === 'absent' ? <span className="chip chip-bad">{t('Absent')}</span> : '—'}</td>
                <td dir="ltr">{r.auto && r.day?.out ? <span className="chip chip-warn">{clock12(r.day.out)} · {t('auto')}</span> : r.day?.out ? clock12(r.day.out) : r.state === 'noOut' ? <span className="chip chip-warn">{t('No clock-out')}</span> : r.state === 'working' ? <span className="chip chip-info">{t('Working')}</span> : '—'}</td>
                <td>{r.worked ? hm(r.worked) : '—'}</td>
                <td><MinChip raw={r.rawLate} counted={r.late} label="%m" tone="chip-bad" />{!r.rawLate && '—'}</td>
                <td><MinChip raw={r.rawEarly} counted={r.early} label="%m" tone="chip-warn" />{!r.rawEarly && '—'}</td>
                <td className={r.missing ? 'bad' : ''}>{r.missing ? hm(r.missing) : '—'}</td>
                <td className={r.overtime ? 'good' : ''}>{r.overtime ? `+${hm(r.overtime)}` : '—'}</td>
                <td className="hr-why" dir="auto">{r.day?.excused && <span className="chip chip-good">{t('Excused day')}</span>}{leavePending(r.day) && <span className="chip chip-warn">{t('Waiting for HR')}</span>}{r.day?.leaveNo && <span className="chip chip-bad">{t('Early leave declined')}</span>} {reason(r)}{r.day?.fixBy && <small className="muted"> · {tn('fixed by %n', { n: r.day.fixBy })}</small>}</td>
                {(onFix || onExcuse) && (
                  <td><div className="hr-acts">
                    {canExcuse(r) && <button className="btn btn-small" onClick={() => onExcuse!(r)}>{t('Excuse')}</button>}
                    {onFix && <button className="btn btn-small btn-ghost" onClick={() => onFix(r)}><Icon name="edit" size={16} />{t('Fix')}</button>}
                  </div></td>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    )
  }
  return (
    <div className="hr-days">
      {list.map((r) => (
        <div key={r.date} className="hr-day">
          <span className="hr-day-date">{dayLabel(r.date)}</span>
          <span className="hr-day-shift muted" dir="ltr">{shiftText(r.shift)}</span>
          <span className="hr-day-times" dir="ltr">{r.day?.in ? clock12(r.day.in) : '—'} → {r.day?.out ? clock12(r.day.out) : '—'}{r.worked ? <small className="muted"> · {hm(r.worked)}</small> : null}</span>
          <span className="hr-day-chips">
            {r.state !== 'done' && <span className={`chip ${STATE_TONE[r.state]}`}>{t(STATE_LABEL[r.state])}</span>}
            <MinChip raw={r.rawLate} counted={r.late} label="%m late" tone="chip-bad" />
            <MinChip raw={r.rawEarly} counted={r.early} label="%m early" tone="chip-warn" />
            {r.overtime > 0 && <span className="chip chip-good">{tn('+%m overtime', { m: hm(r.overtime) })}</span>}
            {r.day?.excused && <span className="chip chip-good">{t('Excused day')}</span>}
            {leavePending(r.day) && <span className="chip chip-warn">{t('Waiting for HR')}</span>}
            {r.day?.leaveNo && <span className="chip chip-bad">{t('Early leave declined')}</span>}
            {r.auto && r.day?.out && <span className="chip chip-warn">{tn('Auto clock-out %t', { t: clock12(r.day.out) })}</span>}
            {r.day?.fixBy && <span className="chip">{t('Fixed by hand')}</span>}
          </span>
          {reason(r) && <span className="hr-day-why" dir="auto">{reason(r)}</span>}
          {(onFix || onExcuse) && (
            <span className="hr-day-acts">
              {canExcuse(r) && <button className="btn btn-small" onClick={() => onExcuse!(r)}>{t('Excuse')}</button>}
              {onFix && <button className="btn btn-small btn-ghost" onClick={() => onFix(r)}><Icon name="edit" size={16} />{t('Fix')}</button>}
            </span>
          )}
        </div>
      ))}
    </div>
  )
}

/** Excuse a late arrival or an early leave, with the reason. It then stops counting, and the reason stays in the table. */
function ExcuseDay({ uid, name, r, onClose }: { uid: string; name: string; r: DayResult; onClose: () => void }) {
  const [late, setLate] = useState(r.rawLate > 0)
  const [early, setEarly] = useState(r.rawEarly > 0)
  const [why, setWhy] = useState(r.day?.why ?? r.day?.leaveWhy ?? '')
  const [busy, setBusy] = useState(false)
  async function save(excuse: boolean) {
    if (excuse && !why.trim()) return showToast(t('Type the reason.'))
    setBusy(true)
    try {
      const fix = excuse ? { exLate: late && r.rawLate > 0, exEarly: early && r.rawEarly > 0, why } : { exLate: false, exEarly: false, why: '' }
      await hr.fixDay(uid, r.date, fix.exEarly ? { ...fix, leaveNo: false } : fix)
      track('hr', 'hr.fixed', { what: name, note: `${r.date}: ${excuse ? `excused ${[fix.exLate && `${hm(r.rawLate)} late`, fix.exEarly && `${hm(r.rawEarly)} early`].filter(Boolean).join(' + ')} · ${why.trim()}` : 'excuse taken back'}`, ref: uid })
      onClose()
    } catch (e) { refused(e) }
    setBusy(false)
  }
  const had = Boolean(r.day?.exLate || r.day?.exEarly)
  return (
    <Sheet title={`${t('Excuse')} · ${name} · ${dayLabel(r.date)}`} onClose={onClose} footer={<>
      {had && <button className="btn btn-ghost" disabled={busy} onClick={() => save(false)}>{t('Take the excuse back')}</button>}
      <button className="btn btn-primary" disabled={busy} onClick={() => save(true)}>{t('Excuse')}</button>
    </>}>
      <div className="form">
        <p className="hint" dir="ltr">{t('Shift')}: {shiftText(r.shift)} · {r.day?.in ? clock12(r.day.in) : '—'} → {r.day?.out ? clock12(r.day.out) : '—'}</p>
        {r.day?.leaveWhy && <p className="banner" dir="auto">{tn('Their reason: %r', { r: r.day.leaveWhy })}</p>}
        {r.rawLate > 0 && <label className="check"><input type="checkbox" checked={late} onChange={(e) => setLate(e.target.checked)} /><span>{tn('Excuse coming %m late', { m: hm(r.rawLate) })}</span></label>}
        {r.rawEarly > 0 && <label className="check"><input type="checkbox" checked={early} onChange={(e) => setEarly(e.target.checked)} /><span>{tn('Excuse leaving %m early', { m: hm(r.rawEarly) })}</span></label>}
        <label><span>{t('Reason (they see it)')}</span><input value={why} onChange={(e) => setWhy(e.target.value)} maxLength={500} placeholder={t('For example: family emergency, asked by the manager')} autoFocus /></label>
        <p className="hint">{t('Excused minutes stop counting as late, early or missing. The reason stays next to the day.')}</p>
      </div>
    </Sheet>
  )
}

/**
 * A month's penalties and warnings. They are recorded during the month and taken off the salary at its end.
 * Automatic ones are marked. Each person can reply to their own (the labour law asks that they are heard);
 * HR sees the reply here and keeps the penalty or takes it back.
 */
function Penalties({ list, replies, onRemove, onReply, mine }: { list: Month['pens']; replies?: Month['replies']; onRemove?: (i: number) => void; onReply?: (p: Penalty, text: string) => Promise<boolean>; mine?: boolean }) {
  const [replying, setReplying] = useState<Penalty | null>(null)
  if (!list.length && !onRemove) return null
  return (
    <section className="hr-pens">
      <div className="hr-bar"><h3>{t('Penalties and warnings')}</h3>{mine && <small className="muted">{t('Taken off at the end of the month')}</small>}</div>
      {!list.length ? <p className="muted small">{t('None this month.')}</p> : list.map((p, i) => {
        const reply = replies?.[String(p.at)]
        return (
          <div key={`${p.at}-${i}`} className={`hr-pen${p.warn ? ' warn' : ''}`}>
            <b dir="auto">{penText(p)}</b>
            <span dir="auto">{penReason(p) || '—'}{p.auto && <span className="chip hr-pen-auto"><Icon name="clock" size={12} />{t('Automatic')}</span>}</span>
            <small className="muted">{[dayLabel(p.date), timeText(p), p.auto ? '' : p.byName].filter(Boolean).join(' · ')}</small>
            {reply && <p className="hr-pen-reply" dir="auto"><b>{t(mine ? 'Your reply' : 'Their reply')}:</b> {reply.text}</p>}
            {onReply && <button className="btn btn-small btn-ghost hr-pen-reply-btn" onClick={() => setReplying(p)}>{t(reply ? 'Change reply' : 'Reply')}</button>}
            {onRemove && <button className="icon-btn" onClick={() => onRemove(i)} aria-label={t('Take back')} title={t('Take back')}><Icon name="trash" size={18} /></button>}
          </div>
        )
      })}
      {replying && onReply && <ReplyToPenalty p={replying} had={replies?.[String(replying.at)]?.text ?? ''} onSend={onReply} onClose={() => setReplying(null)} />}
    </section>
  )
}

/** "Late up to 15 minutes · 12 min": the rule's name in the app's language for the automatic ones. */
function penReason(p: Penalty): string {
  if (!p.auto) return p.reason
  const [name, ...rest] = p.reason.split(' · ')
  return [t(name), ...rest.map((x) => x.replace(/^(\d+) min$/, (_, n) => tn('%n min', { n: Number(n) })))].join(' · ')
}

function ReplyToPenalty({ p, had, onSend, onClose }: { p: Penalty; had: string; onSend: (p: Penalty, text: string) => Promise<boolean>; onClose: () => void }) {
  const [text, setText] = useState(had)
  const [busy, setBusy] = useState(false)
  async function send(v: string) {
    setBusy(true)
    if (await onSend(p, v)) onClose()
    setBusy(false)
  }
  return (
    <Sheet title={t('Reply to the penalty')} onClose={onClose} footer={<>
      {had && <button className="btn btn-ghost" disabled={busy} onClick={() => send('')}>{t('Take the reply back')}</button>}
      <button className="btn btn-primary" disabled={busy || !text.trim()} onClick={() => send(text)}>{t('Send to HR')}</button>
    </>}>
      <div className="form">
        <p className="banner" dir="auto"><b>{penText(p)}</b> · {penReason(p)} · {dayLabel(p.date)}</p>
        <label><span>{t('Your reply')}</span><textarea rows={4} dir="auto" value={text} maxLength={500} onChange={(e) => setText(e.target.value)} placeholder={t('For example: I was at the bank for the shop; the manager knew.')} autoFocus /></label>
        <p className="hint">{t('HR reads your reply, then keeps the penalty or takes it back.')}</p>
      </div>
    </Sheet>
  )
}

// ---------- Today, for the manager ----------

function peopleOf(shifts: Shifts, months: Month[] | null, extra: { uid: string; name: string }[] = []) {
  const names = new Map<string, string>()
  for (const [uid, p] of Object.entries(shifts)) names.set(uid, p.name)
  for (const m of months ?? []) if (!names.has(m.uid)) names.set(m.uid, extra.find((x) => x.uid === m.uid)?.name ?? m.uid)
  return [...names.entries()].map(([uid, name]) => ({ uid, name })).sort((a, b) => a.name.localeCompare(b.name))
}

function TodayBoard({ settings, shifts, months, people, manager, onPen }: { settings: HrSettings; shifts: Shifts; months: Month[] | null; people: { uid: string; name: string }[]; manager: boolean; onPen?: (uid: string) => void }) {
  const today = cairoNow().date
  const dd = today.slice(8, 10)
  const [fixing, setFixing] = useState<{ uid?: string } | null>(null)
  if (!months) return <p className="muted">{t('Loading…')}</p>
  const rows = peopleOf(shifts, months).map((p) => {
    const m = months.find((x) => x.uid === p.uid)
    return { ...p, m, r: judgeDay(today, shiftOn(shifts[p.uid], today), m?.days[dd], settings.grace) }
  })
  const count = (f: (s: DayState) => boolean) => rows.filter((x) => f(x.r.state)).length
  const order: DayState[] = ['working', 'notIn', 'absent', 'noOut', 'done', 'extra', 'upcoming', 'off']
  rows.sort((a, b) => order.indexOf(a.r.state) - order.indexOf(b.r.state))
  if (!rows.length) return <Empty icon="users" text={t('Nobody has shifts yet. Open Shifts to add your team.')} />
  return (
    <>
      {manager && <LeaveRequests list={leaveRequests(months, shifts, settings.grace)} />}
      <div className="hr-week-nav"><button className="btn btn-small hr-add-punch" onClick={() => setFixing({})}><Icon name="edit" size={16} />{t('Add or fix a clock-in')}</button></div>
      {fixing && <AddPunch people={peopleOf(shifts, months, people)} shifts={shifts} first={fixing.uid} onClose={() => setFixing(null)} />}
      <div className="hr-stats hr-stats-4">
        <Stat value={count((s) => s === 'working')} label={t('In the shop now')} tone="good" />
        <Stat value={rows.filter((x) => x.r.late).length} label={t('Came late today')} tone={rows.some((x) => x.r.late) ? 'bad' : ''} />
        <Stat value={count((s) => s === 'notIn')} label={t('Not in yet')} tone={count((s) => s === 'notIn') ? 'warn' : ''} />
        <Stat value={count((s) => s === 'absent')} label={t('Absent')} tone={count((s) => s === 'absent') ? 'bad' : ''} />
      </div>
      <div className="hr-list">
        {rows.map(({ uid, name, m, r }) => {
          const p = r.day?.inP
          const devices = devicesOf(m).size
          return (
            <div key={uid} className="hr-person">
              <Avatar uid={uid} name={name} size={40} />
              <div className="hr-person-main">
                <b dir="auto">{name}</b>
                <span className="muted small" dir="ltr">{shiftText(r.shift)}</span>
              </div>
              <div className="hr-person-times" dir="ltr">
                <span>{r.day?.in ? clock12(r.day.in) : '—'}</span>
                <span className="muted">→</span>
                <span>{r.day?.out ? clock12(r.day.out) : '—'}</span>
              </div>
              <div className="hr-day-chips">
                <span className={`chip ${STATE_TONE[r.state]}`}>{t(STATE_LABEL[r.state])}</span>
                {r.late > 0 && <span className="chip chip-bad">{tn('%m late', { m: hm(r.late) })}</span>}
                {r.early > 0 && <span className="chip chip-warn">{tn('%m early', { m: hm(r.early) })}</span>}
                {p && fromDevice(p) && <span className="chip chip-info" title={t('Clocked in on the attendance machine')}>{t('Face device')}</span>}
                {p && !fromDevice(p) && <a className="chip chip-info" href={mapLink(p.lat, p.lng)} target="_blank" rel="noreferrer" title={t('Where they clocked in')}>{settings.places[p.place]?.name ?? '?'} ±{p.acc} m</a>}
                {devices > 1 && <span className="chip chip-warn" title={t('Clocked in from more than one phone this month. Worth a look.')}>{tn('%n phones', { n: devices })}</span>}
                {(r.state === 'notIn' || r.state === 'absent' || r.state === 'noOut' || r.state === 'working' || r.state === 'done' || r.state === 'extra') && <button className="btn btn-small btn-ghost" onClick={() => setFixing({ uid })}><Icon name="edit" size={16} />{t('Fix')}</button>}
                {onPen && <button className="btn btn-small btn-ghost" onClick={() => onPen(uid)}><Icon name="shield" size={16} />{t('Penalty')}</button>}
              </div>
            </div>
          )
        })}
      </div>
    </>
  )
}

/** Early leaves waiting for HR: accept (it counts nothing) or decline (it counts, with a penalty for the rest of the shift if HR wants). */
function LeaveRequests({ list }: { list: { uid: string; name: string; date: string; r: DayResult }[] }) {
  const [busy, setBusy] = useState('')
  const [declining, setDeclining] = useState<{ uid: string; name: string; date: string; r: DayResult } | null>(null)
  if (!list.length) return null
  async function accept(x: (typeof list)[number]) {
    setBusy(x.uid + x.date)
    try {
      await hr.fixDay(x.uid, x.date, { exEarly: true, leaveNo: false, why: x.r.day?.leaveWhy ?? '' })
      track('hr', 'hr.fixed', { what: x.name, note: `${x.date}: early leave accepted (${hm(x.r.rawEarly)}) · ${x.r.day?.leaveWhy ?? ''}`, ref: x.uid })
    } catch (e) { refused(e) }
    setBusy('')
  }
  return (
    <section className="hr-requests">
      <h3>{tn('Early leave requests (%n)', { n: list.length })}</h3>
      {list.map((x) => (
        <div key={x.uid + x.date} className="hr-request">
          <Avatar uid={x.uid} name={x.name} size={36} />
          <div className="hr-person-main">
            <b dir="auto">{x.name}</b>
            <span className="muted small" dir="auto">{dayLabel(x.date)} · {tn('left %m early', { m: hm(x.r.rawEarly) })} · <span dir="ltr">{x.r.day?.out ? clock12(x.r.day.out) : '—'} / {shiftText(x.r.shift)}</span></span>
            <span className="hr-day-why" dir="auto">“{x.r.day?.leaveWhy}”</span>
          </div>
          <div className="hr-day-acts">
            <button className="btn btn-small btn-ghost" disabled={busy === x.uid + x.date} onClick={() => setDeclining(x)}>{t('Decline')}</button>
            <button className="btn btn-small btn-primary" disabled={busy === x.uid + x.date} onClick={() => accept(x)}>{t('Accept')}</button>
          </div>
        </div>
      ))}
      {declining && <DeclineLeave x={declining} onClose={() => setDeclining(null)} />}
    </section>
  )
}

function DeclineLeave({ x, onClose }: { x: { uid: string; name: string; date: string; r: DayResult }; onClose: () => void }) {
  const hours = Math.max(0.25, Math.round((x.r.rawEarly / 60) * 4) / 4)
  const [pen, setPen] = useState(true)
  const [amount, setAmount] = useState(String(hours))
  const [busy, setBusy] = useState(false)
  async function go() {
    setBusy(true)
    try {
      await hr.fixDay(x.uid, x.date, { leaveNo: true, exEarly: false })
      const n = Number(amount)
      if (pen && n > 0) await hr.addPenalty(x.uid, monthOf(x.date), { amount: n, unit: 'hours', date: x.date, reason: tn('Left %m early, not accepted: %r', { m: hm(x.r.rawEarly), r: x.r.day?.leaveWhy ?? '' }) })
      track('hr', 'hr.fixed', { what: x.name, note: `${x.date}: early leave declined (${hm(x.r.rawEarly)})${pen && n > 0 ? ` · penalty ${n} hours` : ''}`, ref: x.uid })
      onClose()
    } catch (e) { refused(e) }
    setBusy(false)
  }
  return (
    <Sheet title={`${t('Decline')} · ${x.name} · ${dayLabel(x.date)}`} onClose={onClose} footer={<button className="btn btn-primary" disabled={busy} onClick={go}>{t('Decline')}</button>}>
      <div className="form">
        <p className="hint" dir="auto">{tn('They left %m before the end of their shift. Declined, those minutes count as missing.', { m: hm(x.r.rawEarly) })}</p>
        <p className="banner" dir="auto">{tn('Their reason: %r', { r: x.r.day?.leaveWhy ?? '' })}</p>
        <label className="check"><input type="checkbox" checked={pen} onChange={(e) => setPen(e.target.checked)} /><span>{t('Also give a penalty for the rest of the shift')}</span></label>
        {pen && <label><span>{t('Penalty (hours)')}</span><input type="number" min="0" step="0.25" inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} /></label>}
      </div>
    </Sheet>
  )
}

// ---------- Shifts ----------

const offText = (off: number[]) => (off.length ? tn('%d off', { d: off.map((d) => t(DAY_NAMES[d])).join(', ') }) : t('No day off'))

function ShiftsBoard({ shifts, people, onSaved }: { shifts: Shifts; people: { uid: string; name: string }[]; onSaved: (all: Shifts) => void }) {
  const today = cairoNow().date
  // The week starts on Saturday.
  const [start, setStart] = useKept('hr.shifts.week', addDays(today, -((weekdayOf(today) + 1) % 7)), (v) => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v))
  const dates = Array.from({ length: 7 }, (_, i) => addDays(start, i))
  const [editing, setEditing] = useState<{ uid: string; name: string } | null>(null)
  const [adding, setAdding] = useState('')
  const [templates, setTemplates] = useState<Template[] | null>(null)
  const [tpEdit, setTpEdit] = useState<Template | null>(null)
  const [giving, setGiving] = useState<string | null>(null)
  const [offFor, setOffFor] = useState<{ uid: string; name: string } | null | 'pick'>(null)
  useEffect(() => { hr.loadTemplates().then(setTemplates, () => setTemplates([])) }, [])
  const list = Object.entries(shifts).map(([uid, p]) => ({ uid, name: p.name, p })).sort((a, b) => a.name.localeCompare(b.name))
  const others = people.filter((x) => !shifts[x.uid])
  const everyone = [...list.map(({ uid, name }) => ({ uid, name })), ...others].sort((a, b) => a.name.localeCompare(b.name))
  return (
    <>
      <div className="hr-templates">
        <h3>{t('Shift templates')}</h3>
        <div className="hr-tp-list">
          {templates === null ? <span className="muted">{t('Loading…')}</span> : templates.map((tp) => (
            <div key={tp.id} className="hr-tp">
              <button className="hr-tp-main" onClick={() => setGiving(tp.id)}>
                <b dir="auto">{tp.name}</b>
                <span dir="ltr">{h12(tp.s)} – {h12(tp.e)}</span>
              </button>
              <button className="icon-btn" onClick={() => setTpEdit(tp)} aria-label={t('Edit')}><Icon name="edit" size={16} /></button>
            </div>
          ))}
          {templates && templates.length < 20 && <button className="btn btn-small" onClick={() => setTpEdit({ id: '', name: '', s: '12:00', e: '20:00' })}><Icon name="plus" size={16} />{t('New template')}</button>}
        </div>
        {templates && templates.length > 0 && <p className="hint">{t('Tap a template to give it to people. Each person keeps their own days off.')}</p>}
      </div>
      <div className="hr-week-nav">
        <button className="icon-btn" onClick={() => setStart(addDays(start, -7))} aria-label={t('Previous week')}><Icon name="left" /></button>
        <b>{dayLabel(dates[0])} – {dayLabel(dates[6])}</b>
        <button className="icon-btn" onClick={() => setStart(addDays(start, 7))} aria-label={t('Next week')}><Icon name="right" /></button>
        <button className="btn btn-small" onClick={() => setOffFor('pick')} disabled={!everyone.length}><Icon name="calendar" size={16} />{t('Days off')}</button>
        <AddStaff onAdded={(uid, name) => { onSaved({ [uid]: { name, plans: [], dates: {}, noAccount: true } }); setEditing({ uid, name }) }} />
        {others.length > 0 && (
          <select className="hr-add" value={adding} onChange={(e) => { const x = others.find((o) => o.uid === e.target.value); if (x) setEditing(x); setAdding('') }}>
            <option value="">{t('+ Add a person')}</option>
            {others.map((o) => <option key={o.uid} value={o.uid}>{o.name}</option>)}
          </select>
        )}
      </div>
      {list.length === 0 ? <Empty icon="calendar" text={t('Nobody has shifts yet. Make a template and give it to people, or add a person.')} /> : (
        <div className="hr-week-wrap">
          <table className="hr-week">
            <thead>
              <tr><th />{dates.map((d) => <th key={d} className={d === today ? 'today' : ''}>{dayLabel(d)}</th>)}</tr>
            </thead>
            <tbody>
              {list.map(({ uid, name, p }) => {
                const tp = templates ? templateOf(p, templates, dates[0] < today ? today : dates[0]) : undefined
                return (
                  <tr key={uid} onClick={() => setEditing({ uid, name })}>
                    <th><span className="hr-who"><Avatar uid={uid} name={name} size={28} /><span><span dir="auto">{name}</span>{tp && <small className="hr-tp-tag" dir="auto">{tp.name}</small>}</span></span></th>
                    {dates.map((d) => {
                      const s = shiftOn(p, d)
                      return <td key={d} className={`${s ? '' : 'off'}${d in p.dates ? ' changed' : ''}${d === today ? ' today' : ''}`} dir="ltr">{s ? <>{h12(s.s)}<br />{h12(s.e)}</> : t('Off')}</td>
                    })}
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}
      <p className="hint">{t('Tap a person to change their week or one day. A dotted cell is a one-day change.')}</p>
      {editing && <ShiftEditor templates={templates ?? []} uid={editing.uid} person={shifts[editing.uid] ?? { name: editing.name, plans: [], dates: {} }} onClose={() => setEditing(null)} onSaved={(p) => { onSaved({ [editing.uid]: p }); setEditing(null) }} />}
      {offFor && <DaysOff everyone={everyone} shifts={shifts} first={offFor === 'pick' ? undefined : offFor.uid} onClose={() => setOffFor(null)} onSaved={onSaved} />}
      {tpEdit && templates && <TemplateEditor tp={tpEdit} list={templates} onClose={() => setTpEdit(null)} onSaved={(l) => { setTemplates(l); setTpEdit(null) }} />}
      {giving && templates?.find((x) => x.id === giving) && (
        <GiveShift tp={templates.find((x) => x.id === giving)!} shifts={shifts} everyone={everyone} onClose={() => setGiving(null)} onSaved={(changed) => { onSaved(changed); setGiving(null) }} />
      )}
    </>
  )
}

/** Days off, apart from the hours: each person's weekly days off, and single days off HR gives. */
function DaysOff({ everyone, shifts, first, onClose, onSaved }: { everyone: { uid: string; name: string }[]; shifts: Shifts; first?: string; onClose: () => void; onSaved: (changed: Shifts) => void }) {
  const today = cairoNow().date
  const [uid, setUid] = useState(first ?? everyone[0]?.uid ?? '')
  const name = everyone.find((x) => x.uid === uid)?.name ?? shifts[uid]?.name ?? ''
  const person: Person = shifts[uid] ?? { name, plans: [], dates: {} }
  const [weekFrom, setWeekFrom] = useState(today)
  const [off, setOff] = useState<number[]>(() => (shifts[uid] ? weeklyOff(shifts[uid], today) : [5]))
  const [day, setDay] = useState({ from: addDays(today, 1), to: '' })
  const [busy, setBusy] = useState(false)
  useEffect(() => { setOff(shifts[uid] ? weeklyOff(shifts[uid], weekFrom) : [5]) }, [uid, weekFrom, shifts])
  async function save(next: Person, note: string) {
    setBusy(true)
    try {
      await hr.savePerson(uid, next)
      track('hr', 'hr.shifts', { what: name, note, ref: uid })
      onSaved({ [uid]: next })
      showToast(t('Saved.'))
    } catch (e) { refused(e) }
    setBusy(false)
  }
  function giveDays() {
    const to = day.to && day.to >= day.from ? day.to : day.from
    let p = person
    let n = 0
    for (let d = day.from; d <= to && n < 62; d = addDays(d, 1), n++) p = withDate(p, d, null)
    save(p, `day off ${day.from}${to !== day.from ? ` → ${to}` : ''}`)
  }
  const singles = Object.entries(person.dates).filter(([d, x]) => x === null && d >= today).map(([d]) => d).sort()
  return (
    <Sheet title={t('Days off')} onClose={onClose}>
      <div className="form">
        <label><span>{t('Person')}</span>
          <select value={uid} onChange={(e) => setUid(e.target.value)}>{everyone.map((x) => <option key={x.uid} value={x.uid}>{x.name}</option>)}</select>
        </label>
        <section className="hr-off-box">
          <h3>{t('Weekly days off')}</h3>
          <div className="hr-off-days">
            {WEEK.map((d) => (
              <label key={d} className={`hr-off-day${off.includes(d) ? ' on' : ''}`}>
                <input type="checkbox" checked={off.includes(d)} onChange={(e) => setOff(e.target.checked ? [...off, d].sort() : off.filter((o) => o !== d))} />
                {t(DAY_NAMES[d])}
              </label>
            ))}
          </div>
          <div className="hr-one">
            <label><span>{t('Starting from')}</span><input type="date" value={weekFrom} onChange={(e) => setWeekFrom(e.target.value)} /></label>
          </div>
          <p className="hint">{shifts[uid] ? t('Their hours stay as they are. Only these days become days off.') : t('They have no shifts yet. Give them a template first, or they get 11:00 – 19:00.')}</p>
          <button className="btn btn-primary" disabled={busy || !uid} onClick={() => save(withWeeklyOff(person, weekFrom, off), `weekly days off from ${weekFrom}: ${off.map((d) => DAY_NAMES[d]).join(', ') || 'none'}`)}>{t('Save weekly days off')}</button>
        </section>
        <section className="hr-off-box">
          <h3>{t('A day off (or a few)')}</h3>
          <div className="hr-one">
            <label><span>{t('From')}</span><input type="date" value={day.from} onChange={(e) => setDay({ ...day, from: e.target.value })} /></label>
            <label><span>{t('To (optional)')}</span><input type="date" value={day.to} min={day.from} onChange={(e) => setDay({ ...day, to: e.target.value })} /></label>
          </div>
          <button className="btn" disabled={busy || !uid || !day.from} onClick={giveDays}>{t('Give the day off')}</button>
          {singles.length > 0 && (
            <div className="hr-list">
              {singles.map((d) => (
                <div key={d} className="hr-change">
                  <span>{dayLabel(d)}</span>
                  <button className="btn btn-small btn-ghost" disabled={busy} onClick={() => save(withDate(person, d, undefined), `day off taken back ${d}`)}>{t('Remove')}</button>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </Sheet>
  )
}

function TemplateEditor({ tp, list, onClose, onSaved }: { tp: Template; list: Template[]; onClose: () => void; onSaved: (l: Template[]) => void }) {
  const [x, setX] = useState(tp)
  const [busy, setBusy] = useState(false)
  async function save(next: Template[], note: string) {
    setBusy(true)
    try {
      await hr.saveTemplates(next)
      track('hr', 'hr.shifts', { what: t('Shift templates'), note })
      onSaved(next)
    } catch (e) { refused(e) }
    setBusy(false)
  }
  function ok() {
    if (!x.name.trim()) return showToast(t('Type a name.'))
    if (!x.s || !x.e || x.s === x.e) return showToast(t('Set the start and the end.'))
    const item = { ...x, name: x.name.trim(), id: x.id || Math.random().toString(36).slice(2, 10) }
    save(x.id ? list.map((o) => (o.id === x.id ? item : o)) : [...list, item], `${item.name} ${item.s}–${item.e}`)
  }
  return (
    <Sheet title={x.id ? t('Edit template') : t('New template')} onClose={onClose} footer={<>
      {x.id && <button className="btn btn-ghost" disabled={busy} onClick={() => confirm(t('Delete this template? People keep the shifts they already have.')) && save(list.filter((o) => o.id !== x.id), `deleted ${x.name}`)}>{t('Delete')}</button>}
      <button className="btn btn-primary" disabled={busy} onClick={ok}>{t('Save')}</button>
    </>}>
      <div className="form">
        <label><span>{t('Name')}</span><input value={x.name} maxLength={60} onChange={(e) => setX({ ...x, name: e.target.value })} placeholder={t('For example: Morning')} autoFocus /></label>
        <div className="hr-one">
          <label><span>{t('Starts')}</span><input type="time" value={x.s} onChange={(e) => setX({ ...x, s: e.target.value })} /></label>
          <label><span>{t('Ends')}</span><input type="time" value={x.e} onChange={(e) => setX({ ...x, e: e.target.value })} /></label>
        </div>
        <p className="hint">{t('An end before the start ends the next day (a night shift).')}</p>
      </div>
    </Sheet>
  )
}

/** Gives one template to several people from a date on. Their weeks before that date stay as they were. */
function GiveShift({ tp, shifts, everyone, onClose, onSaved }: { tp: Template; shifts: Shifts; everyone: { uid: string; name: string }[]; onClose: () => void; onSaved: (changed: Shifts) => void }) {
  const today = cairoNow().date
  const [from, setFrom] = useState(today)
  const [picked, setPicked] = useState<string[]>([])
  const [busy, setBusy] = useState(false)
  async function save() {
    if (!picked.length) return showToast(t('Pick at least one person.'))
    setBusy(true)
    try {
      const changed: Shifts = Object.fromEntries(picked.map((uid) => {
        const p = shifts[uid] ?? { name: everyone.find((x) => x.uid === uid)?.name ?? '', plans: [], dates: {} }
        return [uid, giveTemplate(p, tp, from)]
      }))
      await hr.savePeople(changed)
      track('hr', 'hr.shifts', { what: tp.name, note: `${tp.s}–${tp.e} from ${from}: ${picked.map((uid) => changed[uid].name).join(', ')}` })
      onSaved(changed)
    } catch (e) { refused(e) }
    setBusy(false)
  }
  return (
    <Sheet title={tn('Give %n', { n: tp.name })} onClose={onClose} footer={<button className="btn btn-primary" disabled={busy || !picked.length} onClick={save}>{tn('Give to %n people', { n: picked.length })}</button>}>
      <div className="form">
        <p className="hint" dir="ltr">{h12(tp.s)} – {h12(tp.e)}</p>
        <label><span>{t('Starting from')}</span><input type="date" value={from} onChange={(e) => setFrom(e.target.value)} /></label>
        <div className="hr-pick-head">
          <span className="label">{t('People')}</span>
          <button className="btn btn-small btn-ghost" onClick={() => setPicked(picked.length === everyone.length ? [] : everyone.map((x) => x.uid))}>{picked.length === everyone.length ? t('Clear') : t('Pick everyone')}</button>
        </div>
        <div className="hr-pick">
          {everyone.map((x) => (
            <label key={x.uid} className="hr-pick-row">
              <input type="checkbox" checked={picked.includes(x.uid)} onChange={(e) => setPicked(e.target.checked ? [...picked, x.uid] : picked.filter((u) => u !== x.uid))} />
              <Avatar uid={x.uid} name={x.name} size={28} />
              <span dir="auto">{x.name}</span>
              <small className="muted">{shifts[x.uid] ? offText(weeklyOff(shifts[x.uid], from)) : t('New · Friday off')}</small>
            </label>
          ))}
        </div>
        <p className="hint">{t('Everyone keeps their own weekly days off. Days before the start date keep their old shifts.')}</p>
      </div>
    </Sheet>
  )
}

/** The choice a shift is: a day off, one of the templates, or hours typed by hand. */
function ShiftPick({ value, templates, custom, onChange, label }: { value: Shift; templates: Template[]; custom: boolean; onChange: (v: Shift, custom: boolean) => void; label: string }) {
  const tp = value && !custom ? templates.find((x) => x.s === value.s && x.e === value.e) : undefined
  const key = !value ? 'off' : tp ? tp.id : 'custom'
  return (
    <span className="hr-pick-shift">
      <select value={key} aria-label={label} onChange={(e) => {
        const v = e.target.value
        if (v === 'off') return onChange(null, false)
        if (v === 'custom') return onChange(value ?? { s: '11:00', e: '19:00' }, true)
        const x = templates.find((o) => o.id === v)
        if (x) onChange({ s: x.s, e: x.e }, false)
      }}>
        <option value="off">{t('Day off')}</option>
        {templates.map((x) => <option key={x.id} value={x.id}>{x.name} · {h12(x.s)} – {h12(x.e)}</option>)}
        <option value="custom">{t('Other hours…')}</option>
      </select>
      {value && key === 'custom' && (
        <span className="hr-times">
          <input type="time" value={value.s} onChange={(e) => onChange({ ...value, s: e.target.value }, true)} aria-label={t('Starts')} />
          <span>–</span>
          <input type="time" value={value.e} onChange={(e) => onChange({ ...value, e: e.target.value }, true)} aria-label={t('Ends')} />
        </span>
      )}
    </span>
  )
}

function ShiftEditor({ uid, person, templates, onClose, onSaved }: { uid: string; person: Person; templates: Template[]; onClose: () => void; onSaved: (p: Person) => void }) {
  const today = cairoNow().date
  const current = Object.fromEntries([0, 1, 2, 3, 4, 5, 6].map((d) => [String(d), shiftOn({ ...person, dates: {} }, addDays(today, (d - weekdayOf(today) + 7) % 7))]))
  const [days, setDays] = useState<Record<string, Shift>>(() => (person.plans.length ? current : Object.fromEntries([0, 1, 2, 3, 4, 5, 6].map((d) => [String(d), d === 5 ? null : { s: '11:00', e: '19:00' }]))))
  const [from, setFrom] = useState(today)
  const [oneDate, setOneDate] = useState(addDays(today, 1))
  const [oneOff, setOneOff] = useState(true)
  const [one, setOne] = useState({ s: '11:00', e: '19:00' })
  const [p, setP] = useState(person)
  const [busy, setBusy] = useState(false)
  const [customDays, setCustomDays] = useState<number[]>([])
  const [oneCustom, setOneCustom] = useState(false)
  const set = (d: number, s: Shift, custom: boolean) => {
    setDays({ ...days, [String(d)]: s })
    setCustomDays(custom ? [...customDays.filter((x) => x !== d), d] : customDays.filter((x) => x !== d))
  }

  async function save(next: Person, what: string) {
    setBusy(true)
    try {
      await hr.savePerson(uid, next)
      track('hr', 'hr.shifts', { what: next.name, note: what, ref: uid })
      setP(next)
      return true
    } catch (e) { refused(e); return false } finally { setBusy(false) }
  }
  const changes = Object.entries(p.dates).filter(([d]) => d >= addDays(today, -30)).sort(([a], [b]) => (a < b ? -1 : 1))
  return (
    <Sheet title={p.name} onClose={onClose}>
      <div className="form">
        <h3>{t('Weekly shifts')}</h3>
        {WEEK.map((d) => (
          <div key={d} className="hr-edit-day">
            <b className="hr-edit-name">{t(DAY_NAMES[d])}</b>
            <ShiftPick value={days[String(d)]} templates={templates} custom={customDays.includes(d)} label={t(DAY_NAMES[d])} onChange={(v, c) => set(d, v, c)} />
          </div>
        ))}
        <label><span>{t('These shifts start on')}</span><input type="date" value={from} onChange={(e) => setFrom(e.target.value || today)} /></label>
        <p className="hint">{t('Days before this date keep the shifts they had, so past late minutes do not change. An end before the start means the shift ends the next morning.')}</p>
        <button className="btn btn-primary" disabled={busy} onClick={async () => { if (await save(withPlan(p, { from, days }), `${t('Weekly shifts')} ${from}`)) onSaved(withPlan(p, { from, days })) }}>{t('Save weekly shifts')}</button>

        <h3>{t('One-day change')}</h3>
        <p className="hint">{t('A day off, a holiday, or different hours on one date. It wins over the weekly shifts.')}</p>
        <div className="hr-one">
          <input type="date" value={oneDate} onChange={(e) => setOneDate(e.target.value)} aria-label={t('Date')} />
          <ShiftPick value={oneOff ? null : one} templates={templates} custom={oneCustom} label={t('One-day change')} onChange={(v, c) => { setOneOff(!v); if (v) setOne(v); setOneCustom(c) }} />
          <button className="btn" disabled={busy || !oneDate} onClick={() => save(withDate(p, oneDate, oneOff ? null : one), `${oneDate}: ${oneOff ? 'off' : `${one.s}-${one.e}`}`)}>{t('Add')}</button>
        </div>
        {changes.map(([d, s]) => (
          <div key={d} className="hr-change">
            <span>{dayLabel(d)}</span><span className="muted" dir="ltr">{shiftText(s)}</span>
            <button className="icon-btn" disabled={busy} onClick={() => save(withDate(p, d, undefined), `${d}: removed`)} aria-label={t('Remove')}><Icon name="trash" size={18} /></button>
          </div>
        ))}
      </div>
    </Sheet>
  )
}

// ---------- Report ----------

function Report({ settings, shifts, months, month, setMonth, people, manager, canFix, canMonthEnd, penRules }: { settings: HrSettings; shifts: Shifts; months: Month[] | null; month: string; setMonth: (m: string) => void; people: { uid: string; name: string }[]; manager: boolean; canFix: boolean; canMonthEnd: boolean; penRules: PenaltyRules }) {
  const desktop = useDesktop()
  const [open, setOpen] = useState<string | null>(null)
  const [monthEnd, setMonthEnd] = useState(false)
  // The first week of a month: last month is over, so its month-end report is offered at the top.
  const today = cairoNow().date
  const lastMonth = addMonths(monthOf(today), -1)
  const offerLast = canMonthEnd && Number(today.slice(8, 10)) <= 7 && month !== lastMonth
  const rows = useMemo(() => (months ? peopleOf(shifts, months, people).map((p) => {
    const m = months.find((x) => x.uid === p.uid)
    return { ...p, m, ...judgeMonth(month, shifts[p.uid], m, settings.grace) }
  }) : []), [months, shifts, month, settings.grace, people])
  const pens = (x: Totals) => UNITS.filter((u) => x.pens[u]).map((u) => `${x.pens[u]} ${t(UNIT_LABEL[u])}`).join(' + ') || '—'
  function csv() {
    const head = ['Name', 'Shift days', 'Present', 'Absent', 'Late days', 'Late minutes', 'Left early days', 'Early minutes', 'No clock-out', 'Hours worked', 'Hours missing', 'Hours excused', 'Overtime hours', 'Overtime days', 'Penalty EGP', 'Penalty hours', 'Penalty days']
    const lines = rows.map((r) => [r.name, r.totals.scheduled, r.totals.present, r.totals.absent, r.totals.lateDays, r.totals.lateMin, r.totals.earlyDays, r.totals.earlyMin, r.totals.noOut, (r.totals.workedMin / 60).toFixed(1), (r.totals.missingMin / 60).toFixed(1), (r.totals.excusedMin / 60).toFixed(1), (r.totals.overtimeMin / 60).toFixed(1), r.totals.otDays, r.totals.pens.EGP, r.totals.pens.hours, r.totals.pens.days])
    const text = [head, ...lines].map((l) => l.map((v) => `"${String(v).replace(/"/g, '""')}"`).join(',')).join('\n')
    const a = document.createElement('a')
    a.href = URL.createObjectURL(new Blob(['﻿' + text], { type: 'text/csv;charset=utf-8' }))
    a.download = `attendance-${month}.csv`
    a.click()
    setTimeout(() => URL.revokeObjectURL(a.href), 5000)
  }
  const current = rows.find((r) => r.uid === open)
  const [printing, setPrinting] = useState(false)
  useEffect(() => {
    if (!printing) return
    const id = requestAnimationFrame(() => printSheet(`attendance-${month}`, () => setPrinting(false)))
    return () => cancelAnimationFrame(id)
  }, [printing, month])
  return (
    <>
      {printing && createPortal(
        <div className="ticket-print hr-paper">
          <h1>{tn('Attendance %m', { m: monthLabel(month) })}</h1>
          <ReportTable rows={rows} pens={pens} />
          <p>{tn('Grace %g minutes. Printed %d.', { g: settings.grace, d: dayLabel(cairoNow().date) })}</p>
        </div>, document.body)}
      <div className="hr-week-nav">
        <button className="icon-btn" onClick={() => setMonth(addMonths(month, -1))} aria-label={t('Previous month')}><Icon name="left" /></button>
        <b>{monthLabel(month)}</b>
        <button className="icon-btn" onClick={() => setMonth(addMonths(month, 1))} disabled={month >= monthOf(cairoNow().date)} aria-label={t('Next month')}><Icon name="right" /></button>
        <span className="hr-grow" />
        {canMonthEnd && <button className="btn btn-small btn-primary" onClick={() => setMonthEnd(true)} disabled={!months}><Icon name="rows" size={16} />{t('Month-end report')}</button>}
        <button className="btn btn-small" onClick={csv} disabled={!rows.length}>{t('Download CSV')}</button>
        <button className="btn btn-small" onClick={() => setPrinting(true)} disabled={!rows.length}><Icon name="print" size={16} />{t('Print')}</button>
      </div>
      {offerLast && (
        <p className="banner banner-link hr-banner">{tn('%m is over.', { m: monthLabel(lastMonth) })} <button onClick={() => { setMonth(lastMonth); setMonthEnd(true) }}>{tn('Open the month-end report for %m', { m: monthLabel(lastMonth) })}</button></p>
      )}
      {!months ? <p className="muted">{t('Loading…')}</p> : !rows.length ? <Empty icon="calendar" text={t('No attendance this month.')} /> : desktop ? (
        <div className="hr-week-wrap"><ReportTable rows={rows} pens={pens} onOpen={canFix ? setOpen : undefined} /></div>
      ) : (
        <div className="hr-list">
          {rows.map((r) => (
            <button key={r.uid} className="hr-person" onClick={() => canFix && setOpen(r.uid)}>
              <Avatar uid={r.uid} name={r.name} size={40} />
              <div className="hr-person-main">
                <b dir="auto">{r.name}</b>
                <span className="muted small">{tn('%p of %s days · %h h', { p: r.totals.present, s: r.totals.scheduled, h: (r.totals.workedMin / 60).toFixed(0) })}</span>
              </div>
              <div className="hr-day-chips">
                {r.totals.lateDays > 0 && <span className="chip chip-bad">{tn('Late %n× · %m', { n: r.totals.lateDays, m: hm(r.totals.lateMin) })}</span>}
                {r.totals.overtimeMin > 0 && <span className="chip chip-good">{tn('+%m overtime', { m: hm(r.totals.overtimeMin) })}</span>}
                {r.totals.earlyDays > 0 && <span className="chip chip-warn">{tn('Early %n×', { n: r.totals.earlyDays })}</span>}
                {r.totals.absent > 0 && <span className="chip chip-bad">{tn('Absent %n', { n: r.totals.absent })}</span>}
                {pens(r.totals) !== '—' && <span className="chip">{pens(r.totals)}</span>}
              </div>
            </button>
          ))}
        </div>
      )}
      {monthEnd && <MonthEndReport month={month} shifts={shifts} months={months} people={rows} grace={settings.grace} onClose={() => setMonthEnd(false)} />}
      {current && <PersonMonth key={current.uid} uid={current.uid} name={current.name} month={month} m={current.m} days={current.days} totals={current.totals} manager={manager} penRules={penRules} onClose={() => setOpen(null)} />}
    </>
  )
}

type ReportRow = { uid: string; name: string; totals: Totals }
function ReportTable({ rows, pens, onOpen }: { rows: ReportRow[]; pens: (x: Totals) => string; onOpen?: (uid: string) => void }) {
  return (
    <table className="hr-report">
      <thead><tr><th>{t('Name')}</th><th>{t('Present')}</th><th>{t('Absent')}</th><th>{t('Late')}</th><th>{t('Left early')}</th><th>{t('No clock-out')}</th><th>{t('Worked')}</th><th>{t('Missing')}</th><th>{t('Excused')}</th><th>{t('Overtime')}</th><th>{t('Penalties')}</th></tr></thead>
      <tbody>
        {rows.map((r) => (
          <tr key={r.uid} onClick={onOpen && (() => onOpen(r.uid))}>
            <th><span className="hr-who">{onOpen && <Avatar uid={r.uid} name={r.name} size={28} />}<span dir="auto">{r.name}</span></span></th>
            <td>{r.totals.present} / {r.totals.scheduled}</td>
            <td className={r.totals.absent ? 'bad' : ''}>{r.totals.absent}</td>
            <td className={r.totals.lateDays ? 'bad' : ''}>{r.totals.lateDays} · {hm(r.totals.lateMin)}</td>
            <td className={r.totals.earlyDays ? 'warn' : ''}>{r.totals.earlyDays} · {hm(r.totals.earlyMin)}</td>
            <td>{r.totals.noOut}</td>
            <td>{hm(r.totals.workedMin)}</td>
            <td className={r.totals.missingMin ? 'bad' : ''}>{r.totals.missingMin ? hm(r.totals.missingMin) : '—'}</td>
            <td>{r.totals.excusedMin ? hm(r.totals.excusedMin) : '—'}</td>
            <td className={r.totals.overtimeMin ? 'good' : ''}>{r.totals.overtimeMin ? `${hm(r.totals.overtimeMin)} · ${r.totals.otDays}d` : '—'}</td>
            <td>{pens(r.totals)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  )
}

/**
 * HR > Add penalty ('Add penalties quickly'): choose the person (already chosen when opened from their row in Today),
 * then the same form as in their month: a rule (earlier times counted) or one typed by hand, the day, a note.
 */
function QuickPenalty({ people, first, rules, onClose }: { people: { uid: string; name: string }[]; first?: string; rules: PenaltyRules; onClose: () => void }) {
  const [uid, setUid] = useState(first ?? '')
  const [busy, setBusy] = useState(false)
  const name = people.find((p) => p.uid === uid)?.name ?? ''
  async function give(p: GivePen) {
    if (!uid) return false
    setBusy(true)
    try {
      await hr.addPenalty(uid, monthOf(p.date), p)
      track('hr', 'hr.penalty', { what: name, note: `${penText(p as Penalty)}${p.rule ? ` (${timeText(p as Penalty)})` : ''} · ${p.date} · ${p.reason.trim()}`, ref: uid })
      showToast(tn('Penalty given to %n', { n: name }))
      onClose()
      return true
    } catch (e) { refused(e) }
    setBusy(false)
    return false
  }
  return (
    <Sheet title={t('Add penalty')} onClose={onClose}>
      <div className="form">
        <label><span>{t('Who is it for')}</span>
          <select value={uid} autoFocus={!first} onChange={(e) => setUid(e.target.value)}>
            <option value="">{t('Choose…')}</option>
            {people.map((p) => <option key={p.uid} value={p.uid}>{p.name}</option>)}
          </select>
        </label>
      </div>
      {uid ? <GivePenalty key={uid} uid={uid} rules={rules} onGive={give} busy={busy} bare /> : <p className="muted">{t('Choose who the penalty is for.')}</p>}
    </Sheet>
  )
}

function PersonMonth({ uid, name, month, m, days, totals, manager, penRules, onClose }: { uid: string; name: string; month: string; m?: Month; days: DayResult[]; totals: Totals; manager: boolean; penRules: PenaltyRules; onClose: () => void }) {
  const [fixing, setFixing] = useState<DayResult | null>(null)
  const [excusing, setExcusing] = useState<DayResult | null>(null)
  const [busy, setBusy] = useState(false)
  async function addPen(p: GivePen) {
    setBusy(true)
    try {
      await hr.addPenalty(uid, month, p)
      track('hr', 'hr.penalty', { what: name, note: `${penText(p as Penalty)}${p.rule ? ` (${timeText(p as Penalty)})` : ''} · ${p.date} · ${p.reason.trim()}`, ref: uid })
      setBusy(false)
      return true
    } catch (e) { refused(e) }
    setBusy(false)
    return false
  }
  async function removePen(i: number) {
    if (!m || !confirm(t('Take this penalty back?'))) return
    try {
      await hr.removePenalty(m, i)
      track('hr', 'hr.penalty_removed', { what: name, note: `${penText(m.pens[i])} · ${m.pens[i].reason}`, ref: uid })
    } catch (e) { refused(e) }
  }
  return (
    <Sheet wide title={`${name} · ${monthLabel(month)}`} onClose={onClose}>
      <div className="hr-me">
        <TotalsTiles totals={totals} />
        <MonthDays days={days} onFix={setFixing} onExcuse={manager ? setExcusing : undefined} />
        <Penalties list={m?.pens ?? []} replies={m?.replies} onRemove={manager ? removePen : undefined} />
        {(manager || allowed('hr.pen')) && <GivePenalty uid={uid} month={month} rules={penRules} onGive={addPen} busy={busy} />}
      </div>
      {fixing && <FixDay uid={uid} name={name} r={fixing} onClose={() => setFixing(null)} />}
      {excusing && <ExcuseDay uid={uid} name={name} r={excusing} onClose={() => setExcusing(null)} />}
    </Sheet>
  )
}

/** Add or correct someone's clock-in and clock-out on any day (they forgot, or their phone could not find the shop). */
function AddPunch({ people, shifts, first, onClose }: { people: { uid: string; name: string }[]; shifts: Shifts; first?: string; onClose: () => void }) {
  const today = cairoNow().date
  const [uid, setUid] = useState(first ?? people[0]?.uid ?? '')
  const [date, setDate] = useState(today)
  const [day, setDay] = useState<Month['days'][string] | undefined | null>(null)
  const [inT, setIn] = useState('')
  const [outT, setOut] = useState('')
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const name = people.find((p) => p.uid === uid)?.name ?? shifts[uid]?.name ?? ''
  useEffect(() => {
    if (!uid || !date) return
    let live = true
    setDay(null)
    hr.loadMonth(uid, monthOf(date)).then((m) => {
      if (!live) return
      const d = m?.days[date.slice(8, 10)]
      setDay(d)
      setIn(d?.in ? clockOf(d.in) : '')
      setOut(d?.out ? clockOf(d.out) : '')
      setNote(d?.note ?? '')
    }, (e) => { refused(e); setDay(undefined) })
    return () => { live = false }
  }, [uid, date])
  async function save() {
    setBusy(true)
    const inMs = inT ? cairoMs(date, inT) : null
    let outMs = outT ? cairoMs(date, outT) : null
    if (inMs && outMs && outMs <= inMs) outMs += 86400_000
    try {
      await hr.fixDay(uid, date, { in: inMs, out: outMs, note })
      track('hr', 'hr.fixed', { what: name, note: `${date}: ${inT ? h12(inT) : '—'} → ${outT ? h12(outT) : '—'}${note.trim() ? ` · ${note.trim()}` : ''}`, ref: uid })
      showToast(t('Saved.'))
      onClose()
    } catch (e) { refused(e) }
    setBusy(false)
  }
  const shift = shiftOn(shifts[uid], date)
  return (
    <Sheet title={t('Add or fix a clock-in')} onClose={onClose} footer={<button className="btn btn-primary" disabled={busy || !uid || day === null || (!inT && Boolean(outT))} onClick={save}>{t('Save')}</button>}>
      <div className="form">
        <div className="hr-one">
          <label><span>{t('Person')}</span><select value={uid} onChange={(e) => setUid(e.target.value)}>{people.map((p) => <option key={p.uid} value={p.uid}>{p.name}</option>)}</select></label>
          <label><span>{t('Day')}</span><input type="date" value={date} max={today} onChange={(e) => setDate(e.target.value)} /></label>
        </div>
        <p className="hint" dir="auto">{t('Shift')}: <span dir="ltr">{shiftText(shift)}</span>{day === null ? ` · ${t('Loading…')}` : day?.in ? ` · ${tn('Now: %a → %b', { a: clock12(day.in), b: day.out ? clock12(day.out) : '—' })}` : ` · ${t('No clock-in yet')}`}</p>
        <div className="hr-one">
          <label><span>{t('Clock in')}</span><input type="time" value={inT} onChange={(e) => setIn(e.target.value)} /></label>
          <label><span>{t('Clock out')}</span><input type="time" value={outT} onChange={(e) => setOut(e.target.value)} /></label>
        </div>
        <label><span>{t('Note')}</span><input value={note} dir="auto" placeholder={t('For example: forgot to clock out')} onChange={(e) => setNote(e.target.value)} maxLength={500} /></label>
        <p className="hint">{t('Leave Clock out empty if they are still at work. A clock-out before the clock-in counts as the next morning. The day shows "Fixed by hand" with your name.')}</p>
      </div>
    </Sheet>
  )
}

function FixDay({ uid, name, r, onClose }: { uid: string; name: string; r: DayResult; onClose: () => void }) {
  // <input type=time> takes 24-hour 'HH:MM' (it shows it in the phone's own format).
  const [inT, setIn] = useState(r.day?.in ? clockOf(r.day.in) : '')
  const [outT, setOut] = useState(r.day?.out ? clockOf(r.day.out) : '')
  const [excused, setExcused] = useState(Boolean(r.day?.excused))
  const [note, setNote] = useState(r.day?.note ?? '')
  const [busy, setBusy] = useState(false)
  async function save() {
    setBusy(true)
    const inMs = inT ? cairoMs(r.date, inT) : null
    let outMs = outT ? cairoMs(r.date, outT) : null
    if (inMs && outMs && outMs <= inMs) outMs += 86400_000
    try {
      await hr.fixDay(uid, r.date, { in: inMs, out: outMs, excused, note })
      track('hr', 'hr.fixed', { what: name, note: `${r.date}: ${inT || '—'} → ${outT || '—'}${excused ? ' · excused' : ''}${note.trim() ? ` · ${note.trim()}` : ''}`, ref: uid })
      onClose()
    } catch (e) { refused(e) }
    setBusy(false)
  }
  return (
    <Sheet title={`${name} · ${dayLabel(r.date)}`} onClose={onClose} footer={<button className="btn btn-primary" disabled={busy} onClick={save}>{t('Save')}</button>}>
      <div className="form">
        <p className="hint" dir="ltr">{t('Shift')}: {shiftText(r.shift)}</p>
        <label><span>{t('Clock in')}</span><input type="time" value={inT} onChange={(e) => setIn(e.target.value)} /></label>
        <label><span>{t('Clock out')}</span><input type="time" value={outT} onChange={(e) => setOut(e.target.value)} /></label>
        <label className="check-line"><input type="checkbox" checked={excused} onChange={(e) => setExcused(e.target.checked)} /><span>{t('Excused: do not count late, early or absent for this day')}</span></label>
        <label><span>{t('Note')}</span><input value={note} onChange={(e) => setNote(e.target.value)} maxLength={500} /></label>
        <p className="hint">{t('Use this when someone forgot to clock out, or their phone could not find the shop. The day shows "Fixed by hand" with your name.')}</p>
      </div>
    </Sheet>
  )
}

// ---------- Shop location ----------

function Setup({ settings, onSaved }: { settings: HrSettings; onSaved: (s: HrSettings) => void }) {
  const [s, setS] = useState(settings)
  const [busy, setBusy] = useState<number | 'save' | null>(null)
  const put = (i: number, patch: Partial<Place>) => setS({ ...s, places: s.places.map((p, j) => (j === i ? { ...p, ...patch } : p)) })
  async function here(i: number) {
    setBusy(i)
    try {
      const pos = await locate()
      const { latitude: lat, longitude: lng, accuracy } = pos.coords
      put(i, { lat: Number(lat.toFixed(6)), lng: Number(lng.toFixed(6)), kx: metersPerLng(lat) })
      showToast(tn('Location taken (±%a m). Save to keep it.', { a: Math.round(accuracy) }))
    } catch (e) { showToast(locateError(e)) }
    setBusy(null)
  }
  async function save() {
    const places = s.places.map((p) => ({ name: p.name.trim().slice(0, 80) || t('Shop'), lat: p.lat, lng: p.lng, radius: Math.max(20, Math.min(2000, Math.round(p.radius) || 100)), kx: metersPerLng(p.lat) }))
    if (places.some((p) => !p.lat && !p.lng)) return showToast(t('Set each place\'s location first: stand in the shop and tap Use my location.'))
    const next = { ...s, places, maxAcc: Math.max(10, Math.min(2000, Math.round(s.maxAcc) || 100)), grace: Math.max(0, Math.min(180, Math.round(s.grace) || 0)) }
    setBusy('save')
    try {
      await hr.saveSettings(next)
      track('hr', 'hr.settings', { what: places.map((p) => `${p.name} (${p.radius} m)`).join(', '), note: `±${next.maxAcc} m · grace ${next.grace} min · in ${windowText(next.inFrom, next.inTo) || 'any time'} · out ${windowText(next.outFrom, next.outTo) || 'any time'}` })
      onSaved(next)
      setS(next)
      showToast(t('Saved.'))
    } catch (e) { refused(e) }
    setBusy(null)
  }
  return (
    <div className="hr-setup">
      <section className="form">
        <h3>{t('Where people can clock in')}</h3>
        {s.places.length === 0 && <p className="hint">{t('Add the shop, stand inside it and tap Use my location. Add more places if you have a second branch or a store room.')}</p>}
        {s.places.map((p, i) => (
          <div key={i} className="hr-place">
            <label><span>{t('Name')}</span><input value={p.name} onChange={(e) => put(i, { name: e.target.value })} /></label>
            <label><span>{t('Radius (meters)')}</span><input type="number" min="20" max="2000" value={p.radius} onChange={(e) => put(i, { radius: Number(e.target.value) })} /></label>
            <div className="hr-place-loc">
              <span className="muted small" dir="ltr">{p.lat || p.lng ? `${p.lat.toFixed(5)}, ${p.lng.toFixed(5)}` : t('No location yet')}</span>
              <button className="btn btn-small" onClick={() => here(i)} disabled={busy !== null}><Icon name="globe" size={16} />{busy === i ? t('Finding…') : t('Use my location')}</button>
              {(p.lat || p.lng) ? <a className="btn btn-small btn-ghost" href={mapLink(p.lat, p.lng)} target="_blank" rel="noreferrer">{t('See on map')}</a> : null}
              <button className="icon-btn" onClick={() => setS({ ...s, places: s.places.filter((_, j) => j !== i) })} aria-label={t('Remove')}><Icon name="trash" size={18} /></button>
            </div>
          </div>
        ))}
        {s.places.length < 10 && <button className="btn" onClick={() => setS({ ...s, places: [...s.places, { name: s.places.length ? '' : 'Static', lat: 0, lng: 0, radius: 100, kx: 0 }] })}><Icon name="plus" size={18} />{t('Add a place')}</button>}
        <label><span>{t('Least accuracy a phone must have (meters)')}</span><input type="number" min="10" max="2000" value={s.maxAcc} onChange={(e) => setS({ ...s, maxAcc: Number(e.target.value) })} /></label>
        <h3>{t('Clock-in and clock-out hours')}</h3>
        <p className="hint">{t('Outside these hours the button does not work. Inside them, people who open Static OS are asked to clock in (or out). Leave both empty for any time.')}</p>
        <div className="hr-hours">
          <span>{t('Clock in')}</span>
          <input type="time" value={s.inFrom} onChange={(e) => setS({ ...s, inFrom: e.target.value })} aria-label={t('Clock in from')} />
          <span>–</span>
          <input type="time" value={s.inTo} onChange={(e) => setS({ ...s, inTo: e.target.value })} aria-label={t('Clock in until')} />
          <span>{t('Clock out')}</span>
          <input type="time" value={s.outFrom} onChange={(e) => setS({ ...s, outFrom: e.target.value })} aria-label={t('Clock out from')} />
          <span>–</span>
          <input type="time" value={s.outTo} onChange={(e) => setS({ ...s, outTo: e.target.value })} aria-label={t('Clock out until')} />
        </div>
        <label><span>{t('Grace minutes before someone counts as late')}</span><input type="number" min="0" max="180" value={s.grace} onChange={(e) => setS({ ...s, grace: Number(e.target.value) })} /></label>
        <button className="btn btn-primary" onClick={save} disabled={busy !== null}>{t('Save')}</button>
      </section>
      <section className="hr-safety">
        <h3><Icon name="shield" size={18} /> {t('How clocking in is protected')}</h3>
        <ul>
          <li>{t('The time is the server\'s time, not the phone\'s, so changing the phone clock does nothing.')}</li>
          <li>{t('The database itself checks that the location is inside a place above and accurate enough. Changing the app cannot get around it.')}</li>
          <li>{t('Each clock-in keeps where it was made (open it on the map from Today) and from which phone. Someone who uses more than one phone in a month is marked.')}</li>
          <li>{t('Nobody can change their own times or remove a penalty. Only Manage HR can fix a day, and the day then shows it was fixed by hand.')}</li>
        </ul>
        <p className="hint">{t('Limit: a phone can be told a fake location (fake GPS apps, developer tools). That is true for every app that uses the phone\'s location. If it becomes a problem, the next step is a code shown on a screen in the shop that people scan to clock in.')}</p>
      </section>
    </div>
  )
}

// ---------- Attendance device ----------

/** How long without a word from n8n before the machine counts as not syncing (it writes at least every 15 minutes). */
const DEVICE_QUIET = 30 * 60_000

/**
 * The face/fingerprint machine in the shop: n8n reads it every 2 minutes and saves each person's first scan of the day as
 * their clock-in and the last as their clock-out. Here HR sees whether that works and says which employee each person on
 * the machine is. Matches n8n made by name are marked until someone checks them.
 */
function DeviceBoard({ people, onStaff }: { people: { uid: string; name: string }[]; onStaff: (uid: string, name: string) => void }) {
  const canLink = allowed('hr') || allowed('hr.device')
  const canStaff = allowed('hr') || allowed('hr.staff')
  const [info, setInfo] = useState<DeviceInfo | null>(null)
  const [busy, setBusy] = useState('')
  const [now] = useState(() => Date.now())
  useEffect(() => { hr.loadDevice().then(setInfo, (e) => { console.error(e); setInfo({ users: [], map: {}, sync: null }) }) }, [])
  if (!info) return <p className="muted">{t('Loading…')}</p>
  const cur = info
  async function link(u: DeviceUser, uid: string, made?: { uid: string; name: string }) {
    const person = made ?? people.find((p) => p.uid === uid) ?? (cur.map[u.id]?.uid === uid ? { uid, name: cur.map[u.id].name } : undefined)
    setBusy(u.id)
    try {
      await hr.linkDevice(u.id, person ?? null)
      track('hr', 'hr.device', { what: `${u.name || '#' + u.id} (#${u.id})`, note: person ? `= ${person.name}` : 'not matched', ...(person ? { ref: person.uid } : {}) })
      const map = { ...cur.map }
      if (person) map[u.id] = { uid: person.uid, name: person.name, auto: false }
      else delete map[u.id]
      setInfo({ ...cur, map })
      showToast(t('Saved.'))
    } catch (e) { refused(e) }
    setBusy('')
  }
  const s = info.sync
  const quiet = !s?.at || now - s.at > DEVICE_QUIET
  const drift = s?.clock && s.at ? Math.round((s.clock - s.at) / 60_000) : 0
  const toCheck = info.users.filter((u) => info.map[u.id]?.auto).length
  const options = [...people, ...Object.values(info.map).filter((m) => !people.some((p) => p.uid === m.uid))].sort((a, b) => a.name.localeCompare(b.name))
  return (
    <div className="hr-setup">
      <section>
        <h3><Icon name="server" size={18} /> {t('Sync')}</h3>
        {!s ? <p className="banner banner-bad">{t('No word from the machine yet. The n8n workflow "Static OS - Attendance device" fills this page once it runs.')}</p>
          : !s.ok ? <p className="banner banner-bad" dir="auto">{t('The machine does not answer.')} <span dir="ltr">{s.err}</span></p>
          : quiet ? <p className="banner banner-bad">{t('Not syncing: no word from n8n for over 30 minutes. Check that the server and n8n are running.')}</p>
          : <p className="banner banner-good">{t('Syncing. New scans reach HR within about 2 minutes.')}</p>}
        {s && (
          <ul className="hr-device-facts">
            {s.at ? <li>{t('Last check')}: <span dir="ltr">{dayLabel(dateOf(s.at))} {clock12(s.at)}</span></li> : null}
            {s.lastPunch ? <li>{t('Last scan on the machine')}: <span dir="ltr">{dayLabel(dateOf(s.lastPunch))} {clock12(s.lastPunch)}</span></li> : null}
            {Math.abs(drift) >= 5 && <li className="bad">{tn("The machine's clock is %m off. Set its time, or scans count late or early.", { m: hm(Math.abs(drift)) })}</li>}
          </ul>
        )}
        <p className="hint">{t("Each person's first scan of the day is their clock-in and the last one (10 minutes or more later) their clock-out. A clock-in or out from the phone that is earlier or later still counts. Days fixed by hand are never changed. Nothing is ever deleted or changed on the machine.")}</p>
      </section>
      <section>
        <h3><Icon name="users" size={18} /> {t('People on the machine')}</h3>
        {toCheck > 0 && <p className="banner">{tn('%n matched by name. Check each one and tap Looks right, or pick the right person.', { n: toCheck })}</p>}
        {!info.users.length && <p className="muted">{t('Nobody yet.')}</p>}
        <div className="hr-list">
          {info.users.map((u) => {
            const m = info.map[u.id]
            return (
              <div key={u.id} className="hr-device-row">
                <div className="hr-person-main">
                  <b dir="auto">{u.name || t('(no name)')}</b>
                  <span className="muted small" dir="ltr">#{u.id}{u.card ? ` · ${t('card')}` : ''}</span>
                </div>
                <select value={m?.uid ?? ''} disabled={busy === u.id || !canLink} onChange={async (e) => {
                  if (e.target.value !== NEW_STAFF) return link(u, e.target.value)
                  const made = await addStaffAsk(u.name)
                  if (made) { onStaff(made.uid, made.name); await link(u, made.uid, made) }
                }} aria-label={tn('Employee for %n', { n: u.name || u.id })}>
                  <option value="">{t('— Not matched (scans are kept on the machine only) —')}</option>
                  {options.map((p) => <option key={p.uid} value={p.uid}>{p.name}</option>)}
                  {canStaff && <option value={NEW_STAFF}>{t('+ New employee without an account…')}</option>}
                </select>
                <div className="hr-day-chips">
                  {m?.auto && <span className="chip chip-warn">{t('Matched by name')}</span>}
                  {m && isStaffId(m.uid) && <span className="chip">{t('No account')}</span>}
                  {m?.auto && canLink && <button className="btn btn-small" disabled={busy === u.id} onClick={() => link(u, m.uid)}><Icon name="check" size={16} />{t('Looks right')}</button>}
                  {m && !m.auto && <span className="chip chip-good">{t('Checked')}</span>}
                </div>
              </div>
            )
          })}
        </div>
        {canStaff && <AddStaff onAdded={onStaff} />}
        <p className="hint">{t('Someone enrolled twice can have two people on the machine: give both the same employee. A new match also fills in that person\'s scans from the start of the month.')}</p>
      </section>
    </div>
  )
}

const NEW_STAFF = '__new_staff__'

/** Asks for a name and adds an employee without an app account. */
async function addStaffAsk(suggest = ''): Promise<{ uid: string; name: string } | null> {
  const name = window.prompt(t('Name of the employee (they will not have a Static OS account; HR sees their shifts and attendance from the attendance machine):'), suggest)?.trim()
  if (!name) return null
  try {
    const uid = await hr.addStaff(name)
    track('hr', 'hr.staff', { what: name, ref: uid })
    showToast(tn('%n added.', { n: name }))
    return { uid, name }
  } catch (e) { refused(e); return null }
}

/** "Add employee without an account": for people who work in the shop and scan on the machine but do not use Static OS. */
function AddStaff({ onAdded }: { onAdded: (uid: string, name: string) => void }) {
  const [busy, setBusy] = useState(false)
  if (!(allowed('hr') || allowed('hr.staff'))) return null
  return (
    <button className="btn btn-small" disabled={busy} title={t('Someone who works here but does not use Static OS: HR keeps their shifts and attendance from the attendance machine.')}
      onClick={async () => { setBusy(true); const made = await addStaffAsk(); if (made) onAdded(made.uid, made.name); setBusy(false) }}>
      <Icon name="plus" size={16} />{t('Employee without an account')}
    </button>
  )
}
