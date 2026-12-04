import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { track } from '../data/activity'
import { addDays, cairoNow } from '../data/logic'
import { hr, type Penalty, type Unit } from '../data/hr'
import {
  cleanPenaltyRules, monthsIn, newRuleId, penaltyRules, stepFor, timesBefore, DEFAULT_PENALTY_RULES, MAX_RULES, MAX_STEPS, TRIGGERS, WINDOWS,
  type AutoRun, type AutoSettings, type PenaltyRules, type Rule, type Step, type Trigger,
} from '../data/penalties'
import { locale, t, tn } from '../i18n'
import { Sheet } from './Sheet'
import { Icon, showToast } from './ui'
import { printSheet } from './hrPrint'

const refused = (e: unknown) => {
  console.error(e)
  showToast(/permission/i.test(String(e)) ? t('Your role does not allow this. Make sure the latest rules are published in Firebase.') : t('Could not save. Check the connection and try again.'))
}

export const TRIGGER_LABEL: Record<Trigger, string> = { '': 'Given by hand', absent: 'From attendance: absent', late: 'From attendance: late', early: 'From attendance: left early', noOut: 'From attendance: no clock-out', lateTimes: 'From attendance: late several times in a month' }
const TIMES = ['1st time', '2nd time', '3rd time', '4th time and after']
const fraction = (n: number) => {
  const whole = Math.floor(n)
  const part = n - whole
  const f = part === 0.25 ? '¼' : part === 0.5 ? '½' : part === 0.75 ? '¾' : ''
  return f ? `${whole || ''}${f}` : String(n)
}
/** "Warning", "½ day", "3 days", "1 hour", "200 EGP". */
export function stepText(s: Step): string {
  if (s.warn) return t('Warning')
  if (s.unit === 'EGP') return `${s.amount.toLocaleString(locale())} ${t('EGP')}`
  const many = s.amount > 1
  return `${fraction(s.amount)} ${t(s.unit === 'days' ? (many ? 'days' : 'day') : many ? 'hours' : 'hour')}`
}
const ruleName = (r: Rule) => t(r.name)
const minutesText = (r: Rule) => (r.to ? tn('%a to %b minutes late', { a: r.from, b: r.to }) : tn('More than %a minutes late', { a: Math.max(0, r.from - 1) }))
const earlyText = (r: Rule) => (r.to ? tn('Left %a to %b minutes early', { a: r.from, b: r.to }) : r.from > 1 ? tn('Left more than %a minutes early', { a: r.from - 1 }) : t('From attendance: left early'))
/** What an automatic rule is found from, in words. */
export const whenText = (r: Rule) => (r.when === 'late' ? minutesText(r) : r.when === 'early' ? earlyText(r) : r.when === 'lateTimes' ? tn('Late %n times in a month (on the %n time)', { n: r.from }) : t(TRIGGER_LABEL[r.when]))
const blankAuto = (): Rule => ({ id: newRuleId(), name: '', when: 'late', from: 1, to: 0, steps: [{ warn: true, amount: 0, unit: 'days' }, { warn: false, amount: 0.5, unit: 'days' }, { warn: false, amount: 1, unit: 'days' }], on: true })

/** Rows of rules: the violation, where it comes from, and what it costs the 1st to 4th time. */
function RuleRows({ list, onPick, label }: { list: Rule[]; onPick?: (r: Rule) => void; label: string }) {
  const steps = (r: Rule) => Array.from({ length: MAX_STEPS }, (_, i) => (i < r.steps.length ? r.steps[i] : null))
  return (
    <div className="pr-table" role="table" aria-label={label}>
      <div className="pr-row pr-row-head" role="row">
        <span role="columnheader">{t('Violation')}</span>
        {TIMES.map((x) => <span key={x} role="columnheader">{t(x)}</span>)}
      </div>
      {list.map((r) => {
        const Tag = onPick ? 'button' : 'div'
        return (
          <Tag key={r.id} className={`pr-row${r.on ? '' : ' off'}`} role="row" onClick={onPick ? () => onPick(r) : undefined}>
            <span className="pr-name" role="cell">
              <b dir="auto">{ruleName(r)}</b>
              <small>
                {r.when ? <span className="pr-auto"><Icon name="clock" size={13} />{whenText(r)}</span> : <span>{t('Given by hand')}</span>}
                {!r.on && <span className="chip">{t('Not used')}</span>}
              </small>
            </span>
            {steps(r).map((s, i) => (
              <span key={i} role="cell" className={`pr-step${!s ? ' same' : s.warn ? ' warn' : ''}`} data-time={t(TIMES[i])}>
                {s ? stepText(s) : t('same')}
              </span>
            ))}
          </Tag>
        )
      })}
    </div>
  )
}

// ---------- The rules page ----------

/** HR > Penalty rules: everyone who clocks in reads it; 'Penalty rules' changes it. */
export function PenaltyRulesBoard({ rules, canEdit, canAuto, people, onSaved }: { rules: PenaltyRules; canEdit: boolean; canAuto: boolean; people: { uid: string; name: string }[]; onSaved: (r: PenaltyRules) => void }) {
  const [editing, setEditing] = useState<Rule | null>(null)
  const [head, setHead] = useState({ window: rules.window, cap: rules.cap })
  const [busy, setBusy] = useState(false)
  const [printing, setPrinting] = useState(false)
  useEffect(() => setHead({ window: rules.window, cap: rules.cap }), [rules.window, rules.cap])
  useEffect(() => {
    if (!printing) return
    const id = requestAnimationFrame(() => printSheet('penalty-rules', () => setPrinting(false), false))
    return () => cancelAnimationFrame(id)
  }, [printing])

  async function save(next: PenaltyRules, what: string) {
    setBusy(true)
    try {
      const clean = cleanPenaltyRules(next)
      await penaltyRules.save(clean)
      onSaved(clean)
      track('hr', 'hr.penalty_rules', { what, note: tn('%n rules · repeats count %w days · cap %c days a month', { n: clean.list.length, w: clean.window, c: clean.cap }) })
      showToast(t('Saved.'))
      setBusy(false)
      return true
    } catch (e) { refused(e) }
    setBusy(false)
    return false
  }
  const changedHead = head.window !== rules.window || head.cap !== rules.cap
  const active = rules.list.filter((r) => r.on)
  const steps = (r: Rule) => Array.from({ length: MAX_STEPS }, (_, i) => (i < r.steps.length ? r.steps[i] : null))
  const AUTO_FIRST = (r: Rule) => (r.when ? 0 : 1)
  active.sort((x, y) => AUTO_FIRST(x) - AUTO_FIRST(y))

  return (
    <div className="pr">
      {printing && createPortal(
        <div className="ticket-print hr-paper">
          <h1>{t('Penalty rules')}</h1>
          <table>
            <thead><tr><th>{t('Violation')}</th>{TIMES.map((x) => <th key={x}>{t(x)}</th>)}</tr></thead>
            <tbody>{active.map((r) => <tr key={r.id}><th dir="auto">{ruleName(r)}</th>{steps(r).map((s, i) => <td key={i}>{s ? stepText(s) : stepText(r.steps[r.steps.length - 1])}</td>)}</tr>)}</tbody>
          </table>
          <p>{tn('Repeats count for %w days. Penalties are recorded during the month and taken off the salary at the end of the month, up to %c days of pay a month. Each person can reply to a penalty before HR decides. Printed %d.', { w: rules.window, c: rules.cap, d: cairoNow().date })}</p>
        </div>, document.body)}

      <section className="pr-intro">
        <div className="pr-intro-text">
          <h2>{t('Penalty rules')}</h2>
          <p>{t('The shop\'s penalty list. A penalty grows each time the same thing happens again. Penalties are recorded during the month and taken off the salary at the end of the month.')}</p>
        </div>
        <div className="pr-facts">
          <label className="pr-fact">
            <span>{t('Repeats count for')}</span>
            {canEdit ? (
              <select value={head.window} onChange={(e) => setHead({ ...head, window: Number(e.target.value) })}>
                {[...new Set([...WINDOWS, head.window])].sort((a, b) => a - b).map((w) => <option key={w} value={w}>{w === 365 ? t('1 year') : tn('%n days', { n: w })}</option>)}
              </select>
            ) : <b>{rules.window === 365 ? t('1 year') : tn('%n days', { n: rules.window })}</b>}
          </label>
          <label className="pr-fact">
            <span>{t('Most taken off in a month')}</span>
            {canEdit ? (
              <span className="pr-cap"><input type="number" min="0" max="31" step="0.5" inputMode="decimal" value={head.cap} onChange={(e) => setHead({ ...head, cap: Math.min(31, Math.max(0, Number(e.target.value) || 0)) })} /> {t('days')}</span>
            ) : <b>{tn('%n days of pay', { n: rules.cap })}</b>}
          </label>
          {canEdit && changedHead && <button className="btn btn-primary btn-small" disabled={busy} onClick={() => save({ ...rules, ...head }, t('Repeat window and monthly cap'))}>{t('Save')}</button>}
        </div>
        <div className="pr-tools">
          <button className="btn btn-small" onClick={() => setPrinting(true)}><Icon name="print" size={16} />{t('Print for the shop')}</button>
        </div>
      </section>

      <AutoPenalties rules={rules} people={people} canEdit={canAuto} canRules={canEdit || canAuto} onEditRule={setEditing} onSaved={onSaved} />

      <div className="pr-hand-head">
        <h3>{t('Penalties given by hand')}</h3>
        {canEdit && <button className="btn btn-small btn-primary" disabled={rules.list.length >= MAX_RULES} onClick={() => setEditing({ ...blankAuto(), when: '', from: 0 })}><Icon name="plus" size={16} />{t('Add a rule')}</button>}
      </div>
      <RuleRows list={rules.list.filter((r) => !r.when)} onPick={canEdit ? setEditing : undefined} label={t('Penalties given by hand')} />
      <p className="hint">{t('These are given by hand from a person\'s month (Report). Following the labour law, each person can reply to a penalty before HR keeps or cancels it.')}</p>
      {canEdit && <p className="hint">
        <button className="btn btn-small btn-ghost" disabled={busy} onClick={() => { if (confirm(t('Put back the starting list? Your changes to the list are lost.'))) void save(structuredClone(DEFAULT_PENALTY_RULES), t('Starting list put back')) }}>{t('Put back the starting list')}</button>
      </p>}

      {editing && <RuleEditor rule={editing} isNew={!rules.list.some((x) => x.id === editing.id)} busy={busy} auto={Boolean(editing.when)} canHand={canEdit} onClose={() => setEditing(null)}
        onSave={async (r) => {
          const list = rules.list.some((x) => x.id === r.id) ? rules.list.map((x) => (x.id === r.id ? r : x)) : [...rules.list, r]
          if (await save({ ...rules, list }, r.name)) setEditing(null)
        }}
        onDelete={async () => {
          if (!confirm(t('Delete this rule? Penalties already given stay as they are.'))) return
          if (await save({ ...rules, list: rules.list.filter((x) => x.id !== editing.id) }, tn('Deleted: %n', { n: editing.name }))) setEditing(null)
        }} />}
    </div>
  )
}

const UNIT_OPTIONS: { v: 'warn' | Unit; label: string }[] = [{ v: 'warn', label: 'Warning' }, { v: 'hours', label: 'Hours of pay' }, { v: 'days', label: 'Days of pay' }, { v: 'EGP', label: 'EGP' }]

function RuleEditor({ rule, isNew, busy, auto, canHand, onSave, onDelete, onClose }: { rule: Rule; isNew: boolean; busy: boolean; auto: boolean; canHand: boolean; onSave: (r: Rule) => void; onDelete: () => void; onClose: () => void }) {
  const [r, setR] = useState<Rule>({ ...rule, name: rule.name ? t(rule.name) : '' })
  const setStep = (i: number, s: Step) => setR({ ...r, steps: r.steps.map((x, j) => (j === i ? s : x)) })
  function done() {
    if (!r.name.trim()) return showToast(t('Type what the violation is.'))
    if ((r.when === 'late' || r.when === 'early') && r.to && r.to < r.from) return showToast(t('The minutes must go from low to high.'))
    if (r.steps.some((s) => !s.warn && !(s.amount > 0))) return showToast(t('Type how much for each time, or make it a warning.'))
    onSave(r)
  }
  return (
    <Sheet title={isNew ? t(auto ? 'Add an automatic rule' : 'Add a rule') : t('Change rule')} onClose={onClose} footer={<>
      {!isNew && <button className="btn btn-ghost pr-del" disabled={busy} onClick={onDelete}>{t('Delete')}</button>}
      <button className="btn btn-primary" disabled={busy} onClick={done}>{t('Save')}</button>
    </>}>
      <div className="form">
        <label><span>{t('Violation')}</span><input value={r.name} dir="auto" maxLength={200} onChange={(e) => setR({ ...r, name: e.target.value })} placeholder={t('For example: Late up to 15 minutes')} autoFocus={isNew} /></label>
        <label><span>{t('Found from')}</span>
          <select value={r.when} onChange={(e) => { const when = e.target.value as Trigger; setR({ ...r, when, from: when === 'late' ? r.from || 1 : when === 'lateTimes' ? r.from || 3 : when === 'early' ? r.from : 0, to: when === 'late' || when === 'early' ? r.to : 0 }) }}>
            {TRIGGERS.filter((x) => (isNew ? (auto ? x !== '' : x === '') : x !== '' || canHand)).map((x) => <option key={x} value={x}>{t(TRIGGER_LABEL[x])}</option>)}
          </select>
        </label>
        {(r.when === 'late' || r.when === 'early') && (
          <div className="hr-one">
            <label><span>{t(r.when === 'late' ? 'Late from (minutes)' : 'Early from (minutes)')}</span><input type="number" min="0" max="1440" inputMode="numeric" value={r.from} onChange={(e) => setR({ ...r, from: Math.max(0, Math.round(Number(e.target.value) || 0)) })} /></label>
            <label><span>{t('Up to (minutes, empty = no end)')}</span><input type="number" min="0" max="1440" inputMode="numeric" value={r.to || ''} onChange={(e) => setR({ ...r, to: Math.max(0, Math.round(Number(e.target.value) || 0)) })} /></label>
          </div>
        )}
        {r.when === 'lateTimes' && (
          <label><span>{t('On which late arrival in the month')}</span><input type="number" min="1" max="31" inputMode="numeric" value={r.from} onChange={(e) => setR({ ...r, from: Math.min(31, Math.max(1, Math.round(Number(e.target.value) || 1))) })} /></label>
        )}
        {r.when && <p className="hint">{t(r.when === 'late' || r.when === 'early' ? 'Minutes counted after the grace minutes. Add one rule for each range (for example 1 to 15, 16 to 30, more than 30).' : r.when === 'lateTimes' ? 'Added once a month, on that late arrival (for example 3 = the 3rd time late this month), on top of the late penalty of that day.' : r.when === 'absent' ? 'A shift day with no clock-in, no accepted day off and no waiting request.' : 'They forgot to clock out and were clocked out by themselves at midnight.')}</p>}
        <div className="pr-steps">
          <span className="pr-steps-label">{t('What it costs each time')}</span>
          {r.steps.map((s, i) => (
            <div key={i} className="pr-step-edit">
              <span className="pr-step-n">{t(TIMES[Math.min(i, 3)])}{i === r.steps.length - 1 && i < 3 && <small className="muted"> · {t('and after')}</small>}</span>
              <select value={s.warn ? 'warn' : s.unit} aria-label={t('Kind')} onChange={(e) => { const v = e.target.value; setStep(i, v === 'warn' ? { warn: true, amount: 0, unit: 'days' } : { warn: false, amount: s.amount || 1, unit: v as Unit }) }}>
                {UNIT_OPTIONS.map((o) => <option key={o.v} value={o.v}>{t(o.label)}</option>)}
              </select>
              {!s.warn && <input type="number" min="0" step={s.unit === 'EGP' ? 50 : 0.25} inputMode="decimal" aria-label={t('Amount')} value={s.amount || ''} onChange={(e) => setStep(i, { ...s, amount: Number(e.target.value) || 0 })} />}
              {r.steps.length > 1 && i === r.steps.length - 1 && <button className="icon-btn" aria-label={t('Remove')} title={t('Remove')} onClick={() => setR({ ...r, steps: r.steps.slice(0, -1) })}><Icon name="close" size={18} /></button>}
            </div>
          ))}
          {r.steps.length < MAX_STEPS && <button className="btn btn-small btn-ghost" onClick={() => setR({ ...r, steps: [...r.steps, { ...r.steps[r.steps.length - 1] }] })}><Icon name="plus" size={16} />{t('Add the next time')}</button>}
          <p className="hint">{t('The last line is used for every time after it. Quarter days are fine: 0.25 is a quarter of a day\'s pay.')}</p>
        </div>
        <label className="check"><input type="checkbox" checked={r.on} onChange={(e) => setR({ ...r, on: e.target.checked })} /><span>{t('In use')}</span></label>
      </div>
    </Sheet>
  )
}

// ---------- Giving a penalty from the rules ----------

export type GivePen = Omit<Penalty, 'at' | 'by' | 'byName'>

/**
 * 'Give a penalty' in a person's month: pick a rule and the app counts how many times they had it in the repeat
 * window (reading their months in it, a few documents) and fills in what this time costs. Or type one by hand.
 */
export function GivePenalty({ uid, month, rules, onGive, busy, bare }: { uid: string; month?: string; rules: PenaltyRules; onGive: (p: GivePen) => Promise<boolean>; busy: boolean; bare?: boolean }) {
  const today = cairoNow().date
  const [ruleId, setRuleId] = useState('')
  // Without a month (the quick Add penalty pop-up): any day up to today, starting on today.
  const [date, setDate] = useState(!month || month === today.slice(0, 7) ? today : `${month}-01`)
  const [times, setTimes] = useState<number | null>(null)
  const [hand, setHand] = useState<{ warn: boolean; amount: string; unit: Unit }>({ warn: false, amount: '', unit: 'days' })
  const [reason, setReason] = useState('')
  const rule = rules.list.find((r) => r.id === ruleId)
  useEffect(() => {
    if (!rule) { setTimes(null); return }
    let live = true
    setTimes(null)
    Promise.all(monthsIn(date, rules.window).map((m) => hr.loadMonth(uid, m).catch(() => undefined)))
      .then((list) => { if (live) setTimes(timesBefore(list.flatMap((m) => m?.pens ?? []), rule.id, date, rules.window)) })
    return () => { live = false }
  }, [rule, date, uid, rules.window])
  const step = rule && times !== null ? stepFor(rule, times) : null
  async function give() {
    if (rule) {
      if (!step) return
      const ok = await onGive({ date, amount: step.amount, unit: step.unit, ...(step.warn ? { warn: true } : {}), rule: rule.id, step: times ?? 0, reason: [t(rule.name), reason.trim()].filter(Boolean).join(' · ') })
      if (ok) { setReason(''); setTimes((n) => (n ?? 0) + 1) }
      return
    }
    const amount = Number(hand.amount)
    if (!hand.warn && !(amount > 0)) return showToast(t('Type how much.'))
    if (!reason.trim()) return showToast(t('Type the reason.'))
    const ok = await onGive({ date, amount: hand.warn ? 0 : amount, unit: hand.unit, ...(hand.warn ? { warn: true } : {}), reason })
    if (ok) { setReason(''); setHand({ ...hand, amount: '' }) }
  }
  return (
    <section className={`form pr-give${bare ? ' pr-give-bare' : ''}`}>
      {!bare && <h3>{t('Give a penalty')}</h3>}
      <div className="hr-one">
        <label><span>{t('Rule')}</span>
          <select value={ruleId} onChange={(e) => setRuleId(e.target.value)}>
            <option value="">{t('Other (type it)')}</option>
            {rules.list.filter((r) => r.on).map((r) => <option key={r.id} value={r.id}>{ruleName(r)}</option>)}
          </select>
        </label>
        <label><span>{t('Day')}</span><input type="date" value={date} min={month ? `${month}-01` : undefined} max={month ? `${month}-31` : today} onChange={(e) => e.target.value && setDate(e.target.value)} /></label>
      </div>
      {rule ? (
        <p className="pr-give-result">
          {times === null ? t('Counting earlier times…') : <>
            <span>{tn('Their %t in the last %w days', { t: t(TIMES[Math.min(times, 3)]), w: rules.window })}</span>
            <b>{stepText(step!)}</b>
          </>}
        </p>
      ) : (
        <div className="hr-one">
          <label><span>{t('Kind')}</span>
            <select value={hand.warn ? 'warn' : hand.unit} onChange={(e) => { const v = e.target.value; setHand(v === 'warn' ? { ...hand, warn: true } : { ...hand, warn: false, unit: v as Unit }) }}>
              {UNIT_OPTIONS.map((o) => <option key={o.v} value={o.v}>{t(o.label)}</option>)}
            </select>
          </label>
          {!hand.warn && <label><span>{t('Amount')}</span><input type="number" min="0" step={hand.unit === 'EGP' ? 50 : 0.25} inputMode="decimal" value={hand.amount} onChange={(e) => setHand({ ...hand, amount: e.target.value })} /></label>}
        </div>
      )}
      <label><span>{rule ? t('Note (optional, they see it)') : t('Reason (they see it)')}</span><input value={reason} dir="auto" onChange={(e) => setReason(e.target.value)} maxLength={400} /></label>
      <button className="btn btn-primary" disabled={busy || Boolean(rule && times === null)} onClick={give}>{rule && step?.warn ? t('Give the warning') : t('Give penalty')}</button>
    </section>
  )
}

/** How a given penalty reads: "Warning", "½ day", "2nd time". */
export const penText = (p: Penalty) => stepText({ warn: Boolean(p.warn), amount: p.amount, unit: p.unit })
export const timeText = (p: Penalty) => (p.rule ? t(TIMES[Math.min(p.step ?? 0, 3)]) : '')

// ---------- Automatic penalties ----------

const dayName = (date: string) => new Date(`${date}T12:00:00Z`).toLocaleDateString(locale(), { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' })
const atText = (ms: number) => new Date(ms).toLocaleString(locale(), { weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', timeZone: 'Africa/Cairo' })

/**
 * HR > Penalty rules > Automatic penalties ('Automatic penalties' permission). Each morning at 6 AM the system
 * checks yesterday for everyone with shifts and adds the penalties the rules above set. HR switches it on or off,
 * picks the first day, and leaves people out (owners, managers, someone on a trial week).
 */
export function AutoPenalties({ rules, people, canEdit, canRules, onEditRule, onSaved }: { rules: PenaltyRules; people: { uid: string; name: string }[]; canEdit: boolean; canRules: boolean; onEditRule: (r: Rule) => void; onSaved: (r: PenaltyRules) => void }) {
  const today = cairoNow().date
  const [a, setA] = useState<AutoSettings>(rules.auto)
  const [run, setRun] = useState<AutoRun | null | undefined>(undefined)
  const [busy, setBusy] = useState(false)
  const [picking, setPicking] = useState(false)
  useEffect(() => setA(rules.auto), [rules.auto])
  useEffect(() => { penaltyRules.autoRun().then(setRun, () => setRun(null)) }, [])
  const changed = a.on !== rules.auto.on || a.from !== rules.auto.from || a.skip.join() !== rules.auto.skip.join()
  const autoRules = rules.list.filter((r) => r.when)
  const left = people.filter((p) => a.skip.includes(p.uid))

  async function save() {
    const next = { ...a, from: a.on && !a.from ? today : a.from }
    setBusy(true)
    try {
      await penaltyRules.saveAuto(next)
      onSaved({ ...rules, auto: next })
      const what = next.on === rules.auto.on ? t('Automatic penalties changed') : next.on ? t('Automatic penalties switched on') : t('Automatic penalties switched off')
      track('hr', 'hr.penalty_rules', { what, note: [next.on ? tn('from %d', { d: next.from }) : '', left.length ? tn('%n people left out', { n: left.length }) : ''].filter(Boolean).join(' · ') })
      showToast(t('Saved.'))
    } catch (e) { refused(e) }
    setBusy(false)
  }

  return (
    <section className={`pr-autocard${rules.auto.on ? ' on' : ''}`}>
      <div className="pr-autohead">
        <span className="pr-autoicon"><Icon name="clock" size={20} /></span>
        <div>
          <h3>{t('Automatic penalties')} <span className={`chip ${rules.auto.on ? 'chip-good' : ''}`}>{t(rules.auto.on ? 'Switched on' : 'Switched off')}</span></h3>
          <p>{t('Every morning at 6 AM the system checks yesterday for everyone with shifts and adds the penalties the lines with a clock set. You can take back any of them from the person\'s month.')}</p>
        </div>
      </div>

      <div className="pr-autorules">
        <div className="pr-hand-head">
          <h4>{t('Automatic rules')}</h4>
          {canRules && <button className="btn btn-small btn-primary" disabled={rules.list.length >= MAX_RULES} onClick={() => onEditRule(blankAuto())}><Icon name="plus" size={16} />{t('Add an automatic rule')}</button>}
        </div>
        {autoRules.length ? <RuleRows list={autoRules} onPick={canRules ? onEditRule : undefined} label={t('Automatic rules')} /> : <p className="muted small">{t('No automatic rules yet, so nothing is added.')}</p>}
        {canRules && autoRules.length > 0 && <p className="hint">{t('Tap a rule to change it, stop using it or delete it.')}</p>}
        <p className="muted small">{t('Never counted: days off, accepted days off, excused days and excused minutes. An absence with a day-off request still waiting is left for you.')}</p>
      </div>

      {canEdit ? (
        <div className="pr-autoform">
          <label className="check"><input type="checkbox" checked={a.on} onChange={(e) => setA({ ...a, on: e.target.checked, from: e.target.checked && !a.from ? today : a.from })} /><span>{t('Add penalties automatically')}</span></label>
          <label className="pr-fact">
            <span>{t('Starting from')}</span>
            <input type="date" value={a.from} min={addDays(today, -7)} onChange={(e) => setA({ ...a, from: e.target.value })} disabled={!a.on} />
          </label>
          <div className="pr-fact">
            <span>{t('Left out')}</span>
            <button className="btn btn-small" onClick={() => setPicking(true)}>{left.length ? tn('%n people', { n: left.length }) : t('Nobody')}</button>
          </div>
          {changed && <button className="btn btn-primary btn-small" disabled={busy} onClick={save}>{t('Save')}</button>}
        </div>
      ) : (
        <p className="muted small">{rules.auto.on ? tn('On from %d.', { d: dayName(rules.auto.from) }) : t('Off. HR can switch it on.')}</p>
      )}

      <p className="pr-autorun small">
        <Icon name="check" size={14} />
        {run === undefined ? t('Loading…')
          : run ? tn('Last check: %d (checked %t) · %n added', { d: dayName(run.last), t: atText(run.at), n: run.added })
          : rules.auto.on ? tn('The first check is on the morning after %d.', { d: dayName(rules.auto.from) }) : t('Not checked yet.')}
      </p>

      {picking && (
        <Sheet title={t('Leave out of automatic penalties')} onClose={() => setPicking(false)} footer={<button className="btn btn-primary" onClick={() => setPicking(false)}>{t('Done')}</button>}>
          <div className="form">
            <p className="hint">{t('People ticked here never get automatic penalties. HR can still give them penalties by hand.')}</p>
            {!people.length && <p className="muted">{t('Nobody has shifts yet.')}</p>}
            {people.map((p) => (
              <label key={p.uid} className="check"><input type="checkbox" checked={a.skip.includes(p.uid)} onChange={(e) => setA({ ...a, skip: e.target.checked ? [...a.skip, p.uid] : a.skip.filter((x) => x !== p.uid) })} /><span dir="auto">{p.name}</span></label>
            ))}
          </div>
        </Sheet>
      )}
    </section>
  )
}
