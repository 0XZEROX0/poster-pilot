import { useEffect, useMemo, useState } from 'react'
import { track } from '../data/activity'
import { totals, VAT_RATE } from '../data/builder'
import {
  asksPrice, followUpDue, followups, isClosed, lostPatch, matchesFollowUp, phoneOk, priceGap, quietDays, REASON_LABEL, REASONS, reasonText, STATUS_LABEL, STATUSES, STEP_TITLE, stepBy, waNumber,
  type DetailFields, type FollowStatus, type FollowUp, type Reason, type StepKind,
} from '../data/followups'
import { addDays, cairoNow } from '../data/logic'
import { money, parseMoney } from '../data/prices'
import { nameOf } from '../data/profiles'
import { allowed, isOwner } from '../data/store'
import { useKept } from '../data/kept'
import { locale, t, tn } from '../i18n'
import { Sheet } from './Sheet'
import { useDesktop } from './useDesktop'
import { Empty, FilterBar, FilterPick, Icon, SearchBox, showToast } from './ui'
import { picked } from '../data/picks'

// Store follow-up: quotations made in the shop for customers who did not buy, saved from the Builder.
// The online team calls each customer, writes down why they did not buy (a better price, how much, a problem in
// the store...) and when to call again.

type Show = 'open' | 'due' | 'all' | FollowStatus

const STATUS_TONE: Record<FollowStatus, string> = { new: 'chip-info', contacted: '', followup: 'chip-warn', won: 'chip-good', lost: 'chip-bad' }
const STEP_TONE: Partial<Record<StepKind, string>> = { called: 'b', reply: 'o', reason: 'o' }
const ADDABLE: StepKind[] = ['called', 'reply', 'note']
const STEP_BUTTON: Partial<Record<StepKind, string>> = { called: 'We called', reply: 'Customer said', note: 'Note' }

const when = (ms: number) => new Date(ms).toLocaleString(locale(), { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', timeZone: 'Africa/Cairo' })
const dayShort = (date: string) => (date ? new Date(`${date}T12:00:00Z`).toLocaleDateString(locale(), { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' }) : '')
const refused = (e: unknown) => {
  console.error(e)
  showToast(/permission/i.test(String(e)) ? t('Your role does not allow this. Make sure the latest rules are published in Firebase.') : t('Could not save. Check the connection and try again.'))
}
const mayFollow = () => allowed('followups')
const mayEdit = () => allowed('followups.edit')
const mayDelete = () => isOwner() || allowed('followups.delete')
const label = (f: FollowUp) => `${f.name || t('No name')} · ${money(f.total)} EGP`

function StatusChip({ s }: { s: FollowStatus }) {
  return <span className={`chip ${STATUS_TONE[s]}`}>{t(STATUS_LABEL[s])}</span>
}

function NextChip({ f, today }: { f: FollowUp; today: string }) {
  if (f.closed || !f.nextOn) return null
  if (f.nextOn < today) return <span className="chip chip-bad">{tn('Call late since %d', { d: dayShort(f.nextOn) })}</span>
  if (f.nextOn === today) return <span className="chip chip-bad">{t('Call today')}</span>
  return <span className="chip">{tn('Call %d', { d: dayShort(f.nextOn) })}</span>
}

/** "2,500 EGP cheaper than ours" for a better price found somewhere else. */
function GapText({ f }: { f: FollowUp }) {
  const gap = priceGap(f)
  if (gap === null) return null
  return <>{gap > 0 ? tn('%n EGP cheaper than ours', { n: money(gap) }) : gap < 0 ? tn('%n EGP more than ours', { n: money(-gap) }) : t('Same as ours')}</>
}

export function FollowUpsView() {
  const desktop = useDesktop()
  const today = cairoNow().date
  const [open, setOpen] = useState<FollowUp[] | null>(null)
  const [closed, setClosed] = useState<FollowUp[] | null>(null)
  const [error, setError] = useState('')
  const [show, setShow] = useKept<Show>('followups.show', 'open')
  const [reason, setReason] = useKept('followups.reason', 'any')
  const [sales, setSales] = useKept('followups.sales', '')
  const [search, setSearch] = useKept('followups.search', '')
  const [selected, setSelected] = useState<string | null>(null)
  const [editing, setEditing] = useState<FollowUp | null>(null)

  useEffect(() => followups.watchOpen((list) => { setOpen(list); setError('') }, (e) => setError(String(e))), [])
  const wantClosed = show === 'won' || show === 'lost' || show === 'all' || search.trim().length >= 3
  useEffect(() => {
    if (!wantClosed || closed) return
    followups.loadClosed().then(setClosed, (e) => setError(String(e)))
  }, [wantClosed, closed])

  const all = useMemo(() => {
    const byId = new Map<string, FollowUp>()
    for (const x of closed ?? []) byId.set(x.id, x)
    for (const x of open ?? []) byId.set(x.id, x)
    return [...byId.values()]
  }, [open, closed])

  const inShow = (x: FollowUp) => show === 'all' ? true : show === 'open' ? !x.closed : show === 'due' ? followUpDue(x, today) : x.status === show
  // Reason and Sales man can each hold several choices (data/picks.ts).
  // "No reason yet" is an empty reason, so in the filter it goes by 'none' (an empty choice would clear the filter).
  const okReason = (x: FollowUp) => reason === 'any' || picked(reason, x.reason || 'none')
  const okSales = (x: FollowUp) => picked(sales, x.sales)
  const found = all.filter((x) => (search.trim() ? matchesFollowUp(x, search) : inShow(x)))
  const list = found
    .filter((x) => okReason(x) && okSales(x))
    .sort((a, b) => {
      const da = followUpDue(a, today), db = followUpDue(b, today)
      if (da !== db) return da ? -1 : 1
      if (da && db && a.nextOn !== b.nextOn) return a.nextOn < b.nextOn ? -1 : 1
      return b.date !== a.date ? (b.date > a.date ? 1 : -1) : b.createdAt - a.createdAt
    })
  const current = all.find((x) => x.id === selected) ?? (desktop ? list[0] : undefined)
  const due = (open ?? []).filter((x) => followUpDue(x, today)).length

  const count = (f: (x: FollowUp) => boolean) => found.filter(f).length
  const salesList = [...new Set(all.map((x) => x.sales).filter(Boolean))].sort((a, b) => a.localeCompare(b))
  const statusCount = (s: FollowStatus) => all.filter((x) => x.status === s).length

  const detail = current && (
    <FollowDetail key={current.id} f={current} today={today} onEdit={() => setEditing(current)} onDeleted={() => setSelected(null)}
      onClosed={(f) => setClosed((c) => (c ? [f, ...c.filter((x) => x.id !== f.id)] : c))} />
  )

  return (
    <div className="mt leads followups">
      <div className="mt-top">
        <SearchBox value={search} onChange={setSearch} placeholder={t('Search name, number, product, notes')} />
      </div>
      <FilterBar>
        <FilterPick label={t('Show')} value={show} onChange={(v) => { setShow(v as Show); setSearch('') }}
          options={[
            { value: 'open', label: t('Open'), count: (open ?? []).length },
            { value: 'due', label: t('To call now'), count: due },
            ...STATUSES.map((s) => ({ value: s, label: t(STATUS_LABEL[s]), count: isClosed(s) && !closed ? undefined : statusCount(s) })),
            { value: 'all', label: t('All') },
          ]} />
        <FilterPick multi label={t('Reason')} value={reason} onChange={setReason}
          options={[{ value: 'any', label: t('Any reason'), count: count(okSales) }, ...REASONS.map((r) => ({ value: r || 'none', label: t(REASON_LABEL[r]), count: count((x) => x.reason === r && okSales(x)) }))]} />
        {salesList.length > 0 && (
          <FilterPick multi label={t('Sales man')} value={sales} onChange={setSales}
            options={[{ value: '', label: t('Everyone'), count: count(okReason) }, ...salesList.map((s) => ({ value: s, label: s, count: count((x) => x.sales === s && okReason(x)) }))]} />
        )}
      </FilterBar>
      {due > 0 && show !== 'due' && (
        <button className="banner banner-warn mt-late leads-due" onClick={() => { setShow('due'); setSearch('') }}>
          {tn(due === 1 ? '%n customer is waiting for a call.' : '%n customers are waiting for a call.', { n: due })} <b>{t('Show them')}</b>
        </button>
      )}
      {error && <p className="banner banner-bad mt-late" dir="ltr">{/permission/i.test(error) ? t('Your role does not allow this. Make sure the latest rules are published in Firebase.') : error}</p>}
      <div className={desktop ? 'mt-split' : ''}>
        <div className="mt-list">
          {open === null ? <p className="muted">{t('Loading…')}</p>
            : list.length === 0 ? <Empty icon="phone" text={search.trim() ? t('Nothing matches the search.') : show === 'open' ? t('Nothing to follow up. Quotations saved with "Save for follow-up" in the Builder show here.') : t('Nothing here.')} />
              : list.map((x) => (
                <button key={x.id} className={`mt-card${current?.id === x.id && desktop ? ' sel' : ''}${followUpDue(x, today) ? ' late' : ''}`} onClick={() => setSelected(x.id)}>
                  <span className="mt-row"><b dir="auto">{x.name || t('No name')}</b><StatusChip s={x.status} /></span>
                  <span className="t2"><bdi dir="ltr">{x.phone}</bdi> · {money(x.total)} EGP</span>
                  {x.reason && <span className="t2" dir="auto">{t(REASON_LABEL[x.reason])}{priceGap(x) !== null ? <> · <GapText f={x} /></> : null}</span>}
                  <span className="mt-row">
                    <small className="muted">{[dayShort(x.date), x.sales].filter(Boolean).join(' · ')}</small>
                    <NextChip f={x} today={today} />
                  </span>
                </button>
              ))}
          {(show === 'won' || show === 'lost' || show === 'all') && closed && closed.length >= 200 && <p className="muted small">{t('Showing the latest 200 closed ones.')}</p>}
        </div>
        {desktop && <div className="mt-side">{detail ?? <Empty icon="phone" text={t('Pick a customer to see the quotation and the calls.')} />}</div>}
      </div>
      {!desktop && current && <Sheet title={current.name || t('Store follow-up')} onClose={() => setSelected(null)}>{detail}</Sheet>}
      {editing && <DetailsForm f={editing} onClose={() => setEditing(null)} />}
    </div>
  )
}

function FollowDetail({ f, today, onEdit, onDeleted, onClosed }: { f: FollowUp; today: string; onEdit: () => void; onDeleted: () => void; onClosed: (f: FollowUp) => void }) {
  const [kind, setKind] = useState<StepKind | null>(null)
  const [note, setNote] = useState('')
  const [next, setNext] = useState(f.nextOn)
  const [busy, setBusy] = useState(false)
  const [why, setWhy] = useState<{ reason: Reason; otherPrice: string; otherShop: string }>({ reason: f.reason, otherPrice: f.otherPrice ? String(f.otherPrice) : '', otherShop: f.otherShop })
  const [asking, setAsking] = useState(false)
  const canFollow = mayFollow()
  const sum = totals(f.lines, f.extra, f.buildDiscount, f.vat)
  const whyChanged = why.reason !== f.reason || (asksPrice(why.reason) && ((parseMoney(why.otherPrice) ?? 0) !== f.otherPrice || why.otherShop.trim() !== f.otherShop))

  async function add() {
    if (!kind) return
    setBusy(true)
    const step = stepBy(kind, note)
    try {
      await followups.addStep(f, step, next)
      track('followups', 'followup.step', { what: label(f), note: [t(STEP_TITLE[kind]), step.note].filter(Boolean).join(': '), ref: f.id })
      setKind(null)
      setNote('')
    } catch (e) { refused(e) }
    setBusy(false)
  }
  async function move(status: FollowStatus) {
    if (status === f.status) return
    // Did not buy always asks why, right away.
    if (status === 'lost') return setAsking(true)
    setBusy(true)
    const step = stepBy('status', '', status)
    try {
      await followups.addStep(f, step)
      track('followups', 'followup.step', { what: label(f), note: `${t('Status')}: ${t(STATUS_LABEL[status])}`, ref: f.id })
      if (isClosed(status)) onClosed({ ...f, steps: [...f.steps, step], status, closed: true, nextOn: '', updatedAt: Date.now() })
    } catch (e) { refused(e) }
    setBusy(false)
  }
  async function saveWhy() {
    setBusy(true)
    const r = { reason: why.reason, otherPrice: parseMoney(why.otherPrice) ?? 0, otherShop: why.otherShop }
    try {
      await followups.setReason(f, r)
      track('followups', 'followup.step', { what: label(f), note: `${t('Reason')}: ${reasonText(r)}`, ref: f.id })
    } catch (e) { refused(e) }
    setBusy(false)
  }
  async function lost(r: { reason: Reason; otherPrice: number; otherShop: string }, said: string) {
    setBusy(true)
    try {
      await followups.notBought(f, r, said)
      track('followups', 'followup.step', { what: label(f), note: `${t('Status')}: ${t(STATUS_LABEL.lost)} · ${reasonText(r)}`, ref: f.id })
      setAsking(false)
      onClosed({ ...f, ...lostPatch(f, r, said), updatedAt: Date.now() })
    } catch (e) { refused(e) }
    setBusy(false)
  }
  async function remove() {
    if (!confirm(t('Delete this follow-up for good? The quotation and all the calls go with it.'))) return
    try {
      await followups.remove(f)
      track('followups', 'followup.deleted', { what: label(f), note: f.phone, ref: f.id })
      onDeleted()
    } catch (e) { refused(e) }
  }

  const wa = f.phone ? waNumber(f.phone) : ''
  const tel = f.phone.replace(/[^\d+]/g, '')
  const quiet = quietDays(f, today)
  return (
    <div className="mt-detail">
      <div className="mt-head">
        <div>
          <div className="mt-no">{tn('Quotation of %d', { d: dayShort(f.date) || '—' })} · {tn('saved by %n', { n: nameOf(f.createdBy, f.createdByName) || t('Someone') })}</div>
          <h2 dir="auto">{f.name || t('No name')}</h2>
        </div>
        <div className="mt-acts">
          {tel && <a className="btn btn-sm" href={`tel:${tel}`}><Icon name="phone" size={18} />{t('Call')}</a>}
          {wa && <a className="btn btn-sm mt-wa" href={`https://wa.me/${wa}`} target="_blank" rel="noreferrer"><Icon name="whatsapp" size={18} />WhatsApp</a>}
          {mayEdit() && <button className="btn btn-sm" onClick={onEdit}><Icon name="edit" size={18} />{t('Edit')}</button>}
          {mayDelete() && <button className="btn btn-sm mt-del" onClick={remove} aria-label={t('Delete')}><Icon name="trash" size={18} /></button>}
        </div>
      </div>
      {asking && <LostSheet f={f} busy={busy} onSave={lost} onClose={() => setAsking(false)} />}
      <dl className="mt-kv">
        <dt>{t('Number')}</dt><dd dir="ltr">{f.phone || '—'}</dd>
        <dt>{t('Sales man')}</dt><dd dir="auto">{f.sales || '—'}</dd>
        {f.notes && <><dt>{t('Notes')}</dt><dd className="plain" dir="auto">{f.notes}</dd></>}
      </dl>

      <div className="fu-quote">
        <h3 className="mt-h3">{t('The quotation')}</h3>
        <ul>
          {f.lines.map((l) => (
            <li key={l.id}><span dir="auto">{l.qty > 1 ? `${l.qty} × ` : ''}{l.name}</span><b>{money((l.alone ?? l.in ?? 0) * l.qty)}</b></li>
          ))}
        </ul>
        {sum.discount > 0 && <div className="fu-sub"><span>{t('Discount')}</span><b>−{money(sum.discount)}</b></div>}
        {f.vat && <div className="fu-sub fu-vat"><span>{tn('VAT (%n%)', { n: VAT_RATE })}</span><b>+{money(sum.vat)}</b></div>}
        <div className="fu-total"><span>{t('TOTAL')}</span><b>{money(f.total)} <small>EGP</small></b></div>
      </div>

      <div className="lead-status">
        <span className="small t2">{t('Status')}</span>
        <div className="seg lead-seg">
          {STATUSES.map((s) => <button key={s} type="button" className={f.status === s ? 'on' : ''} disabled={!canFollow || busy} onClick={() => move(s)}>{t(STATUS_LABEL[s])}</button>)}
        </div>
      </div>

      <div className="fu-why">
        <b>{t('Why did they not buy?')}</b>
        {canFollow ? (
          <div className="form">
            <label><span>{t('Reason')}</span>
              <select value={why.reason} onChange={(e) => setWhy((w) => ({ ...w, reason: e.target.value as Reason }))}>
                {REASONS.map((r) => <option key={r} value={r}>{t(REASON_LABEL[r])}</option>)}
              </select>
            </label>
            {asksPrice(why.reason) && (
              <div className="form-row two">
                <label><span>{t('Price they found (EGP)')}</span><input inputMode="numeric" dir="ltr" value={why.otherPrice} placeholder="0" onChange={(e) => setWhy((w) => ({ ...w, otherPrice: e.target.value }))} /></label>
                <label><span>{t('Which shop')}</span><input dir="auto" value={why.otherShop} onChange={(e) => setWhy((w) => ({ ...w, otherShop: e.target.value }))} /></label>
              </div>
            )}
            {asksPrice(why.reason) && (parseMoney(why.otherPrice) ?? 0) > 0 && <p className="hint"><GapText f={{ ...f, otherPrice: parseMoney(why.otherPrice) ?? 0 }} /></p>}
            {why.reason === 'store' && <p className="hint">{t('Write what went wrong in the store with "Customer said" below.')}</p>}
            {whyChanged && <div className="mt-acts end"><button className="btn btn-sm btn-primary" disabled={busy} onClick={saveWhy}>{t('Save reason')}</button></div>}
          </div>
        ) : (
          <p dir="auto">{reasonText(f)} {priceGap(f) !== null && <span className="muted">(<GapText f={f} />)</span>}</p>
        )}
      </div>

      {!f.closed && (
        <div className={`mt-due${followUpDue(f, today) ? ' bad' : ''}`}>
          <span>{f.nextOn ? <NextChip f={f} today={today} /> : t('No call day set')}</span>
          <span>{quiet === 0 ? t('Last contact today') : tn(quiet === 1 ? 'Last contact %n day ago' : 'Last contact %n days ago', { n: quiet })}</span>
        </div>
      )}
      {canFollow && <div className="mt-add">
        <b>{t('Add a follow-up')}</b>
        <div className="mt-quick">
          {ADDABLE.map((k) => <button key={k} className={kind === k ? 'on' : ''} onClick={() => { setKind(kind === k ? null : k); setNext(f.nextOn) }}>{t(STEP_BUTTON[k]!)}</button>)}
        </div>
        {kind && (
          <div className="form">
            <textarea rows={2} value={note} onChange={(e) => setNote(e.target.value)} dir="auto" autoFocus
              placeholder={t(kind === 'reply' ? 'What did the customer say?' : kind === 'called' ? 'How did the call go? (optional)' : 'Note')} />
            {!f.closed && (
              <div className="lead-next">
                <label><span>{t('Call again on')}</span><input type="date" value={next} min={today} onChange={(e) => setNext(e.target.value)} /></label>
                <div className="mt-quick">
                  {[1, 2, 3, 7].map((n) => <button key={n} type="button" className={next === addDays(today, n) ? 'on' : ''} onClick={() => setNext(addDays(today, n))}>{n === 1 ? t('Tomorrow') : tn('In %n days', { n })}</button>)}
                  <button type="button" className={next === '' ? 'on' : ''} onClick={() => setNext('')}>{t('None')}</button>
                </div>
              </div>
            )}
            <div className="mt-acts end">
              <button className="btn btn-sm" onClick={() => setKind(null)}>{t('Cancel')}</button>
              <button className="btn btn-sm btn-primary" disabled={busy || (kind !== 'called' && !note.trim())} onClick={add}>{t('Add')}</button>
            </div>
          </div>
        )}
      </div>}
      <div>
        <h3 className="mt-h3">{t('Follow-up log')}</h3>
        <ol className="mt-log">
          {f.steps.map((s, i) => ({ s, i })).reverse().map(({ s, i }) => (
            <li key={`${s.at}-${i}`}>
              <span className={`mt-dot ${s.kind === 'status' && s.status ? (s.status === 'won' ? 'g' : s.status === 'lost' ? 'r' : 'b') : STEP_TONE[s.kind] ?? ''}`}>
                <Icon name={s.kind === 'reply' ? 'whatsapp' : s.kind === 'called' ? 'phone' : s.kind === 'status' ? 'check' : s.kind === 'saved' ? 'builder' : 'edit'} size={13} />
              </span>
              <div>
                <h4>{s.kind === 'status' && s.status ? `${t('Status')}: ${t(STATUS_LABEL[s.status])}` : t(STEP_TITLE[s.kind])}</h4>
                {s.note && <p dir="auto">{s.note}</p>}
                <small>{when(s.at)} · {nameOf(s.by, s.byName) || t('Someone')}</small>
              </div>
            </li>
          ))}
        </ol>
      </div>
    </div>
  )
}

/** Choosing Did not buy: why (required), the price and shop they found, and what they said. */
function LostSheet({ f, busy, onSave, onClose }: { f: FollowUp; busy: boolean; onSave: (r: { reason: Reason; otherPrice: number; otherShop: string }, said: string) => void; onClose: () => void }) {
  const [reason, setReason] = useState<Reason>(f.reason)
  const [price, setPrice] = useState(f.otherPrice ? String(f.otherPrice) : '')
  const [shop, setShop] = useState(f.otherShop)
  const [said, setSaid] = useState('')
  const otherPrice = parseMoney(price) ?? 0
  const ok = reason !== '' && parseMoney(price) !== undefined
  return (
    <Sheet title={t('Why did they not buy?')} onClose={onClose}
      footer={<><button className="btn" onClick={onClose}>{t('Cancel')}</button><button className="btn btn-primary" disabled={!ok || busy} onClick={() => onSave({ reason, otherPrice: asksPrice(reason) ? otherPrice : 0, otherShop: asksPrice(reason) ? shop : '' }, said)}>{t('Save as Did not buy')}</button></>}>
      <div className="form">
        <div className="fu-reasons" role="radiogroup" aria-label={t('Reason')}>
          {REASONS.filter((r) => r !== '').map((r) => (
            <button key={r} type="button" role="radio" aria-checked={reason === r} className={reason === r ? 'on' : ''} onClick={() => setReason(r)}>{t(REASON_LABEL[r])}</button>
          ))}
        </div>
        {asksPrice(reason) && (
          <div className="form-row two">
            <label><span>{t('Price they found (EGP)')}</span><input inputMode="numeric" dir="ltr" value={price} placeholder="0" onChange={(e) => setPrice(e.target.value)} /></label>
            <label><span>{t('Which shop')}</span><input dir="auto" value={shop} onChange={(e) => setShop(e.target.value)} /></label>
          </div>
        )}
        {asksPrice(reason) && otherPrice > 0 && <p className="hint"><GapText f={{ ...f, otherPrice }} /></p>}
        <label><span>{t(reason === 'store' ? 'What went wrong in the store?' : reason === 'product' ? 'What were they looking for?' : 'What did the customer say? (optional)')}</span>
          <textarea rows={3} dir="auto" value={said} onChange={(e) => setSaid(e.target.value)} /></label>
      </div>
    </Sheet>
  )
}

function DetailsForm({ f, onClose }: { f: FollowUp; onClose: () => void }) {
  const [d, setD] = useState<DetailFields>({ name: f.name, phone: f.phone, notes: f.notes })
  const [busy, setBusy] = useState(false)
  const ok = d.name.trim() && phoneOk(d.phone)
  async function save() {
    if (!ok) return
    setBusy(true)
    try {
      await followups.editDetails(f, d)
      track('followups', 'followup.edited', { what: label({ ...f, name: d.name }), ref: f.id })
      onClose()
    } catch (e) { refused(e) }
    setBusy(false)
  }
  return (
    <Sheet title={t('Edit follow-up')} onClose={onClose}
      footer={<><button className="btn" onClick={onClose}>{t('Cancel')}</button><button className="btn btn-primary" disabled={!ok || busy} onClick={save}>{t('Save')}</button></>}>
      <div className="form">
        <div className="form-row two">
          <label><span>{t('Customer name')}</span><input value={d.name} onChange={(e) => setD((x) => ({ ...x, name: e.target.value }))} dir="auto" autoFocus /></label>
          <label><span>{t('Number')}</span><input value={d.phone} onChange={(e) => setD((x) => ({ ...x, phone: e.target.value }))} dir="ltr" inputMode="tel" placeholder="01xxxxxxxxx" /></label>
        </div>
        <label><span>{t('Notes')}</span><textarea rows={3} value={d.notes} onChange={(e) => setD((x) => ({ ...x, notes: e.target.value }))} dir="auto" /></label>
      </div>
    </Sheet>
  )
}
