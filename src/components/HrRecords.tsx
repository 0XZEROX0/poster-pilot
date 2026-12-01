import { useEffect, useState } from 'react'
import { track } from '../data/activity'
import { addDays, cairoNow } from '../data/logic'
import { dateOf, hm, hr, judgeMonth, myUid, withDate, type Person, type Shifts, type Totals } from '../data/hr'
import { askProblem, balanceOf, daysOf, earliestFor, leaveRules, leaveYear, noticeFor, workDays, ASK_KINDS, BANKS, type AskProblem, type Balance, type Banks, type LeaveRules } from '../data/leave'
import { leaveDates, overallOf, prevQuarter, quarterMonths, quarterOf, staff, tenure, CRITERIA, NOTE_KINDS, type Criterion, type Leave, type LeaveKind, type NoteKind, type Review, type Staff } from '../data/staff'
import { locale, t, tn } from '../i18n'
import { Sheet } from './Sheet'
import { Avatar, Empty, Icon, showToast } from './ui'

// HR records: leave requests (everyone who clocks in) and employee files (HR only).

const KIND_LABEL: Record<LeaveKind, string> = { casual: 'Casual leave', annual: 'Annual leave', sick: 'Sick leave', unpaid: 'Unpaid leave', other: 'Other' }
const STATE_LABEL: Record<Leave['state'], string> = { pending: 'Waiting', ok: 'Accepted', no: 'Declined', cancelled: 'Cancelled' }
const STATE_TONE: Record<Leave['state'], string> = { pending: 'chip-warn', ok: 'chip-good', no: 'chip-bad', cancelled: '' }
const NOTE_LABEL: Record<NoteKind, string> = { note: 'Note', warning: 'Warning', praise: 'Praise' }
const NOTE_TONE: Record<NoteKind, string> = { note: 'chip-info', warning: 'chip-bad', praise: 'chip-good' }

const dayLabel = (date: string) => new Date(`${date}T12:00:00Z`).toLocaleDateString(locale(), { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' })
const dateLabel = (ms: number) => new Date(ms).toLocaleDateString(locale(), { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Africa/Cairo' })
const range = (l: Pick<Leave, 'from' | 'to'>) => (l.from === l.to ? dayLabel(l.from) : `${dayLabel(l.from)} → ${dayLabel(l.to)}`)
const daysText = (n: number) => (n === 1 ? t('1 day') : tn('%n days', { n }))
const refused = (e: unknown) => {
  console.error(e)
  showToast(/permission/i.test(String(e)) ? t('Your role does not allow this. Make sure the latest rules are published in Firebase.') : t('Could not save. Check the connection and try again.'))
}

/** Requests from this leave year on: HR sees everyone's, the rest see their own. */
export function useLeaves(manager: boolean, mineToo: boolean, yearStart: string | null): { all: Leave[] | null; mine: Leave[] | null; error: string } {
  const [all, setAll] = useState<Leave[] | null>(null)
  const [mine, setMine] = useState<Leave[] | null>(null)
  const [error, setError] = useState('')
  const from = yearStart ? leaveYear(yearStart, cairoNow().date).from : null
  useEffect(() => (manager && from ? staff.watchLeaves(from, setAll, (e) => setError(String(e))) : undefined), [manager, from])
  useEffect(() => (!manager && mineToo ? staff.watchMyLeaves(setMine, (e) => setError(String(e))) : undefined), [manager, mineToo])
  return { all, mine: manager ? (all ? all.filter((l) => l.uid === myUid()) : null) : mine, error }
}

// ---------- Leave ----------

/**
 * 'My days off' on My attendance: what is left of each kind, the person's requests and how each went, and
 * 'Ask for a day off' in a pop-up (the balance and the form), without leaving the page.
 */
export function MyDaysOff({ mine, rules, person }: { mine: Leave[] | null; rules: LeaveRules; person?: Person }) {
  const [asking, setAsking] = useState(false)
  const [all, setAll] = useState(false)
  const bal = mine ? balanceOf(mine, myUid(), rules, cairoNow().date) : null
  const list = [...(mine ?? [])].sort((a, b) => b.at - a.at)
  const count = (st: Leave['state']) => list.filter((l) => l.state === st).length
  const shown = all ? list : list.slice(0, 4)
  return (
    <section className="hr-card hr-mydays">
      <div className="hr-bar"><h3>{t('My days off')}</h3><button className="btn btn-small btn-primary" disabled={!bal} onClick={() => setAsking(true)}><Icon name="plus" size={16} />{t('Ask for a day off')}</button></div>
      {!bal ? <p className="muted">{t('Loading…')}</p> : <Balances bal={bal} compact />}
      <div className="hr-mydays-head">
        <h4>{t('My requests')}</h4>
        {list.length > 0 && <span className="hr-mydays-count">
          {count('pending') > 0 && <span className="chip chip-warn">{tn('%n waiting', { n: count('pending') })}</span>}
          {count('ok') > 0 && <span className="chip chip-good">{tn('%n accepted', { n: count('ok') })}</span>}
          {count('no') > 0 && <span className="chip chip-bad">{tn('%n declined', { n: count('no') })}</span>}
        </span>}
      </div>
      {!mine ? <p className="muted small">{t('Loading…')}</p> : !list.length ? <p className="muted small hr-mydays-empty">{t('No requests yet. Ask for a day off and HR answers here.')}</p> : (
        <div className="hr-mydays-list">
          {shown.map((l) => <MyLeave key={l.id} l={l} />)}
          {list.length > shown.length && <button className="btn btn-small btn-ghost" onClick={() => setAll(true)}>{tn('Show all %n', { n: list.length })}</button>}
        </div>
      )}
      {asking && bal && (
        <Sheet title={t('Ask for a day off')} onClose={() => setAsking(false)}>
          <div className="hr-ask-sheet">
            <Balances bal={bal} compact />
            <AskLeave rules={rules} bal={bal} person={person} bare onSent={() => setAsking(false)} />
          </div>
        </Sheet>
      )}
    </section>
  )
}

/** The three balances: what is left of each, out of the year's days. Casual comes out of annual too. */
export function Balances({ bal, compact }: { bal: Balance; compact?: boolean }) {
  const card = (k: keyof Banks, label: string, hint: string) => {
    const left = bal.left[k]
    const of = bal[k]
    const tone = left <= 0 ? 'bad' : left <= Math.max(1, Math.round(of / 5)) ? 'warn' : 'good'
    return (
      <div key={k} className={`hr-bal hr-bal-${tone}`}>
        <span className="hr-bal-label">{t(label)}</span>
        <b className="hr-bal-num">{Math.max(0, left)}<small> / {of}</small></b>
        <span className="muted small">{t('days left')}{bal.waiting[k] > 0 ? ` · ${tn('%n waiting', { n: bal.waiting[k] })}` : ''}</span>
        {!compact && <span className="muted small hr-bal-hint">{t(hint)}</span>}
      </div>
    )
  }
  return (
    <div className="hr-bals">
      {card('casual', 'Casual', 'Short notice. Also taken from annual.')}
      {card('annual', 'Annual', 'Shared with casual.')}
      {card('sick', 'Sick', 'Its own days.')}
    </div>
  )
}

export function LeaveBoard({ manager, canAsk, canRules, all, mine, shifts, rules, onRules, people, onShiftsSaved }: { manager: boolean; canAsk: boolean; canRules: boolean; all: Leave[] | null; mine: Leave[] | null; shifts: Shifts; rules: LeaveRules; onRules: (r: LeaveRules) => void; people: { uid: string; name: string }[]; onShiftsSaved: (changed: Shifts) => void }) {
  const today = cairoNow().date
  const yr = leaveYear(rules.yearStart, today)
  const [editing, setEditing] = useState(false)
  const waiting = (all ?? []).filter((l) => l.state === 'pending')
  const decided = (all ?? []).filter((l) => (l.state === 'ok' || l.state === 'no') && l.from >= yr.from)
  const myBal = mine ? balanceOf(mine, myUid(), rules, today) : null
  return (
    <>
      {canRules && (
        <div className="hr-bar">
          <p className="hint">{tn('Leave year %f to %t · annual %a days (casual %c of them) · sick %s days', { f: dayLabel(yr.from), t: dayLabel(addDays(yr.to, -1)), a: rules.annual, c: rules.casual, s: rules.sick })}</p>
          <button className="btn btn-small btn-ghost" onClick={() => setEditing(true)}>{t('Leave balances and rules')}</button>
        </div>
      )}
      {manager && waiting.length > 0 && (
        <section className="hr-requests">
          <h3>{tn('Days off waiting for you (%n)', { n: waiting.length })}</h3>
          {waiting.map((l) => <LeaveRow key={l.id} l={l} all={all ?? []} rules={rules} shifts={shifts} onShiftsSaved={onShiftsSaved} />)}
        </section>
      )}
      {canAsk && (
        <section className="hr-off-box">
          <h3>{t('My days off')}</h3>
          {!myBal ? <p className="muted">{t('Loading…')}</p> : <Balances bal={myBal} />}
        </section>
      )}
      {canAsk && myBal && <AskLeave rules={rules} bal={myBal} person={shifts[myUid()]} />}
      {canAsk && (
        <section className="hr-off-box">
          <h3>{t('My requests')}</h3>
          {!mine ? <p className="muted">{t('Loading…')}</p> : !mine.length ? <p className="muted small">{t('No requests yet.')}</p> : (
            <div className="hr-list">{mine.map((l) => <MyLeave key={l.id} l={l} />)}</div>
          )}
        </section>
      )}
      {manager && (
        <section className="hr-off-box">
          <h3>{t('Days off this leave year')}</h3>
          {!all ? <p className="muted">{t('Loading…')}</p> : !decided.length ? <p className="muted small">{t('No days off yet this year.')}</p> : (
            <div className="hr-list">{decided.map((l) => <LeaveRow key={l.id} l={l} all={all} rules={rules} shifts={shifts} onShiftsSaved={onShiftsSaved} />)}</div>
          )}
        </section>
      )}
      {editing && <LeaveRulesSheet rules={rules} people={people} all={manager ? all : null} onSaved={onRules} onClose={() => setEditing(false)} />}
    </>
  )
}

const PROBLEM: Record<AskProblem, string> = {
  notice: '',
  noDays: 'Those dates are all your days off already.',
  tooMany: 'At most 60 days in one request.',
  over: 'Not enough days left for this kind of leave (waiting requests count too).',
}

function AskLeave({ rules, bal, person, bare, onSent }: { rules: LeaveRules; bal: Balance; person?: Person; bare?: boolean; onSent?: () => void }) {
  const today = cairoNow().date
  const [f, setF] = useState({ from: earliestFor(rules, 'casual', today), to: '', kind: 'casual' as LeaveKind, why: '' })
  const [busy, setBusy] = useState(false)
  const to = f.to && f.to >= f.from ? f.to : f.from
  const days = workDays(person, f.from, to)
  const problem = f.from ? askProblem(rules, bal, f.kind, f.from, days, today) : null
  const earliest = earliestFor(rules, f.kind, today)
  const setKind = (kind: LeaveKind) => {
    const first = earliestFor(rules, kind, today)
    setF({ ...f, kind, from: f.from >= first ? f.from : kind === 'sick' ? today : first })
  }
  const notice = noticeFor(rules, f.kind)
  const noticeText = f.kind === 'sick' ? t('No notice needed. It can cover the last 7 days.') : notice === 1 ? t('Ask at least 1 day before.') : tn('Ask at least %n days before.', { n: notice })
  async function go() {
    setBusy(true)
    try {
      await staff.askLeave({ from: f.from, to, kind: f.kind, why: f.why, days })
      setF({ ...f, to: '', why: '' })
      showToast(t('Sent to HR.'))
      onSent?.()
    } catch (e) { refused(e) }
    setBusy(false)
  }
  return (
    <section className={bare ? 'hr-ask' : 'hr-off-box'}>
      {!bare && <h3>{t('Ask for days off')}</h3>}
      <div className="form">
        <div className="hr-one">
          <label><span>{t('Kind')}</span><select value={f.kind} onChange={(e) => setKind(e.target.value as LeaveKind)}>{ASK_KINDS.map((k) => <option key={k} value={k}>{t(KIND_LABEL[k])}</option>)}</select></label>
          <label><span>{t('From')}</span><input type="date" value={f.from} min={earliest} onChange={(e) => setF({ ...f, from: e.target.value })} /></label>
          <label><span>{t('To (optional)')}</span><input type="date" value={f.to} min={f.from} onChange={(e) => setF({ ...f, to: e.target.value })} /></label>
        </div>
        <p className="hint">{noticeText}{f.kind === 'casual' ? ` ${t('Casual days also come out of your annual days.')}` : f.kind === 'unpaid' ? ` ${t('Unpaid days do not use a balance.')}` : ''}</p>
        <label><span>{t('Why')}</span><textarea rows={2} maxLength={500} value={f.why} dir="auto" onChange={(e) => setF({ ...f, why: e.target.value })} /></label>
        {problem && <p className="hr-warn">{problem === 'notice' ? tn('The earliest day for this kind is %d.', { d: dayLabel(earliest) }) : t(PROBLEM[problem])}</p>}
        <button className="btn btn-primary" disabled={busy || !f.from || !f.why.trim() || Boolean(problem)} onClick={go}>{days === 1 ? t('Send request (1 day)') : tn('Send request (%n days)', { n: days })}</button>
      </div>
    </section>
  )
}

function MyLeave({ l }: { l: Leave }) {
  const [busy, setBusy] = useState(false)
  return (
    <div className="hr-leave">
      <div className="hr-person-main">
        <b dir="auto">{range(l)} · {daysText(daysOf(l))}</b>
        <span className="muted small" dir="auto">{t(KIND_LABEL[l.kind])} · {l.why}</span>
        {l.answer && <span className="hr-day-why" dir="auto">{tn('HR: %r', { r: l.answer })}</span>}
      </div>
      <div className="hr-day-chips">
        <span className={`chip ${STATE_TONE[l.state]}`}>{t(STATE_LABEL[l.state])}</span>
        {l.state === 'pending' && <button className="btn btn-small btn-ghost" disabled={busy} onClick={async () => { setBusy(true); try { await staff.cancelLeave(l.id) } catch (e) { refused(e) } setBusy(false) }}>{t('Cancel')}</button>}
      </div>
    </div>
  )
}

/** One request for HR: accept turns its days into days off in the shifts (and uses the balance), decline leaves the shifts as they are. */
function LeaveRow({ l, all, rules, shifts, onShiftsSaved }: { l: Leave; all: Leave[]; rules: LeaveRules; shifts: Shifts; onShiftsSaved: (changed: Shifts) => void }) {
  const [busy, setBusy] = useState(false)
  const [answer, setAnswer] = useState('')
  const [open, setOpen] = useState(false)
  const [kind, setKind] = useState<LeaveKind>(l.kind)
  const days = daysOf(l)
  // The balance without this request, and what accepting it would leave.
  const bal = balanceOf(all, l.uid, rules, l.from, l.state === 'pending' ? l.id : undefined)
  const banked = kind === 'annual' || kind === 'casual' || kind === 'sick'
  const after = banked ? bal.left[kind] - days : 0 // shown only while the request waits
  async function setOff(off: boolean) {
    let p: Person = shifts[l.uid] ?? { name: l.name, plans: [], dates: {} }
    for (const d of leaveDates(l)) p = off ? withDate(p, d, null) : p.dates[d] === null ? withDate(p, d, undefined) : p
    await hr.savePerson(l.uid, p)
    onShiftsSaved({ [l.uid]: p })
  }
  async function decide(state: 'ok' | 'no' | 'cancelled') {
    setBusy(true)
    try {
      await staff.decideLeave(l.id, state, answer, state === 'ok' && kind !== l.kind ? { kind, days } : undefined)
      if (state === 'ok') {
        await setOff(true)
        // An absence already penalised by itself on these days (the request came late, or HR answered late) is taken back.
        const dropped = await hr.dropAutoAbsence(l.uid, leaveDates(l))
        if (dropped) {
          track('hr', 'hr.penalty_removed', { what: l.name, note: tn('%n automatic absence penalties taken back: days off accepted', { n: dropped }), ref: l.uid })
          showToast(tn('%n automatic absence penalties taken back.', { n: dropped }))
        }
      }
      if (state === 'cancelled') await setOff(false)
      track('hr', state === 'ok' ? 'hr.leave_ok' : 'hr.leave_no', { what: l.name, note: `${t(KIND_LABEL[kind])} ${l.from}${l.to !== l.from ? ` → ${l.to}` : ''} (${days})${state === 'cancelled' ? ' (cancelled)' : ''}${answer ? ` · ${answer}` : ''}`, ref: l.uid })
      setOpen(false)
    } catch (e) { refused(e) }
    setBusy(false)
  }
  const today = cairoNow().date
  const late = l.state === 'pending' && l.kind !== 'sick' && dateOf(l.at) > addDays(l.from, -noticeFor(rules, l.kind))
  return (
    <div className="hr-request">
      <Avatar uid={l.uid} name={l.name} size={36} />
      <div className="hr-person-main">
        <b dir="auto">{l.name}</b>
        <span className="muted small" dir="auto">{range(l)} · {daysText(days)} · {t(KIND_LABEL[l.kind])}</span>
        <span className="muted small">{tn('Left: casual %c · annual %a · sick %s', { c: bal.left.casual, a: bal.left.annual, s: bal.left.sick })}</span>
        <span className="hr-day-why" dir="auto">“{l.why}”</span>
        {late && <span className="hr-warn small">{t('Sent with less notice than this kind needs.')}</span>}
        {l.state !== 'pending' && <span className="muted small" dir="auto">{t(STATE_LABEL[l.state])}{l.byName ? ` · ${l.byName}` : ''}{l.decidedAt ? ` · ${dateLabel(l.decidedAt)}` : ''}{l.answer ? ` · ${l.answer}` : ''}</span>}
        {open && (
          <div className="hr-one">
            <label><span>{t('Count it as')}</span><select value={kind} onChange={(e) => setKind(e.target.value as LeaveKind)}>{ASK_KINDS.map((k) => <option key={k} value={k}>{t(KIND_LABEL[k])}</option>)}</select></label>
            <input className="hr-answer" placeholder={t('Answer (optional)')} value={answer} maxLength={500} dir="auto" onChange={(e) => setAnswer(e.target.value)} />
          </div>
        )}
        {open && banked && <span className={after < 0 ? 'hr-warn small' : 'muted small'}>{after < 0 ? tn('Accepting goes %n days over the balance.', { n: -after }) : tn('After accepting: %n days left.', { n: after })}</span>}
      </div>
      <div className="hr-day-acts">
        {l.state === 'pending' ? (
          open ? <>
            <button className="btn btn-small btn-ghost" disabled={busy} onClick={() => decide('no')}>{t('Decline')}</button>
            <button className="btn btn-small btn-primary" disabled={busy} onClick={() => decide('ok')}>{t('Accept')}</button>
          </> : <button className="btn btn-small btn-primary" onClick={() => setOpen(true)}>{t('Answer')}</button>
        ) : <>
          <span className={`chip ${STATE_TONE[l.state]}`}>{t(STATE_LABEL[l.state])}</span>
          {l.state === 'ok' && l.to >= today && <button className="btn btn-small btn-ghost" disabled={busy} onClick={() => decide('cancelled')}>{t('Cancel')}</button>}
        </>}
      </div>
    </div>
  )
}

const monthName = (i: number) => new Date(Date.UTC(2026, i, 15)).toLocaleDateString(locale(), { month: 'long', timeZone: 'UTC' })

/** 'Leave balances and rules': the yearly days, notice, when the year starts, and anyone's own numbers. */
function LeaveRulesSheet({ rules, people, all, onSaved, onClose }: { rules: LeaveRules; people: { uid: string; name: string }[]; all: Leave[] | null; onSaved: (r: LeaveRules) => void; onClose: () => void }) {
  const [r, setR] = useState<LeaveRules>(rules)
  const [busy, setBusy] = useState(false)
  const today = cairoNow().date
  const n = (v: string, max: number) => Math.min(max, Math.max(0, Math.round(Number(v) || 0)))
  const num = (k: 'annual' | 'casual' | 'sick' | 'casualNotice' | 'annualNotice', label: string, max: number) => (
    <label><span>{t(label)}</span><input type="number" min="0" max={max} inputMode="numeric" value={r[k]} onChange={(e) => setR({ ...r, [k]: n(e.target.value, max) })} /></label>
  )
  const [mm, dd] = r.yearStart.split('-')
  const own = (uid: string, b: keyof Banks, v: string) => {
    const cur = { ...(r.people[uid] ?? {}) }
    if (v === '') delete cur[b]
    else cur[b] = n(v, 365)
    const peopleNext = { ...r.people, [uid]: cur }
    if (!Object.keys(cur).length) delete peopleNext[uid]
    setR({ ...r, people: peopleNext })
  }
  async function save() {
    setBusy(true)
    try {
      await leaveRules.save(r)
      onSaved(r)
      track('hr', 'hr.leave_rules', { what: tn('Annual %a, casual %c, sick %s', { a: r.annual, c: r.casual, s: r.sick }), note: `notice casual ${r.casualNotice}d, annual ${r.annualNotice}d · year from ${r.yearStart} · ${Object.keys(r.people).length} own` })
      showToast(t('Saved.'))
      onClose()
    } catch (e) { refused(e) }
    setBusy(false)
  }
  return (
    <Sheet title={t('Leave balances and rules')} onClose={onClose} wide footer={<button className="btn btn-primary" disabled={busy} onClick={save}>{t('Save')}</button>}>
      <div className="form">
        <p className="hint">{t('Casual days are part of the annual days: with 21 annual and 10 casual, someone can take up to 10 casual days and 21 days in all. Sick days are their own.')}</p>
        <div className="hr-one">
          {num('annual', 'Annual days a year', 365)}
          {num('casual', 'Casual days (part of annual)', 365)}
          {num('sick', 'Sick days a year', 365)}
        </div>
        <div className="hr-one">
          {num('casualNotice', 'Casual: days of notice', 60)}
          {num('annualNotice', 'Annual: days of notice', 60)}
        </div>
        <div className="hr-one">
          <label><span>{t('Leave year starts')}</span><select value={mm} onChange={(e) => setR({ ...r, yearStart: `${e.target.value}-${Number(dd) > 28 ? '01' : dd}` })}>{Array.from({ length: 12 }, (_, i) => <option key={i} value={String(i + 1).padStart(2, '0')}>{monthName(i)}</option>)}</select></label>
          <label><span>{t('Day')}</span><select value={dd} onChange={(e) => setR({ ...r, yearStart: `${mm}-${e.target.value}` })}>{Array.from({ length: 28 }, (_, i) => String(i + 1).padStart(2, '0')).map((d) => <option key={d} value={d}>{Number(d)}</option>)}</select></label>
        </div>
        <p className="hint">{t('Balances start again each leave year. Unused days do not carry over. Sick leave needs no notice and can cover the last 7 days. Unpaid leave needs the casual notice and uses no balance.')}</p>
        <section className="hr-off-box">
          <h3>{t('Different days for one person')}</h3>
          <p className="hint">{t('Leave a box empty to use the numbers above.')}</p>
          {!people.length ? <p className="muted small">{t('Nobody has joined yet.')}</p> : (
            <div className="hr-own-list">
              {people.map((p) => {
                const bal = all ? balanceOf(all, p.uid, r, today) : null
                return (
                  <div key={p.uid} className="hr-own">
                    <div className="hr-own-who"><Avatar uid={p.uid} name={p.name} size={28} /><b dir="auto">{p.name}</b>{bal && <small className="muted">{tn('Left: casual %c · annual %a · sick %s', { c: bal.left.casual, a: bal.left.annual, s: bal.left.sick })}</small>}</div>
                    <div className="hr-own-nums">
                      {BANKS.map((b) => (
                        <label key={b}><span>{t(b === 'annual' ? 'Annual' : b === 'casual' ? 'Casual' : 'Sick')}</span><input type="number" min="0" max="365" inputMode="numeric" placeholder={String(r[b])} value={r.people[p.uid]?.[b] ?? ''} onChange={(e) => own(p.uid, b, e.target.value)} /></label>
                      ))}
                    </div>
                  </div>
                )
              })}
            </div>
          )}
        </section>
      </div>
    </Sheet>
  )
}

// ---------- Employee files ----------

export function StaffFiles({ people, all, shifts, grace, rules }: { people: { uid: string; name: string }[]; all: Leave[] | null; shifts: Shifts; grace: number; rules: LeaveRules }) {
  const [open, setOpen] = useState<{ uid: string; name: string } | null>(null)
  const today = cairoNow().date
  if (!people.length) return <Empty icon="users" text={t('Nobody has joined yet.')} />
  return (
    <>
      <p className="hint">{t('Each person’s details, salary, start date and a record of notes, warnings and praise. Only people who can manage HR see these files.')}</p>
      <div className="hr-list">
        {people.map((p) => (
          <button key={p.uid} className="hr-person" onClick={() => setOpen(p)}>
            <Avatar uid={p.uid} name={p.name} size={40} />
            <div className="hr-person-main"><b dir="auto">{p.name}</b>{all && <span className="muted small">{(({ left }) => tn('Left: casual %c · annual %a · sick %s', { c: left.casual, a: left.annual, s: left.sick }))(balanceOf(all, p.uid, rules, today))}</span>}</div>
            <span className="muted small">{t('Open file')}</span>
          </button>
        ))}
      </div>
      {open && <StaffFile uid={open.uid} name={open.name} all={all ?? []} rules={rules} person={shifts[open.uid]} grace={grace} onClose={() => setOpen(null)} />}
    </>
  )
}

function StaffFile({ uid, name, all, rules, person, grace, onClose }: { uid: string; name: string; all: Leave[]; rules: LeaveRules; person?: Person; grace: number; onClose: () => void }) {
  const [s, setS] = useState<Staff | null>(null)
  const [reviewing, setReviewing] = useState<Review | { q: string } | null>(null)
  const [busy, setBusy] = useState(false)
  const [note, setNote] = useState({ kind: 'note' as NoteKind, text: '' })
  useEffect(() => { staff.loadStaff(uid, name).then(setS, (e) => { refused(e); onClose() }) }, [uid, name]) // eslint-disable-line react-hooks/exhaustive-deps
  if (!s) return <Sheet title={name} onClose={onClose}><p className="muted">{t('Loading…')}</p></Sheet>
  const bal = balanceOf(all, uid, rules, cairoNow().date)
  const ten = tenure(s.startDate)
  const field = (k: 'title' | 'phone' | 'nationalId' | 'address' | 'emergency', label: string, type = 'text') => (
    <label><span>{t(label)}</span><input type={type} dir="auto" value={s[k]} onChange={(e) => setS({ ...s, [k]: e.target.value })} /></label>
  )
  async function save() {
    setBusy(true)
    try {
      await staff.saveStaff(uid, { ...s!, name })
      track('hr', 'hr.file', { what: name, ref: uid })
      showToast(t('Saved.'))
    } catch (e) { refused(e) }
    setBusy(false)
  }
  async function addNote() {
    setBusy(true)
    try {
      const n = await staff.addNote(uid, name, note.kind, note.text)
      setS({ ...s!, notes: [...s!.notes, n] })
      track('hr', 'hr.note', { what: name, note: `${NOTE_LABEL[note.kind]}: ${note.text}`, ref: uid })
      setNote({ kind: 'note', text: '' })
    } catch (e) { refused(e) }
    setBusy(false)
  }
  return (
    <Sheet title={name} onClose={onClose} footer={<button className="btn btn-primary" disabled={busy} onClick={save}>{t('Save file')}</button>}>
      <div className="form">
        <div className="hr-file-top">
          <Avatar uid={uid} name={name} size={56} />
          <div className="hr-day-chips">
            {ten && <span className="chip chip-info">{tn('With us %y y %m m', { y: ten.y, m: ten.m })}</span>}
          </div>
        </div>
        <Balances bal={bal} compact />
        <div className="hr-one">
          {field('title', 'Job title')}
          <label><span>{t('Start date')}</span><input type="date" value={s.startDate} onChange={(e) => setS({ ...s, startDate: e.target.value })} /></label>
        </div>
        <div className="hr-one">
          {field('phone', 'Phone', 'tel')}
          {field('nationalId', 'National ID')}
        </div>
        {field('address', 'Address')}
        {field('emergency', 'Emergency contact')}
        <label><span>{t('Monthly salary (EGP)')}</span><input type="number" min="0" inputMode="decimal" value={s.salary || ''} onChange={(e) => setS({ ...s, salary: Number(e.target.value) || 0 })} /></label>
        <section className="hr-off-box">
          <h3>{t('Notes, warnings and praise')}</h3>
          {!s.notes.length && <p className="muted small">{t('Nothing written yet.')}</p>}
          {[...s.notes].reverse().map((n, i) => (
            <div key={n.at + '-' + i} className="hr-note">
              <span className={`chip ${NOTE_TONE[n.kind]}`}>{t(NOTE_LABEL[n.kind])}</span>
              <span dir="auto">{n.text}</span>
              <small className="muted" dir="auto">{dateLabel(n.at)} · {n.byName}</small>
            </div>
          ))}
          <div className="hr-one">
            <label><span>{t('Kind')}</span><select value={note.kind} onChange={(e) => setNote({ ...note, kind: e.target.value as NoteKind })}>{NOTE_KINDS.map((k) => <option key={k} value={k}>{t(NOTE_LABEL[k])}</option>)}</select></label>
          </div>
          <textarea rows={2} maxLength={1000} dir="auto" placeholder={t('What happened?')} value={note.text} onChange={(e) => setNote({ ...note, text: e.target.value })} />
          <button className="btn" disabled={busy || !note.text.trim()} onClick={addNote}>{t('Add to the file')}</button>
        </section>
        <section className="hr-off-box">
          <h3>{t('Quarterly reviews')}</h3>
          {!s.reviews.some((r) => r.q === prevQuarter(quarterOf(cairoNow().date))) && <p className="banner" dir="auto">{tn('No review for %q yet.', { q: quarterText(prevQuarter(quarterOf(cairoNow().date))) })}</p>}
          {s.reviews.map((r) => (
            <button key={r.q} className="hr-review-row" onClick={() => setReviewing(r)}>
              <b>{quarterText(r.q)}</b>
              <Stars n={r.overall} />
              <small className="muted" dir="auto">{dateLabel(r.at)} · {r.byName}</small>
            </button>
          ))}
          <button className="btn" onClick={() => setReviewing({ q: s.reviews.some((r) => r.q === prevQuarter(quarterOf(cairoNow().date))) ? quarterOf(cairoNow().date) : prevQuarter(quarterOf(cairoNow().date)) })}>{t('New review')}</button>
        </section>
      </div>
      {reviewing && <ReviewSheet uid={uid} name={name} person={person} grace={grace} start={reviewing} have={s.reviews} onClose={() => setReviewing(null)} onSaved={(reviews) => { setS({ ...s, reviews }); setReviewing(null) }} />}
    </Sheet>
  )
}

// ---------- Quarterly reviews ----------

const CRIT_LABEL: Record<Criterion, [string, string]> = {
  attendance: ['Attendance and time', 'Comes on time, rarely absent, clocks in and out.'],
  work: ['Quality of work', 'Knows the products, careful, few mistakes.'],
  customers: ['Customers and sales', 'Helps customers well, closes sales, follows up.'],
  team: ['Teamwork', 'Helps others, easy to work with, shares what they know.'],
  rules: ['Follows the rules', 'Keeps the shop rules, honest with money and stock.'],
}
const SCORE_LABEL = ['', 'Poor', 'Needs work', 'Good', 'Very good', 'Excellent']
const quarterText = (q: string) => tn('Q%n %y', { n: q.slice(-1), y: q.slice(0, 4) })

function Stars({ n }: { n: number }) {
  return <span className="hr-stars" title={String(n)}>{[1, 2, 3, 4, 5].map((i) => <span key={i} className={i <= Math.round(n) ? 'on' : ''}>★</span>)}<b>{n ? n.toFixed(1) : '—'}</b></span>
}

/** Scores 1-5 for each criterion, what went well, what to improve and goals; the quarter's attendance is shown to help. */
function ReviewSheet({ uid, name, person, grace, start, have, onClose, onSaved }: { uid: string; name: string; person?: Person; grace: number; start: Review | { q: string }; have: Review[]; onClose: () => void; onSaved: (r: Review[]) => void }) {
  const now = quarterOf(cairoNow().date)
  const [q, setQ] = useState(start.q)
  const old = have.find((r) => r.q === q)
  const [f, setF] = useState(() => ({ scores: old?.scores ?? {}, good: old?.good ?? '', improve: old?.improve ?? '', goals: old?.goals ?? '' }))
  const [att, setAtt] = useState<Totals | null>(null)
  const [busy, setBusy] = useState(false)
  useEffect(() => {
    const o = have.find((r) => r.q === q)
    setF({ scores: o?.scores ?? {}, good: o?.good ?? '', improve: o?.improve ?? '', goals: o?.goals ?? '' })
    let live = true
    setAtt(null)
    const months = quarterMonths(q).filter((m) => m <= cairoNow().date.slice(0, 7))
    Promise.all(months.map((m) => hr.loadMonth(uid, m).then((x) => judgeMonth(m, person, x, grace).totals))).then((list) => {
      if (!live) return
      const sum = (k: keyof Totals) => list.reduce((a, x) => a + (x[k] as number), 0)
      setAtt({ ...list[0], scheduled: sum('scheduled'), present: sum('present'), absent: sum('absent'), lateDays: sum('lateDays'), lateMin: sum('lateMin'), earlyDays: sum('earlyDays'), earlyMin: sum('earlyMin'), overtimeMin: sum('overtimeMin'), otDays: sum('otDays'), pens: { EGP: list.reduce((a, x) => a + x.pens.EGP, 0), hours: list.reduce((a, x) => a + x.pens.hours, 0), days: list.reduce((a, x) => a + x.pens.days, 0) } })
    }, () => live && setAtt(null))
    return () => { live = false }
  }, [q]) // eslint-disable-line react-hooks/exhaustive-deps
  const quarters = [now, prevQuarter(now), prevQuarter(prevQuarter(now)), prevQuarter(prevQuarter(prevQuarter(now)))]
  const overall = overallOf(f.scores)
  async function save() {
    setBusy(true)
    try {
      const reviews = await staff.saveReview(uid, name, { q, ...f })
      track('hr', 'hr.review', { what: name, note: `${q}: ${overall.toFixed(1)} / 5`, ref: uid })
      showToast(t('Saved.'))
      onSaved(reviews)
    } catch (e) { refused(e) }
    setBusy(false)
  }
  const pens = att ? [att.pens.EGP ? `${att.pens.EGP} ${t('EGP')}` : '', att.pens.hours ? tn('%n hours', { n: att.pens.hours }) : '', att.pens.days ? tn('%n days', { n: att.pens.days }) : ''].filter(Boolean).join(' · ') : ''
  return (
    <Sheet title={`${t('Quarterly review')} · ${name}`} onClose={onClose} footer={<button className="btn btn-primary" disabled={busy || !overall} onClick={save}>{old ? t('Save changes') : t('Save review')}</button>}>
      <div className="form">
        <label><span>{t('Quarter')}</span><select value={q} onChange={(e) => setQ(e.target.value)}>{quarters.map((x) => <option key={x} value={x}>{quarterText(x)}{have.some((r) => r.q === x) ? ` · ${t('done')}` : ''}</option>)}</select></label>
        <section className="hr-off-box">
          <h3>{t('Attendance this quarter')}</h3>
          {!att ? <p className="muted small">{t('Loading…')}</p> : (
            <div className="hr-day-chips hr-review-att">
              <span className="chip">{tn('Present %a of %b days', { a: att.present, b: att.scheduled })}</span>
              <span className={`chip ${att.absent ? 'chip-bad' : ''}`}>{tn('Absent %n', { n: att.absent })}</span>
              <span className={`chip ${att.lateDays ? 'chip-bad' : ''}`}>{tn('Late %n times · %m', { n: att.lateDays, m: hm(att.lateMin) })}</span>
              <span className={`chip ${att.earlyDays ? 'chip-warn' : ''}`}>{tn('Left early %n times', { n: att.earlyDays })}</span>
              {att.overtimeMin > 0 && <span className="chip chip-good">{tn('+%m overtime', { m: hm(att.overtimeMin) })}</span>}
              {pens && <span className="chip chip-bad">{tn('Penalties: %p', { p: pens })}</span>}
            </div>
          )}
        </section>
        {CRITERIA.map((c) => (
          <div key={c} className="hr-crit">
            <div><b>{t(CRIT_LABEL[c][0])}</b><small className="muted">{t(CRIT_LABEL[c][1])}</small></div>
            <div className="hr-score" role="radiogroup" aria-label={t(CRIT_LABEL[c][0])}>
              {[1, 2, 3, 4, 5].map((n) => <button key={n} type="button" role="radio" aria-checked={f.scores[c] === n} title={t(SCORE_LABEL[n])} className={f.scores[c] === n ? 'on' : ''} onClick={() => setF({ ...f, scores: { ...f.scores, [c]: n } })}>{n}</button>)}
            </div>
          </div>
        ))}
        <p className="hr-overall">{t('Overall')}: <Stars n={overall} /></p>
        <label><span>{t('What went well')}</span><textarea rows={2} maxLength={1000} dir="auto" value={f.good} onChange={(e) => setF({ ...f, good: e.target.value })} /></label>
        <label><span>{t('What to improve')}</span><textarea rows={2} maxLength={1000} dir="auto" value={f.improve} onChange={(e) => setF({ ...f, improve: e.target.value })} /></label>
        <label><span>{t('Goals for next quarter')}</span><textarea rows={2} maxLength={1000} dir="auto" value={f.goals} onChange={(e) => setF({ ...f, goals: e.target.value })} /></label>
        <p className="hint">{t('1 Poor · 2 Needs work · 3 Good · 4 Very good · 5 Excellent. Only people who can manage HR see reviews.')}</p>
      </div>
    </Sheet>
  )
}
