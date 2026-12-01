import { useEffect, useMemo, useState } from 'react'
import { createPortal } from 'react-dom'
import { cairoNow } from '../data/logic'
import { hm, monthOf, type Month, type Shifts, type Unit } from '../data/hr'
import { staff, type Leave } from '../data/staff'
import { monthEndCsv, monthEndRows, offTotal, pensText, type MonthEndRow } from '../data/monthEnd'
import { locale, t, tn } from '../i18n'
import { Sheet } from './Sheet'
import { Empty, Icon } from './ui'
import { printSheet } from './hrPrint'
import { bonus, type AttRule, type BonusMonth } from '../data/bonus'
import { kpis, type KpiMonth } from '../data/kpis'
import { bonusText, totalsText } from './HrBonus'

// HR > Report > 'Month-end report' (perm 'hr.report', or Manage HR): everyone's month on one page, to print or
// download, so pay can be worked out by hand. It changes nothing: no salary is touched until the salary sheet is built.

const monthLabel = (month: string) => new Date(`${month}-15T12:00:00Z`).toLocaleDateString(locale(), { month: 'long', year: 'numeric', timeZone: 'UTC' })
const dateLabel = (date: string) => new Date(`${date}T12:00:00Z`).toLocaleDateString(locale(), { day: 'numeric', month: 'short', timeZone: 'UTC' })
const UNIT: Record<Unit, string> = { EGP: 'EGP', hours: 'hours', days: 'days' }
const unitLabel = (u: Unit) => t(UNIT[u])

function offText(r: MonthEndRow) {
  const parts = ([['casual', 'Casual'], ['annual', 'Annual'], ['sick', 'Sick'], ['unpaid', 'Unpaid'], ['other', 'Other']] as const)
    .filter(([k]) => r.off[k]).map(([k, label]) => `${t(label)} ${r.off[k]}`)
  return parts.join(' · ') || '—'
}

export function MonthEndReport({ month, shifts, months, people, grace, onClose }: { month: string; shifts: Shifts; months: Month[] | null; people: { uid: string; name: string }[]; grace: number; onClose: () => void }) {
  const [leaves, setLeaves] = useState<Leave[] | null>(null)
  const [error, setError] = useState('')
  useEffect(() => staff.watchLeaves(`${month}-01`, setLeaves, (e) => { setLeaves([]); setError(String(e)) }), [month])
  // Bonuses and commissions: shown when readable (older published rules refuse them: the report still opens).
  const [att, setAtt] = useState<AttRule | undefined>()
  const [bons, setBons] = useState<BonusMonth[] | null>(null)
  const [kpi, setKpi] = useState<KpiMonth[] | null>(null)
  useEffect(() => { bonus.loadRules().then((r) => setAtt(r.att.on ? r.att : undefined), () => setAtt(undefined)) }, [])
  useEffect(() => bonus.watchMonth(month, setBons, () => setBons([])), [month])
  useEffect(() => kpis.watchMonth(month, setKpi, () => setKpi([])), [month])
  const rows = useMemo(() => (months && leaves && bons && kpi ? monthEndRows(month, shifts, months, people, leaves, grace, Date.now(), { bonus: bons, att, kpi }) : null), [month, shifts, months, people, leaves, grace, bons, att, kpi])
  const open = month >= monthOf(cairoNow().date)
  const [printing, setPrinting] = useState(false)
  useEffect(() => {
    if (!printing) return
    const id = requestAnimationFrame(() => printSheet(`month-end-${month}`, () => setPrinting(false)))
    return () => cancelAnimationFrame(id)
  }, [printing, month])
  function download() {
    if (!rows) return
    const a = document.createElement('a')
    a.href = URL.createObjectURL(new Blob(['﻿' + monthEndCsv(rows)], { type: 'text/csv;charset=utf-8' }))
    a.download = `month-end-${month}.csv`
    a.click()
    setTimeout(() => URL.revokeObjectURL(a.href), 5000)
  }
  const note = open ? tn('%m is not over yet, so the numbers are up to today.', { m: monthLabel(month) }) : ''
  const withPens = (rows ?? []).filter((r) => r.pens.length)
  const withBons = (rows ?? []).filter((r) => r.bonuses.length || r.attBonus)
  const attRule = att
  return (
    <Sheet wide title={tn('Month-end report · %m', { m: monthLabel(month) })} onClose={onClose}>
      {printing && rows && createPortal(
        <div className="ticket-print hr-paper">
          <h1>{tn('Month-end report · %m', { m: monthLabel(month) })}</h1>
          <MonthEndTable rows={rows} />
          {withPens.length > 0 && <PenaltyList rows={withPens} />}
          {withBons.length > 0 && <BonusList rows={withBons} att={attRule} />}
          <p>{[note, tn('For information only: nothing has been taken off any salary. Grace %g minutes. Printed %d.', { g: grace, d: dateLabel(cairoNow().date) })].filter(Boolean).join(' ')}</p>
        </div>, document.body)}
      <div className="me-report">
        <p className="muted small">{t('Everyone’s month on one page: days worked, days off, absences, late and early, overtime and penalties. For information only: nothing is taken off any salary.')}</p>
        {note && <p className="banner">{note}</p>}
        {error && <p className="banner banner-bad" dir="ltr">{/permission/i.test(error) ? t('Your role does not allow this. Make sure the latest rules are published in Firebase.') : error}</p>}
        <div className="hr-bar">
          <span className="hr-grow" />
          <button className="btn btn-small" onClick={download} disabled={!rows?.length}><Icon name="rows" size={16} />{t('Download for Excel')}</button>
          <button className="btn btn-small btn-primary" onClick={() => setPrinting(true)} disabled={!rows?.length}><Icon name="print" size={16} />{t('Print')}</button>
        </div>
        {!rows ? <p className="muted">{t('Loading…')}</p> : !rows.length ? <Empty icon="calendar" text={t('No attendance this month.')} /> : (
          <>
            <div className="hr-week-wrap"><MonthEndTable rows={rows} /></div>
            {withPens.length > 0 && <PenaltyList rows={withPens} />}
            {withBons.length > 0 && <BonusList rows={withBons} att={attRule} />}
          </>
        )}
      </div>
    </Sheet>
  )
}

function MonthEndTable({ rows }: { rows: MonthEndRow[] }) {
  return (
    <table className="hr-report me-table">
      <thead><tr>
        <th>{t('Name')}</th><th>{t('Worked')}</th><th>{t('Absent')}</th><th>{t('Rest days')}</th><th>{t('Days off taken')}</th><th>{t('Excused')}</th>
        <th>{t('Late')}</th><th>{t('Left early')}</th><th>{t('No clock-out')}</th><th>{t('Hours')}</th><th>{t('Overtime')}</th><th>{t('Penalties')}</th>
        <th>{t('Bonuses')}</th>{rows.some((r) => r.commission) && <th>{t('Commission')}</th>}
      </tr></thead>
      <tbody>
        {rows.map((r) => (
          <tr key={r.uid}>
            <th><span dir="auto">{r.name}</span></th>
            <td>{r.totals.present} / {r.totals.scheduled}{r.totals.extra ? <small> {tn('+%n extra', { n: r.totals.extra })}</small> : null}</td>
            <td className={r.totals.absent ? 'bad' : ''}>{r.totals.absent}</td>
            <td>{r.rest}</td>
            <td>{offTotal(r.off) ? <><b>{offTotal(r.off)}</b> <small>{offText(r)}</small></> : '—'}</td>
            <td>{r.excused || '—'}</td>
            <td className={r.totals.lateDays ? 'bad' : ''}>{r.totals.lateDays ? `${r.totals.lateDays} · ${hm(r.totals.lateMin)}` : '—'}</td>
            <td className={r.totals.earlyDays ? 'warn' : ''}>{r.totals.earlyDays ? `${r.totals.earlyDays} · ${hm(r.totals.earlyMin)}` : '—'}</td>
            <td>{r.totals.noOut || '—'}</td>
            <td>{hm(r.totals.workedMin)}</td>
            <td className={r.totals.overtimeMin ? 'good' : ''}>{r.totals.overtimeMin ? `${hm(r.totals.overtimeMin)} · ${r.totals.otDays}d` : '—'}</td>
            <td>{pensText(r.totals.pens, unitLabel) || (r.warnings ? '' : '—')}{r.warnings ? <small> {tn('%n warnings', { n: r.warnings })}</small> : null}</td>
            <td className={totalsText(r.bonus) ? 'good' : ''}>{totalsText(r.bonus) || '—'}</td>
            {rows.some((x) => x.commission) && <td className={r.commission ? 'good' : ''}>{r.commission ? bonusText(r.commission, 'EGP') : '—'}</td>}
          </tr>
        ))}
      </tbody>
    </table>
  )
}

function BonusList({ rows, att }: { rows: MonthEndRow[]; att?: AttRule }) {
  return (
    <section className="me-pens">
      <h3>{t('Bonuses this month')}</h3>
      {rows.map((r) => (
        <div key={r.uid} className="me-pen-person">
          <b dir="auto">{r.name}</b>
          <ul>
            {r.attBonus && att && <li><span className="me-pen-date">{t('Month')}</span><span className="me-pen-amount">{bonusText(att.amount, att.unit)}</span><span>{t('Perfect attendance')}</span><small className="muted">{t('Automatic')}</small></li>}
            {r.bonuses.map((x) => (
              <li key={x.at}>
                <span className="me-pen-date">{dateLabel(x.date)}</span>
                <span className="me-pen-amount">{bonusText(x.amount, x.unit)}</span>
                <span dir="auto">{x.reason}</span>
                <small className="muted">{x.byName}</small>
              </li>
            ))}
          </ul>
        </div>
      ))}
    </section>
  )
}

function PenaltyList({ rows }: { rows: MonthEndRow[] }) {
  return (
    <section className="me-pens">
      <h3>{t('Penalties this month')}</h3>
      {rows.map((r) => (
        <div key={r.uid} className="me-pen-person">
          <b dir="auto">{r.name}</b>
          <ul>
            {r.pens.map((p) => (
              <li key={p.at}>
                <span className="me-pen-date">{dateLabel(p.date)}</span>
                <span className="me-pen-amount">{p.warn ? t('Warning') : `${p.amount} ${unitLabel(p.unit)}`}</span>
                <span dir="auto">{p.reason}</span>
                <small className="muted">{p.auto ? t('Automatic') : p.byName}</small>
              </li>
            ))}
          </ul>
        </div>
      ))}
    </section>
  )
}
