import { useState } from 'react'
import { allowed } from '../data/store'
import { bulkPatches, newProductId, parseMoney, prices, stockPatch, TAG_LABEL, type StockState, tagOf, type PriceTag, type ItemPatch, type ManyStep, type PriceCategory, type PriceItem } from '../data/prices'
import { costKey, costs, type CostMap } from '../data/costs'
import { t, tn } from '../i18n'
import { Sheet } from './Sheet'
import { Icon, showToast } from './ui'
import { addDays, cairoNow } from '../data/logic'
import { nameOf } from '../data/profiles'
import { ASK_LABEL, ASKS, itemsTitle, MAX_ITEMS, tasks, type Ask } from '../data/tasks'
import { useMembers } from './SendTo'

// Prices: tick several products (or all that the filters show), then change them together, delete them
// ('Change many products at once', perm 'prices.bulk' with 'prices.edit') or send them to Designer as offers
// ('Send products to Designer', perm 'prices.designer' with 'offers.create').

export type Ticked = { cat: PriceCategory; item: PriceItem }
export const tickId = (cat: PriceCategory, item: PriceItem) => `${cat.id}/${item.id}`

/** The tick box on a row or card. Its click does not open the product. */
export function TickBox({ on, onToggle, name }: { on: boolean; onToggle: () => void; name: string }) {
  return (
    <input
      type="checkbox"
      className="tick"
      checked={on}
      aria-label={`${t('Select')}: ${name}`}
      onClick={(e) => e.stopPropagation()}
      onKeyDown={(e) => e.stopPropagation()}
      onChange={onToggle}
    />
  )
}

/** The bar over the page while products are ticked. */
export function PriceBulkBar({ n, total, onAll, onNone, onEdit, onDelete, onSend, onSendTo }: { n: number; total: number; onAll: () => void; onNone: () => void; onEdit?: () => void; onDelete?: () => Promise<void>; onSend?: () => void; onSendTo?: () => void }) {
  const [asking, setAsking] = useState(false)
  const [busy, setBusy] = useState(false)
  if (!n) return null
  const del = async () => {
    if (!asking) return setAsking(true)
    setBusy(true)
    await onDelete?.()
    setBusy(false)
    setAsking(false)
  }
  return (
    <div className="bulk-bar" role="toolbar" aria-label={t('Selected products')}>
      <span className="bulk-count"><b>{n}</b> {t('selected')}</span>
      <button className="link" onClick={n < total ? onAll : onNone}>{n < total ? `${t('Select all')} (${total})` : t('Select none')}</button>
      <span className="bulk-actions">
        {onSend && <button className="btn btn-small btn-primary" disabled={busy} onClick={onSend}><Icon name="designer" size={16} />{t('Send to Designer')}</button>}
        {onSendTo && <button className="btn btn-small" disabled={busy} onClick={onSendTo}><Icon name="send" size={16} />{t('Send to a member')}</button>}
        {onEdit && <button className="btn btn-small" disabled={busy} onClick={onEdit}><Icon name="edit" size={16} />{t('Edit')}</button>}
        {onDelete && <button className="btn btn-small btn-danger" disabled={busy} onClick={del}><Icon name="trash" size={16} />{asking ? tn('Yes, delete %n', { n }) : t('Delete')}</button>}
      </span>
      <button className="icon-btn" onClick={onNone} aria-label={t('Cancel')}><Icon name="close" size={18} /></button>
    </div>
  )
}

/** Deletes the ticked products (and what they cost, for those who may see cost). */
export async function deleteTicked(list: Ticked[], costMap: CostMap | null) {
  try {
    await prices.many(list.map(({ cat, item }) => ({ cat: cat.id, item, remove: true })))
    if (costMap) await Promise.all(list.filter(({ cat, item }) => costMap[costKey(cat.id, item.id)] !== undefined).map(({ cat, item }) => costs.remove(cat.id, item.id).catch(() => {})))
    showToast(tn('%n products deleted', { n: list.length }))
    return true
  } catch (e) {
    showToast((e as { code?: string }).code === 'permission-denied' ? t('Your role does not allow this.') : t('Could not save. Check the connection.'))
    return false
  }
}

type Keep<T> = '' | T

/** What to change on every ticked product. Each field starts as "Keep as is". */
export function ManyEditSheet({ list, cats, costMap, onClose, onDone }: { list: Ticked[]; cats: PriceCategory[]; costMap: CostMap | null; onClose: () => void; onDone: () => void }) {
  const [move, setMove] = useState('')
  const [stock, setStock] = useState<Keep<StockState>>('')
  const [shown, setShown] = useState<Keep<'show' | 'hide'>>('')
  const [company, setCompany] = useState('')
  const [warranty, setWarranty] = useState('')
  const [group, setGroup] = useState('')
  const [percent, setPercent] = useState('')
  const [which, setWhich] = useState<'both' | 'in' | 'alone'>('both')
  const [step, setStep] = useState(10)
  const [busy, setBusy] = useState(false)
  const companies = [...new Set(cats.flatMap((c) => c.items.map((i) => i.company.trim())).filter(Boolean))].sort((a, b) => a.localeCompare(b))

  const pct = percent.trim() ? Number(percent.replace(',', '.')) : 0
  const war = warranty.trim() ? parseMoney(warranty) : null
  const pctOk = !percent.trim() || (Number.isFinite(pct) && pct > -90 && pct < 500)
  // Prices by %: the same sum as "Change all by %", for each ticked product.
  const byPct = new Map(pct && pctOk ? bulkPatches(list.map((x) => x.item), pct, which, step).map((x) => [x.item, x.patch]) : [])
  const patchOf = (item: PriceItem): ItemPatch => {
    const p: ItemPatch = { ...(byPct.get(item) ?? {}) }
    if (stock) Object.assign(p, stockPatch(stock))
    if (shown) p.hidden = shown === 'hide' ? true : undefined
    if (company.trim()) p.company = company.trim()
    if (war !== null && war !== undefined) p.warranty = war
    if (group.trim()) p.group = group.trim()
    return p
  }
  // Moved products get a new id in their new category, made when Save is pressed.
  const stepsOf = (): ManyStep[] => {
    const seen = new Set<string>()
    const freshId = () => { let id = newProductId(); while (seen.has(id)) id = newProductId(); seen.add(id); return id }
    return list.map(({ cat, item }) => {
      const patch = patchOf(item)
      const to = move && move !== cat.id ? cats.find((c) => c.id === move) : undefined
      return to ? { cat: cat.id, item, patch, move: { cat: to.id, catName: to.name, fromName: cat.name, id: freshId() } } : { cat: cat.id, item, patch }
    })
  }
  const steps = stepsOf()
  const touched = steps.filter((s) => s.move || Object.keys(s.patch ?? {}).some((k) => (s.patch as Record<string, unknown>)[k] !== (s.item as unknown as Record<string, unknown>)[k])).length

  const save = async () => {
    if (!pctOk || war === undefined) return showToast(t('Not a number.'))
    if (!touched) return onClose()
    setBusy(true)
    try {
      const final = stepsOf()
      await prices.many(final)
      // What moved products cost moves with them (only for those who may see cost).
      if (costMap) for (const s of final) {
        const c = s.move ? costMap[costKey(s.cat, s.item.id)] : undefined
        if (s.move && c !== undefined && c !== null) await costs.move({ cat: s.cat, pid: s.item.id }, { cat: s.move.cat, pid: s.move.id }, c).catch(() => {})
      }
      showToast(tn('%n products changed', { n: touched }))
      onDone()
    } catch (e) {
      showToast((e as { code?: string }).code === 'permission-denied' ? t('Your role does not allow this.') : t('Could not save. Check the connection.'))
      setBusy(false)
    }
  }

  return (
    <Sheet title={tn('Edit %n products', { n: list.length })} onClose={onClose} footer={<button className="btn btn-primary" disabled={busy || !touched} onClick={save}>{touched ? tn('Change %n products', { n: touched }) : t('Nothing to change yet')}</button>}>
      <div className="form narrow">
        <p className="hint">{t('Only what you choose here changes. Everything left on "Keep as is" stays as it is on each product.')}</p>
        <label><span>{t('Category')}</span>
          <select value={move} onChange={(e) => setMove(e.target.value)}>
            <option value="">{t('Keep as is')}</option>
            {cats.map((c) => <option key={c.id} value={c.id}>{t('Move to')} {c.name}</option>)}
          </select>
        </label>
        <div className="form-row two">
          <label><span>{t('Stock')}</span>
            <select value={stock} onChange={(e) => setStock(e.target.value as typeof stock)}>
              <option value="">{t('Keep as is')}</option>
              <option value="in">{t('In stock')}</option>
              <option value="out">{t('Out of stock')}</option>
              {(allowed('prices.soon') || stock === 'soon') && <option value="soon">{t('Coming soon')}</option>}
            </select>
          </label>
          <label><span>{t('In builds and pickers')}</span>
            <select value={shown} onChange={(e) => setShown(e.target.value as typeof shown)}>
              <option value="">{t('Keep as is')}</option>
              <option value="show">{t('Shown')}</option>
              <option value="hide">{t('Hidden')}</option>
            </select>
          </label>
        </div>
        <label><span>{t('Company')}</span>
          <input dir="auto" list="many-companies" value={company} placeholder={t('Keep as is')} onChange={(e) => setCompany(e.target.value)} />
          <datalist id="many-companies">{companies.map((c) => <option key={c} value={c} />)}</datalist>
        </label>
        <div className="form-row two">
          <label><span>{t('Warranty (years)')}</span><input inputMode="numeric" value={warranty} placeholder={t('Keep as is')} onChange={(e) => setWarranty(e.target.value)} /></label>
          <label><span>{t('Group')}</span><input dir="auto" value={group} placeholder={t('Keep as is')} onChange={(e) => setGroup(e.target.value)} /></label>
        </div>
        <fieldset className="web-prices">
          <legend><Icon name="prices" size={14} />{t('Prices')}</legend>
          <div className="form-row two">
            <label><span>{t('Change by % (use - to lower)')}</span><input inputMode="decimal" value={percent} placeholder={t('Keep as is')} onChange={(e) => setPercent(e.target.value)} /></label>
            <label><span>{t('Round to')}</span><select value={step} onChange={(e) => setStep(Number(e.target.value))}>{[1, 10, 50, 100].map((s) => <option key={s} value={s}>{s}</option>)}</select></label>
          </div>
          <label><span>{t('Which prices')}</span>
            <select value={which} onChange={(e) => setWhich(e.target.value as typeof which)}>
              <option value="both">{t('In build and alone')}</option>
              <option value="in">{t('In build only')}</option>
              <option value="alone">{t('Alone only')}</option>
            </select>
          </label>
        </fieldset>
        {list.some((x) => x.item.kind) && <p className="hint">{t('Builds and bundles keep their fixed price unless you change prices by % here.')}</p>}
        <ul className="changes many-list">
          {list.slice(0, 6).map(({ cat, item }) => <li key={`${cat.id}/${item.id}`} dir="auto">{item.name} <span className="muted">· {cat.name}</span></li>)}
          {list.length > 6 && <li className="muted">{tn('and %n more', { n: list.length - 6 })}</li>}
        </ul>
      </div>
    </Sheet>
  )
}

/**
 * Send the ticked products to a member ('Send products to a member'): who, what to do (make a design, an ad, post it,
 * add it to the website, check the price), a note and, if needed, the day. It lands in their tasks and under their bell;
 * opening it shows only these products in Prices. Products never on the website suggest "Add it to the website".
 */
export function PriceSendSheet({ list, onClose, onSent }: { list: Ticked[]; onClose: () => void; onSent: () => void }) {
  const members = useMembers()
  const offWeb = list.filter((x) => !x.item.web).length
  const [to, setTo] = useState('')
  const [ask, setAsk] = useState<Ask>(offWeb === list.length ? 'website' : 'design')
  const [note, setNote] = useState('')
  const [due, setDue] = useState('')
  const [busy, setBusy] = useState(false)
  const today = cairoNow().date
  const sending = list.slice(0, MAX_ITEMS)
  async function send() {
    if (!to) return showToast(t('Choose who gets it.'))
    setBusy(true)
    try {
      const items = sending.map(({ cat, item }) => ({ c: cat.id, p: item.id, n: item.name }))
      await tasks.send({ app: 'prices', ref: `${items[0].c}/${items[0].p}`, title: itemsTitle(items), note, due, ask, items, to, toName: nameOf(to) })
      showToast(tn('Sent to %name', { name: nameOf(to) || t('Someone') }))
      onSent()
    } catch (e) {
      showToast((e as { code?: string }).code === 'permission-denied' ? t('Your role does not allow this. Make sure the latest rules are published in Firebase.') : t('Could not save. Check the connection.'))
    }
    setBusy(false)
  }
  return (
    <Sheet title={t('Send to a member')} onClose={onClose}
      footer={<div className="actions"><button className="btn btn-primary" disabled={busy || !to} onClick={send}><Icon name="send" size={18} />{t('Send')}</button><button className="btn btn-ghost" onClick={onClose}>{t('Cancel')}</button></div>}>
      <div className="form">
        <label><span>{t('Send to')}</span>
          <select value={to} onChange={(e) => setTo(e.target.value)} autoFocus>
            <option value="">{t('Choose a member')}</option>
            {members.map((m) => <option key={m.uid} value={m.uid}>{m.name}</option>)}
          </select>
        </label>
        <label><span>{t('What should they do?')}</span>
          <select value={ask} onChange={(e) => setAsk(e.target.value as Ask)}>
            {ASKS.map((a) => <option key={a} value={a}>{t(ASK_LABEL[a])}</option>)}
          </select>
        </label>
        <label><span>{t('Note (optional)')}</span><textarea dir="auto" rows={3} maxLength={1000} value={note} onChange={(e) => setNote(e.target.value)} /></label>
        <label><span>{t('Done by (optional)')}</span><input type="date" value={due} min={today} max={addDays(today, 365)} onChange={(e) => setDue(e.target.value)} /></label>
        <div className="send-items">
          <span className="muted">{tn(sending.length === 1 ? '%n product' : '%n products', { n: sending.length })}{list.length > MAX_ITEMS ? ` · ${tn('only the first %n are sent', { n: MAX_ITEMS })}` : ''}</span>
          <ul>
            {sending.map(({ cat, item }) => (
              <li key={`${cat.id}/${item.id}`}>
                <span dir="auto">{item.name}</span>
                <span className="send-tags">
                  {allowed('prices.tags') && tagOf(item) && <span className={`ptag ptag-${tagOf(item)}`}>{t(TAG_LABEL[tagOf(item) as PriceTag])}</span>}
                  {!item.web && <span className="chip chip-warn">{t('Not on the website')}</span>}
                </span>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </Sheet>
  )
}
