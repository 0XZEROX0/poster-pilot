import { useEffect, useMemo, useState } from 'react'
import { createPortal } from 'react-dom'
import { track } from '../data/activity'
import { cairoNow } from '../data/logic'
import { addMonths, monthOf } from '../data/hr'
import { commissionOf, commissionTotal, kpiCsv, kpis, monthScore, newMeasureId, reached, startRows, toBands, valueText, MAX_BANDS, MAX_MEASURES, UNITS, type Band, type KpiMonth, type KpiRow, type KpiSetup, type KpiUnit, type Measure } from '../data/kpis'
import { locale, t, tn } from '../i18n'
import { Sheet } from './Sheet'
import { Avatar, Empty, Icon, showToast } from './ui'
import { printSheet } from './hrPrint'

// HR > KPIs and targets (perm 'hr.kpis', or Manage HR): the measures, each person's usual monthly targets, and at
// the end of the month the real numbers, typed in. 'See my KPIs' shows a person their own month on My attendance.

const UNIT_LABEL: Record<KpiUnit, string> = { EGP: 'EGP', count: 'Number', percent: 'Percent' }
const monthLabel = (month: string) => new Date(`${month}-15T12:00:00Z`).toLocaleDateString(locale(), { month: 'long', year: 'numeric', timeZone: 'UTC' })
const show = (v: number, unit: KpiUnit) => valueText(v, unit, locale())
const refused = (e: unknown) => {
  console.error(e)
  showToast(/permission/i.test(String(e)) ? t('Your role does not allow this. Make sure the latest rules are published in Firebase.') : t('Could not save. Check the connection and try again.'))
}
const scoreTone = (s: number) => (s >= 100 ? 'good' : s >= 70 ? 'warn' : 'bad')

/** "Level 90% reached: 110% of 10,000 EGP = 11,000 EGP", or why there is none yet. */
function commissionText(m: Measure, r: KpiRow | undefined): string {
  if (!r?.base) return t('No full commission set for this month.')
  const c = commissionOf(m, r)
  if (!c) return tn('Levels: %l', { l: m.bands!.map((b) => `${b.from}% → ${b.rate}%`).join(', ') })
  return c.rate ? tn('%r% of %b = %a', { r: c.rate, b: show(r.base, 'EGP'), a: show(c.amount, 'EGP') }) : tn('Below the lowest level (%f%): no commission.', { f: m.bands![0].from })
}

function Bar({ pct }: { pct: number | null }) {
  if (pct === null) return <span className="kpi-bar kpi-bar-empty" />
  return <span className={`kpi-bar kpi-${scoreTone(pct)}`}><i style={{ width: `${Math.min(100, pct)}%` }} /></span>
}

export function KpiBoard({ people }: { people: { uid: string; name: string }[] }) {
  const [setup, setSetup] = useState<KpiSetup | null>(null)
  const [month, setMonth] = useState(monthOf(cairoNow().date))
  const [list, setList] = useState<KpiMonth[] | null>(null)
  const [editing, setEditing] = useState<string | null>(null)
  const [setting, setSetting] = useState(false)
  const [error, setError] = useState('')
  const [printing, setPrinting] = useState(false)
  useEffect(() => { kpis.loadSetup().then(setSetup, (e) => { setError(String(e)); setSetup({ measures: [], people: {}, pay: {} }) }) }, [])
  useEffect(() => { setList(null); return kpis.watchMonth(month, setList, (e) => { setError(String(e)); setList([]) }) }, [month])
  useEffect(() => {
    if (!printing) return
    const id = requestAnimationFrame(() => printSheet(`kpis-${month}`, () => setPrinting(false)))
    return () => cancelAnimationFrame(id)
  }, [printing, month])
  const rows = useMemo(() => {
    if (!setup || !list) return []
    // Everyone with a target this month, or with usual targets (their month starts from those).
    const uids = new Set([...Object.keys(setup.people), ...list.map((m) => m.uid)])
    return people.filter((p) => uids.has(p.uid)).map((p) => {
      const m = list.find((x) => x.uid === p.uid)
      return { ...p, m, rows: m?.rows ?? startRows(setup, p.uid) }
    })
  }, [setup, list, people])
  if (!setup) return <p className="muted">{t('Loading…')}</p>
  const measures = setup.measures
  const withBands = measures.some((m) => m.bands?.length)
  const current = rows.find((r) => r.uid === editing)
  function download() {
    const a = document.createElement('a')
    a.href = URL.createObjectURL(new Blob(['﻿' + kpiCsv(measures, rows.map((r) => ({ name: r.name, m: r.m ?? { id: '', uid: r.uid, month, measures, rows: r.rows, note: '', at: 0, byName: '' } })))], { type: 'text/csv;charset=utf-8' }))
    a.download = `kpis-${month}.csv`
    a.click()
    setTimeout(() => URL.revokeObjectURL(a.href), 5000)
  }
  const table = (
    <table className="hr-report kpi-table">
      <thead><tr><th>{t('Name')}</th>{measures.map((m) => <th key={m.id} dir="auto">{m.name}</th>)}<th>{t('Score')}</th>{withBands && <th>{t('Commission')}</th>}</tr></thead>
      <tbody>
        {rows.map((r) => {
          const score = monthScore(measures, r.rows)
          return (
            <tr key={r.uid} onClick={() => setEditing(r.uid)}>
              <th><span className="hr-who"><Avatar uid={r.uid} name={r.name} size={28} /><span dir="auto">{r.name}</span></span></th>
              {measures.map((m) => {
                const x = r.rows[m.id]
                const pct = reached(x)
                return (
                  <td key={m.id} className="kpi-cell">
                    {x?.target ? <>
                      <span>{typeof x.actual === 'number' ? show(x.actual, m.unit) : '—'} <small className="muted">/ {show(x.target, m.unit)}</small></span>
                      <Bar pct={pct} />
                      {pct !== null && <small className={scoreTone(pct)}>{pct}%</small>}
                      {commissionOf(m, x) && <small className="muted"> · {tn('commission %r%', { r: commissionOf(m, x)!.rate })}</small>}
                    </> : <span className="muted">—</span>}
                  </td>
                )
              })}
              <td>{score === null ? <span className="muted">—</span> : <b className={scoreTone(score)}>{score}</b>}</td>
              {withBands && <td>{commissionTotal(measures, r.rows) ? <b>{show(commissionTotal(measures, r.rows), 'EGP')}</b> : <span className="muted">—</span>}</td>}
            </tr>
          )
        })}
      </tbody>
    </table>
  )
  return (
    <div className="kpi-board">
      {printing && createPortal(
        <div className="ticket-print hr-paper">
          <h1>{tn('KPIs and targets · %m', { m: monthLabel(month) })}</h1>
          {table}
          <p>{t('Score: each target reached, up to 100%, weighted. Printed for information; nothing is paid or taken off from it.')}</p>
        </div>, document.body)}
      {error && <p className="banner banner-bad" dir="ltr">{/permission/i.test(error) ? t('Your role does not allow this. Make sure the latest rules are published in Firebase.') : error}</p>}
      <div className="hr-week-nav">
        <button className="icon-btn" onClick={() => setMonth(addMonths(month, -1))} aria-label={t('Previous month')}><Icon name="left" /></button>
        <b>{monthLabel(month)}</b>
        <button className="icon-btn" onClick={() => setMonth(addMonths(month, 1))} disabled={month > monthOf(cairoNow().date)} aria-label={t('Next month')}><Icon name="right" /></button>
        <span className="hr-grow" />
        <button className="btn btn-small" onClick={() => setSetting(true)}><Icon name="settings" size={16} />{t('Measures and targets')}</button>
        <button className="btn btn-small" onClick={download} disabled={!rows.length}><Icon name="rows" size={16} />{t('Download for Excel')}</button>
        <button className="btn btn-small" onClick={() => setPrinting(true)} disabled={!rows.length}><Icon name="print" size={16} />{t('Print')}</button>
      </div>
      <p className="muted small">{t('At the end of the month, tap a person and type what they really did. The score counts each target reached, up to 100%, by its weight.')}</p>
      {!list ? <p className="muted">{t('Loading…')}</p> : !measures.length ? <Empty icon="pulse" text={t('No measures yet. Add one in Measures and targets.')} /> : !rows.length ? (
        <Empty icon="pulse" text={t('Nobody has a target yet. Give people their monthly targets in Measures and targets.')} />
      ) : <div className="hr-week-wrap">{table}</div>}
      {current && <KpiMonthEditor key={`${current.uid}-${month}`} uid={current.uid} name={current.name} month={month} measures={measures} m={current.m} start={current.rows} onClose={() => setEditing(null)} />}
      {setting && <KpiSetupEditor setup={setup} people={people} onSaved={(s) => { setSetup(s); setSetting(false) }} onClose={() => setSetting(false)} />}
    </div>
  )
}

function KpiMonthEditor({ uid, name, month, measures, m, start, onClose }: { uid: string; name: string; month: string; measures: Measure[]; m?: KpiMonth; start: Record<string, KpiRow>; onClose: () => void }) {
  // Text in the boxes, so a half-typed number is not lost.
  const [form, setForm] = useState<Record<string, { target: string; actual: string; base: string }>>(() => Object.fromEntries(measures.map((x) => [x.id, { target: start[x.id]?.target ? String(start[x.id].target) : '', actual: typeof start[x.id]?.actual === 'number' ? String(start[x.id].actual) : '', base: start[x.id]?.base ? String(start[x.id].base) : '' }])))
  const [note, setNote] = useState(m?.note ?? '')
  const [busy, setBusy] = useState(false)
  const rows: Record<string, KpiRow> = Object.fromEntries(Object.entries(form).map(([mid, f]) => [mid, { target: Number(f.target) || 0, ...(f.actual.trim() !== '' && Number.isFinite(Number(f.actual)) ? { actual: Number(f.actual) } : {}), ...(Number(f.base) > 0 ? { base: Number(f.base) } : {}) }]))
  const score = monthScore(measures, rows)
  async function save() {
    setBusy(true)
    try {
      await kpis.save(uid, month, measures, rows, note)
      track('hr', 'hr.kpi', { what: name, note: `${month}: ${measures.filter((x) => rows[x.id]?.target).map((x) => `${x.name} ${typeof rows[x.id].actual === 'number' ? show(rows[x.id].actual!, x.unit) : '—'} / ${show(rows[x.id].target, x.unit)}`).join(' · ')}${score !== null ? ` · ${score}` : ''}`.slice(0, 1000), ref: uid })
      onClose()
    } catch (e) { refused(e) }
    setBusy(false)
  }
  async function clear() {
    if (!m || !confirm(t('Clear this month for this person? Their usual targets show again.'))) return
    setBusy(true)
    try { await kpis.remove(uid, month); onClose() } catch (e) { refused(e) }
    setBusy(false)
  }
  return (
    <Sheet title={`${name} · ${monthLabel(month)}`} onClose={onClose} footer={
      <>
        {m && <button className="btn" disabled={busy} onClick={clear}>{t('Clear month')}</button>}
        <span className="hr-grow" />
        <button className="btn btn-primary" disabled={busy} onClick={save}>{t('Save')}</button>
      </>}>
      <div className="kpi-edit">
        {measures.map((x) => {
          const pct = reached(rows[x.id])
          return (
            <div key={x.id} className="kpi-edit-row">
              <b dir="auto">{x.name}</b>
              <label><span>{t('Target')}</span><input type="number" min="0" inputMode="decimal" value={form[x.id].target} placeholder="0" onChange={(e) => setForm({ ...form, [x.id]: { ...form[x.id], target: e.target.value } })} /></label>
              <label><span>{t('Real number')}</span><input type="number" min="0" inputMode="decimal" value={form[x.id].actual} placeholder={t('Not yet')} onChange={(e) => setForm({ ...form, [x.id]: { ...form[x.id], actual: e.target.value } })} /></label>
              <span className="kpi-edit-pct"><Bar pct={pct} />{pct !== null ? <small className={scoreTone(pct)}>{pct}%</small> : <small className="muted">{t(UNIT_LABEL[x.unit])}</small>}</span>
              {!!x.bands?.length && <>
                <label><span>{t('Full commission (EGP)')}</span><input type="number" min="0" inputMode="decimal" value={form[x.id].base} placeholder="0" onChange={(e) => setForm({ ...form, [x.id]: { ...form[x.id], base: e.target.value } })} /></label>
                <span className="kpi-commission">{commissionText(x, rows[x.id])}</span>
              </>}
            </div>
          )
        })}
        <p className="kpi-score">{t('Score')}: {score === null ? <span className="muted">{t('when every number is in')}</span> : <b className={scoreTone(score)}>{score} / 100</b>}</p>
        {commissionTotal(measures, rows) > 0 && <p className="kpi-score">{t('Commission')}: <b>{show(commissionTotal(measures, rows), 'EGP')}</b></p>}
        <label><span>{t('Note')}</span><textarea rows={2} value={note} onChange={(e) => setNote(e.target.value)} dir="auto" placeholder={t('Optional, the person sees it')} /></label>
        <p className="muted small">{t('A target of 0 means this measure is not used for them this month. Changing a target here changes this month only.')}</p>
      </div>
    </Sheet>
  )
}

function KpiSetupEditor({ setup, people, onSaved, onClose }: { setup: KpiSetup; people: { uid: string; name: string }[]; onSaved: (s: KpiSetup) => void; onClose: () => void }) {
  const [measures, setMeasures] = useState<Measure[]>(setup.measures)
  const [targets, setTargets] = useState<Record<string, Record<string, string>>>(() => Object.fromEntries(people.map((p) => [p.uid, Object.fromEntries(Object.entries(setup.people[p.uid] ?? {}).map(([k, v]) => [k, String(v)]))])))
  const [pay, setPay] = useState<Record<string, Record<string, string>>>(() => Object.fromEntries(people.map((p) => [p.uid, Object.fromEntries(Object.entries(setup.pay[p.uid] ?? {}).map(([k, v]) => [k, String(v)]))])))
  const [bandsOf, setBandsOf] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const set = (i: number, m: Partial<Measure>) => setMeasures(measures.map((x, j) => (j === i ? { ...x, ...m } : x)))
  async function save() {
    const peopleOut: KpiSetup['people'] = {}
    for (const [uid, t1] of Object.entries(targets)) {
      const one = Object.fromEntries(Object.entries(t1).map(([k, v]) => [k, Number(v) || 0]).filter(([, v]) => (v as number) > 0))
      if (Object.keys(one).length) peopleOut[uid] = one
    }
    const payOut: KpiSetup['pay'] = {}
    for (const [uid, t1] of Object.entries(pay)) {
      const one = Object.fromEntries(Object.entries(t1).map(([k, v]) => [k, Number(v) || 0]).filter(([, v]) => (v as number) > 0))
      if (Object.keys(one).length) payOut[uid] = one
    }
    const s: KpiSetup = { measures, people: peopleOut, pay: payOut }
    setBusy(true)
    try {
      await kpis.saveSetup(s)
      const fresh = await kpis.loadSetup()
      track('hr', 'hr.kpi_setup', { what: t('Measures and targets'), note: `${fresh.measures.map((m) => m.name).join(', ')} · ${tn('%n people with targets', { n: Object.keys(fresh.people).length })}` })
      onSaved(fresh)
    } catch (e) { refused(e) }
    setBusy(false)
  }
  const named = measures.filter((m) => m.name.trim())
  return (
    <Sheet wide title={t('Measures and targets')} onClose={onClose} footer={<><span className="hr-grow" /><button className="btn btn-primary" disabled={busy} onClick={save}>{t('Save')}</button></>}>
      <div className="kpi-setup">
        <section>
          <h3>{t('Measures')}</h3>
          <p className="muted small">{t('What each person is measured on. Weight is how much it counts in the score against the others (0 = shown, not scored).')}</p>
          {measures.map((m, i) => (
            <div key={m.id} className="kpi-measure">
              <input value={m.name} onChange={(e) => set(i, { name: e.target.value })} placeholder={t('For example: Sales')} dir="auto" aria-label={t('Name')} />
              <select value={m.unit} onChange={(e) => set(i, { unit: e.target.value as KpiUnit })} aria-label={t('Counted in')}>{UNITS.map((u) => <option key={u} value={u}>{t(UNIT_LABEL[u])}</option>)}</select>
              <label className="kpi-weight"><span>{t('Weight')}</span><input type="number" min="0" max="1000" value={m.weight} onChange={(e) => set(i, { weight: Number(e.target.value) || 0 })} /></label>
              <button className="btn btn-small btn-ghost" onClick={() => setBandsOf(m.id)}>{m.bands?.length ? tn('Commission: %n levels', { n: m.bands.length }) : t('Add commission levels')}</button>
              <button className="icon-btn" onClick={() => setMeasures(measures.filter((_, j) => j !== i))} aria-label={t('Remove')}><Icon name="trash" size={18} /></button>
            </div>
          ))}
          {measures.length < MAX_MEASURES && <button className="btn btn-small" onClick={() => setMeasures([...measures, { id: newMeasureId(), name: '', unit: 'count', weight: 0 }])}><Icon name="plus" size={16} />{t('Add a measure')}</button>}
        </section>
        <section>
          <h3>{t('Usual monthly targets')}</h3>
          <p className="muted small">{t('Each new month starts from these. Leave empty for people without a target.')}</p>
          {!named.length ? <p className="muted">{t('Add a measure first.')}</p> : (
            <div className="hr-week-wrap">
              <table className="hr-report kpi-targets">
                <thead><tr><th>{t('Name')}</th>{named.map((m) => <th key={m.id} dir="auto">{m.name}<small className="muted"> ({t(UNIT_LABEL[m.unit])})</small></th>)}{named.filter((m) => m.bands?.length).map((m) => <th key={`p-${m.id}`} dir="auto">{tn('%m full commission', { m: m.name })}<small className="muted"> (EGP)</small></th>)}</tr></thead>
                <tbody>
                  {people.map((p) => (
                    <tr key={p.uid}>
                      <th><span dir="auto">{p.name}</span></th>
                      {named.map((m) => (
                        <td key={m.id}><input type="number" min="0" inputMode="decimal" value={targets[p.uid]?.[m.id] ?? ''} placeholder="—" onChange={(e) => setTargets({ ...targets, [p.uid]: { ...targets[p.uid], [m.id]: e.target.value } })} aria-label={`${p.name} ${m.name}`} /></td>
                      ))}
                      {named.filter((m) => m.bands?.length).map((m) => (
                        <td key={`p-${m.id}`}><input type="number" min="0" inputMode="decimal" value={pay[p.uid]?.[m.id] ?? ''} placeholder="—" onChange={(e) => setPay({ ...pay, [p.uid]: { ...pay[p.uid], [m.id]: e.target.value } })} aria-label={`${p.name} ${m.name} ${t('Full commission (EGP)')}`} /></td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </div>
      {bandsOf && (() => {
        const i = measures.findIndex((x) => x.id === bandsOf)
        return i < 0 ? null : <BandsEditor measure={measures[i]} onDone={(bands) => { set(i, { bands }); setBandsOf(null) }} onClose={() => setBandsOf(null)} />
      })()}
    </Sheet>
  )
}

/** The commission levels of one measure: from X% of the target reached, Y% of the full commission. */
function BandsEditor({ measure, onDone, onClose }: { measure: Measure; onDone: (b: Band[]) => void; onClose: () => void }) {
  const [rows, setRows] = useState(() => (measure.bands?.length ? measure.bands : [{ from: 80, rate: 100 }, { from: 90, rate: 110 }, { from: 100, rate: 120 }]).map((b) => ({ from: String(b.from), rate: String(b.rate) })))
  const set = (i: number, k: 'from' | 'rate', v: string) => setRows(rows.map((r, j) => (j === i ? { ...r, [k]: v } : r)))
  const clean = toBands(rows.filter((r) => r.from.trim() !== '').map((r) => ({ from: Number(r.from), rate: Number(r.rate) || 0 })))
  return (
    <Sheet title={tn('Commission levels · %m', { m: measure.name || t('Measure') })} onClose={onClose} footer={
      <>
        {!!measure.bands?.length && <button className="btn" onClick={() => onDone([])}>{t('No commission')}</button>}
        <span className="hr-grow" />
        <button className="btn btn-primary" onClick={() => onDone(clean)}>{t('Done')}</button>
      </>}>
      <div className="kpi-bands">
        <p className="muted small">{t('Each level: when this much of the target is reached, the person gets this much of their full commission. The highest level reached counts; below the lowest, no commission.')}</p>
        {rows.map((r, i) => (
          <div key={i} className="kpi-band">
            <span>{t('Reached')}</span>
            <input type="number" min="0" max="1000" inputMode="decimal" value={r.from} onChange={(e) => set(i, 'from', e.target.value)} aria-label={t('Reached')} /><span>%</span>
            <span>{t('or more → gets')}</span>
            <input type="number" min="0" max="1000" inputMode="decimal" value={r.rate} onChange={(e) => set(i, 'rate', e.target.value)} aria-label={t('Gets')} /><span>{t('% of full commission')}</span>
            <button className="icon-btn" onClick={() => setRows(rows.filter((_, j) => j !== i))} aria-label={t('Remove')}><Icon name="trash" size={18} /></button>
          </div>
        ))}
        {rows.length < MAX_BANDS && <button className="btn btn-small" onClick={() => setRows([...rows, { from: '', rate: '' }])}><Icon name="plus" size={16} />{t('Add a level')}</button>}
        {clean.length > 0 && <p className="small">{tn('Example: with a full commission of 10,000 EGP, reaching %p% pays %a.', { p: clean[0].from, a: show(Math.round(10000 * clean[0].rate / 100), 'EGP') })}</p>}
      </div>
    </Sheet>
  )
}

/** 'See my KPIs': this month's targets on My attendance, and the real numbers once HR types them. */
export function MyKpis() {
  const [m, setM] = useState<KpiMonth | undefined | null>(null)
  const month = monthOf(cairoNow().date)
  const [shown, setShown] = useState(month)
  useEffect(() => { setM(null); return kpis.watchMine(shown, setM, () => setM(undefined)) }, [shown])
  if (m === null) return null
  // The month keeps its own measures (names, units, weights): the setup, with everyone's targets, is HR's only.
  const measures = (m?.measures ?? []).filter((x) => m?.rows[x.id]?.target)
  const score = m ? monthScore(m.measures, m.rows) : null
  return (
    <section className="hr-card kpi-mine">
      <div className="hr-bar">
        <h3>{t('My targets')}</h3>
        <select value={shown} onChange={(e) => setShown(e.target.value)} aria-label={t('Month')}>
          {[0, -1, -2].map((n) => addMonths(month, n)).map((x) => <option key={x} value={x}>{monthLabel(x)}</option>)}
        </select>
      </div>
      {!m || !measures.length ? <p className="muted small">{t('No targets for this month yet.')}</p> : (
        <>
          {measures.map((x) => {
            const r = m.rows[x.id]
            const pct = reached(r)
            return (
              <div key={x.id} className="kpi-mine-row">
                <span dir="auto">{x.name}</span>
                <span>{typeof r.actual === 'number' ? show(r.actual, x.unit) : t('Not counted yet')} <small className="muted">/ {show(r.target, x.unit)}</small></span>
                <Bar pct={pct} />
                {pct !== null && <small className={scoreTone(pct)}>{pct}%</small>}
              </div>
            )
          })}
          {score !== null && <p className="kpi-score">{t('Score')}: <b className={scoreTone(score)}>{score} / 100</b></p>}
          {m && commissionTotal(m.measures, m.rows) > 0 && <p className="kpi-score">{t('Commission')}: <b>{show(commissionTotal(m.measures, m.rows), 'EGP')}</b></p>}
          {m.note && <p className="muted small" dir="auto">{m.note}</p>}
        </>
      )}
    </section>
  )
}
