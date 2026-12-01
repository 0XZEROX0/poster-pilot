import { useEffect, useMemo, useState } from 'react'
import { track } from '../data/activity'
import { cairoNow } from '../data/logic'
import { addMonths, hr, judgeMonth, monthOf, UNITS, type Month, type Person, type Shifts, type Unit } from '../data/hr'
import { bonus, bonusTotals, newBonus, perfectAttendance, toAttRule, DEFAULT_ATT, type AttRule, type Bonus, type BonusMonth, type BonusRules } from '../data/bonus'
import { locale, t, tn } from '../i18n'
import { Sheet } from './Sheet'
import { Avatar, Empty, Icon, showToast } from './ui'

// HR > Bonuses (perm 'hr.bonus', or Manage HR): the perfect-attendance bonus (amount, and how many absences, late
// arrivals and early leaves still count as perfect) and one-time bonuses with the reason. Recorded only: nothing is
// paid until the salary sheet exists. 'My bonuses' on My attendance shows a person their own.

const UNIT_LABEL: Record<Unit, string> = { EGP: 'EGP', hours: 'hours', days: 'days' }
const monthLabel = (month: string) => new Date(`${month}-15T12:00:00Z`).toLocaleDateString(locale(), { month: 'long', year: 'numeric', timeZone: 'UTC' })
const dayLabel = (date: string) => new Date(`${date}T12:00:00Z`).toLocaleDateString(locale(), { day: 'numeric', month: 'short', timeZone: 'UTC' })
export const bonusText = (amount: number, unit: Unit) => `${amount.toLocaleString(locale())} ${t(UNIT_LABEL[unit])}`
export const totalsText = (x: Record<Unit, number>) => (['EGP', 'days', 'hours'] as Unit[]).filter((u) => x[u]).map((u) => bonusText(x[u], u)).join(' + ')
const refused = (e: unknown) => {
  console.error(e)
  showToast(/permission/i.test(String(e)) ? t('Your role does not allow this. Make sure the latest rules are published in Firebase.') : t('Could not save. Check the connection and try again.'))
}
const WHY: Record<string, string> = { absent: 'absent %n', late: 'late %n', early: 'left early %n', 'no clock-out': 'no clock-out %n', 'no shifts': 'no shifts' }
/** "absent 2" → the words in the app's language. */
export const whyText = (w: string) => { const [k, n] = [w.replace(/ \d+$/, ''), w.match(/\d+$/)?.[0] ?? '']; return WHY[k] ? tn(WHY[k], { n }) : w }

export function BonusBoard({ shifts, people, grace }: { shifts: Shifts; people: { uid: string; name: string }[]; grace: number }) {
  const [rules, setRules] = useState<BonusRules | null>(null)
  const [month, setMonth] = useState(monthOf(cairoNow().date))
  const [att, setAtt] = useState<Month[] | null>(null)
  const [list, setList] = useState<BonusMonth[] | null>(null)
  const [giving, setGiving] = useState<{ uid: string; name: string } | null>(null)
  const [editing, setEditing] = useState(false)
  const [error, setError] = useState('')
  useEffect(() => { bonus.loadRules().then(setRules, () => setRules({ att: { ...DEFAULT_ATT } })) }, [])
  useEffect(() => { setAtt(null); return hr.watchAll(month, setAtt, (e) => { setError(String(e)); setAtt([]) }) }, [month])
  useEffect(() => { setList(null); return bonus.watchMonth(month, setList, (e) => { setError(String(e)); setList([]) }) }, [month])
  const rows = useMemo(() => (att && list && rules ? people.filter((p) => shifts[p.uid] || att.some((m) => m.uid === p.uid) || list.some((b) => b.uid === p.uid)).map((p) => {
    const { totals } = judgeMonth(month, shifts[p.uid], att.find((m) => m.uid === p.uid), grace)
    const b = list.find((x) => x.uid === p.uid)
    const check = perfectAttendance(totals, rules.att)
    return { ...p, b, check, total: bonusTotals(b?.list ?? [], { ok: check.ok, rule: rules.att, skip: b?.skipAtt ?? false }) }
  }) : null), [att, list, rules, people, shifts, month, grace])
  if (!rules) return <p className="muted">{t('Loading…')}</p>
  const open = month >= monthOf(cairoNow().date)
  async function save(uid: string, name: string, next: Bonus[], skipAtt: boolean, act: string) {
    try {
      await bonus.save(uid, month, next, skipAtt)
      track('hr', 'hr.bonus', { what: name, note: `${month}: ${act}`.slice(0, 1000), ref: uid })
      return true
    } catch (e) { refused(e) }
    return false
  }
  return (
    <div className="bonus-board">
      {error && <p className="banner banner-bad" dir="ltr">{/permission/i.test(error) ? t('Your role does not allow this. Make sure the latest rules are published in Firebase.') : error}</p>}
      <section className="hr-card">
        <div className="hr-bar">
          <h3>{t('Perfect-attendance bonus')}</h3>
          <button className="btn btn-small" onClick={() => setEditing(true)}><Icon name="edit" size={16} />{t('Change')}</button>
        </div>
        {rules.att.on ? (
          <p className="small">{tn('%a for a month with no more than %ab absences, %l late arrivals, %e early leaves and %o missed clock-outs. Added by itself at the end of the month.', { a: bonusText(rules.att.amount, rules.att.unit), ab: rules.att.absent, l: rules.att.late, e: rules.att.early, o: rules.att.noOut })}</p>
        ) : <p className="muted small">{t('Switched off. Switch it on to give a bonus by itself to everyone with a perfect month.')}</p>}
      </section>
      <div className="hr-week-nav">
        <button className="icon-btn" onClick={() => setMonth(addMonths(month, -1))} aria-label={t('Previous month')}><Icon name="left" /></button>
        <b>{monthLabel(month)}</b>
        <button className="icon-btn" onClick={() => setMonth(addMonths(month, 1))} disabled={open} aria-label={t('Next month')}><Icon name="right" /></button>
      </div>
      {open && rules.att.on && <p className="muted small">{t('This month is not over: the attendance bonus shows who is on track so far.')}</p>}
      {!rows ? <p className="muted">{t('Loading…')}</p> : !rows.length ? <Empty icon="heart" text={t('Nobody to show this month.')} /> : (
        <div className="bonus-list">
          {rows.map((r) => (
            <div key={r.uid} className="bonus-person">
              <div className="bonus-head">
                <Avatar uid={r.uid} name={r.name} size={36} />
                <b dir="auto">{r.name}</b>
                <span className="hr-grow" />
                {totalsText(r.total) && <span className="chip chip-good">{totalsText(r.total)}</span>}
                <button className="btn btn-small" onClick={() => setGiving(r)}><Icon name="plus" size={16} />{t('Give a bonus')}</button>
              </div>
              {rules.att.on && (
                <div className="bonus-line">
                  <Icon name="clock" size={16} />
                  {r.check.ok ? (r.b?.skipAtt
                    ? <><span className="muted">{t('Perfect attendance: taken back')}</span><button className="link-btn" onClick={() => save(r.uid, r.name, r.b?.list ?? [], false, 'attendance bonus given back')}>{t('Give it back')}</button></>
                    : <><span>{tn('Perfect attendance: %a', { a: bonusText(rules.att.amount, rules.att.unit) })}</span><button className="link-btn" onClick={() => confirm(t('Take the attendance bonus back for this month?')) && save(r.uid, r.name, r.b?.list ?? [], true, 'attendance bonus taken back')}>{t('Take back')}</button></>)
                    : <span className="muted">{tn('No attendance bonus: %w', { w: r.check.why.map(whyText).join(', ') })}</span>}
                </div>
              )}
              {(r.b?.list ?? []).map((x, i) => (
                <div key={x.at} className="bonus-line">
                  <Icon name="heart" size={16} />
                  <span><b>{bonusText(x.amount, x.unit)}</b> · <span dir="auto">{x.reason}</span> <small className="muted">{dayLabel(x.date)} · {x.byName}</small></span>
                  <button className="icon-btn" onClick={() => confirm(t('Take this bonus back?')) && save(r.uid, r.name, r.b!.list.filter((_, j) => j !== i), r.b!.skipAtt, `taken back: ${bonusText(x.amount, x.unit)} · ${x.reason}`)} aria-label={t('Take back')}><Icon name="trash" size={16} /></button>
                </div>
              ))}
            </div>
          ))}
        </div>
      )}
      {giving && <GiveBonus name={giving.name} month={month} onClose={() => setGiving(null)} onGive={async (x) => {
        const b = list?.find((m) => m.uid === giving.uid)
        if (await save(giving.uid, giving.name, [...(b?.list ?? []), x], b?.skipAtt ?? false, `${bonusText(x.amount, x.unit)} · ${x.reason}`)) setGiving(null)
      }} />}
      {editing && <AttRuleEditor rule={rules.att} onClose={() => setEditing(false)} onSaved={(att) => { setRules({ att }); setEditing(false) }} />}
    </div>
  )
}

function GiveBonus({ name, month, onGive, onClose }: { name: string; month: string; onGive: (b: Bonus) => Promise<void>; onClose: () => void }) {
  const today = cairoNow().date
  const [amount, setAmount] = useState('')
  const [unit, setUnit] = useState<Unit>('EGP')
  const [reason, setReason] = useState('')
  const [date, setDate] = useState(monthOf(today) === month ? today : `${month}-01`)
  const [busy, setBusy] = useState(false)
  const ok = Number(amount) > 0 && reason.trim().length > 2 && date.startsWith(month)
  return (
    <Sheet title={tn('Bonus for %n', { n: name })} onClose={onClose} footer={<><span className="hr-grow" /><button className="btn btn-primary" disabled={!ok || busy} onClick={async () => { setBusy(true); await onGive(newBonus({ amount: Number(amount), unit, reason, date })); setBusy(false) }}>{t('Give the bonus')}</button></>}>
      <div className="kpi-edit">
        <label><span>{t('What they did well')}</span><textarea rows={3} value={reason} onChange={(e) => setReason(e.target.value)} dir="auto" placeholder={t('For example: stayed late to finish a big order for a customer')} autoFocus /></label>
        <div className="kpi-edit-row">
          <label><span>{t('Amount')}</span><input type="number" min="0" inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} /></label>
          <label><span>{t('Counted in')}</span><select value={unit} onChange={(e) => setUnit(e.target.value as Unit)}>{UNITS.map((u) => <option key={u} value={u}>{t(UNIT_LABEL[u])}</option>)}</select></label>
        </div>
        <label><span>{t('Day')}</span><input type="date" value={date} min={`${month}-01`} max={`${month}-31`} onChange={(e) => setDate(e.target.value)} /></label>
        <p className="muted small">{t('Recorded in the month-end report and shown to the person. Nothing is paid until payroll is switched on.')}</p>
      </div>
    </Sheet>
  )
}

function AttRuleEditor({ rule, onSaved, onClose }: { rule: AttRule; onSaved: (r: AttRule) => void; onClose: () => void }) {
  const [f, setF] = useState(rule)
  const [busy, setBusy] = useState(false)
  const n = (k: keyof AttRule) => (e: React.ChangeEvent<HTMLInputElement>) => setF({ ...f, [k]: Number(e.target.value) || 0 })
  async function save() {
    setBusy(true)
    try {
      const att = toAttRule(f)
      await bonus.saveRules({ att })
      track('hr', 'hr.bonus_rules', { what: t('Perfect-attendance bonus'), note: att.on ? `${att.amount} ${att.unit} · absent ${att.absent} · late ${att.late} · early ${att.early} · no clock-out ${att.noOut}` : 'off' })
      onSaved(att)
    } catch (e) { refused(e) }
    setBusy(false)
  }
  return (
    <Sheet title={t('Perfect-attendance bonus')} onClose={onClose} footer={<><span className="hr-grow" /><button className="btn btn-primary" disabled={busy} onClick={save}>{t('Save')}</button></>}>
      <div className="kpi-edit">
        <label className="check"><input type="checkbox" checked={f.on} onChange={(e) => setF({ ...f, on: e.target.checked })} /><span>{t('Give it by itself at the end of each month')}</span></label>
        <div className="kpi-edit-row">
          <label><span>{t('Amount')}</span><input type="number" min="0" inputMode="decimal" value={f.amount} onChange={n('amount')} /></label>
          <label><span>{t('Counted in')}</span><select value={f.unit} onChange={(e) => setF({ ...f, unit: e.target.value as Unit })}>{UNITS.map((u) => <option key={u} value={u}>{t(UNIT_LABEL[u])}</option>)}</select></label>
        </div>
        <p className="small"><b>{t('Let it slide')}</b> <span className="muted">{t('(still counts as perfect, in one month)')}</span></p>
        <div className="kpi-edit-row">
          <label><span>{t('Absences')}</span><input type="number" min="0" max="31" value={f.absent} onChange={n('absent')} /></label>
          <label><span>{t('Late arrivals')}</span><input type="number" min="0" max="31" value={f.late} onChange={n('late')} /></label>
          <label><span>{t('Early leaves')}</span><input type="number" min="0" max="31" value={f.early} onChange={n('early')} /></label>
          <label><span>{t('Missed clock-outs')}</span><input type="number" min="0" max="31" value={f.noOut} onChange={n('noOut')} /></label>
        </div>
        <p className="muted small">{t('Excused days, accepted days off and minutes inside the grace time never count against it. HR can take it back from one person in one month.')}</p>
      </div>
    </Sheet>
  )
}

/** On My attendance: this month's bonuses so far, and whether the attendance bonus is still on track. */
export function MyBonuses({ person, mine, grace }: { person?: Person; mine?: Month; grace: number }) {
  const month = monthOf(cairoNow().date)
  const [rules, setRules] = useState<BonusRules | null>(null)
  const [b, setB] = useState<BonusMonth | undefined | null>(null)
  useEffect(() => { bonus.loadRules().then(setRules, () => setRules(null)) }, [])
  useEffect(() => bonus.watchMine(month, setB, () => setB(undefined)), [month])
  if (!rules || b === null) return null
  const check = perfectAttendance(judgeMonth(month, person, mine, grace).totals, rules.att)
  const list = b?.list ?? []
  if (!rules.att.on && !list.length) return null
  return (
    <section className="hr-card">
      <h3>{t('My bonuses')}</h3>
      {rules.att.on && (
        <div className="bonus-line">
          <Icon name="clock" size={16} />
          {check.ok && !b?.skipAtt ? <span>{tn('Perfect attendance so far: %a at the end of the month', { a: bonusText(rules.att.amount, rules.att.unit) })}</span>
            : <span className="muted">{b?.skipAtt ? t('No attendance bonus this month') : tn('No attendance bonus this month: %w', { w: check.why.map(whyText).join(', ') })}</span>}
        </div>
      )}
      {list.map((x) => (
        <div key={x.at} className="bonus-line">
          <Icon name="heart" size={16} />
          <span><b>{bonusText(x.amount, x.unit)}</b> · <span dir="auto">{x.reason}</span> <small className="muted">{dayLabel(x.date)}</small></span>
        </div>
      ))}
    </section>
  )
}
