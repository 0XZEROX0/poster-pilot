import { useEffect, useMemo, useState, type KeyboardEvent, type MouseEvent } from 'react'
import { costs, useCostShown } from '../data/costs'
import { HISTORY_KINDS, isAdd, isRemove, kindOf, loadItemHistory, onlyKinds, stepOf, summaryOf, visible, WEB_PRICE_FIELDS, type HistoryKind, type HistoryLine, type ItemRef } from '../data/priceHistory'
import { picksOf } from '../data/picks'
import { fieldLabel, money, type FieldChange, type PriceCategory } from '../data/prices'
import { nameOf, useProfiles } from '../data/profiles'
import { allowed } from '../data/store'
import { locale, t, tn } from '../i18n'
import { Sheet } from './Sheet'
import { Chip, FilterPick, Icon } from './ui'

// Prices > item history (perm 'prices.history'): when a product was added, every edit and price change, and who made
// each. Opened from the clock on a product, from its window, or from its name in Changes (deleted products too).

/** The small clock on a product. It does not open the product window under it. */
export function HistoryButton({ onOpen }: { onOpen: () => void }) {
  const go = (e: MouseEvent | KeyboardEvent) => { e.stopPropagation(); onOpen() }
  return (
    <button type="button" className="quick-btn hist-btn" title={t('See item history')} aria-label={t('See item history')} onClick={go} onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); go(e) } }}>
      <Icon name="clock" size={14} />
    </button>
  )
}

const KIND_LABEL: Record<HistoryKind, string> = { price: 'Price changes', stock: 'Stock', website: 'Website', cost: 'Cost', details: 'Name and details' }
const ACT_LABEL: Partial<Record<HistoryLine['act'], string>> = {
  add: 'Added', 'build.add': 'Added', remove: 'Deleted', 'bulk.remove': 'Deleted', move: 'Moved to another category', bulk: 'Changed all by %', 'bulk.edit': 'Changed together',
}
const when = (ms: number) => new Date(ms).toLocaleString(locale(), { timeZone: 'Africa/Cairo', day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' })
const who = (l: HistoryLine) => nameOf(l.by, l.byName) || t('Someone')
/** "+200" or "-200", always read left to right. */
const signed = (n: number) => `${n > 0 ? '+' : '-'}${money(Math.abs(n))}`

/** What to call a line: "Price changed" when that is all it is, otherwise how it was made. */
const titleOf = (l: HistoryLine) => {
  if (ACT_LABEL[l.act]) return t(ACT_LABEL[l.act]!)
  const kinds = new Set(l.changes.map((c) => kindOf(c.f)))
  if (kinds.size !== 1) return t('Edited')
  const [k] = kinds
  return t(k === 'price' ? 'Price changed' : k === 'stock' ? 'Stock changed' : k === 'cost' ? 'Cost changed' : 'Edited')
}

function ChangeLine({ c, added }: { c: FieldChange; added: boolean }) {
  const costOn = useCostShown()
  const text = (x: string) => (c.f === 'cost' && !costOn ? (x ? '•••••' : '—') : (c.f === 'out' ? t(x) : x) || '—')
  const step = stepOf(c)
  return (
    <p className="hist-change">
      <span className="muted">{t(fieldLabel(c.f))}:</span>{' '}
      {!added && <><s dir="auto">{text(c.from)}</s> → </>}
      <b dir="auto">{text(c.to)}</b>
      {step !== null && step !== 0 && !added && <small className="muted" dir="ltr"> {signed(step)}</small>}
    </p>
  )
}

/** One product's history: the short answer on top, then every change, newest first. */
export function ItemHistorySheet({ cats, of, onClose }: { cats: PriceCategory[]; of: ItemRef; onClose: () => void }) {
  useProfiles()
  const web = allowed('prices.web')
  const canCost = allowed('cost')
  const [lines, setLines] = useState<HistoryLine[] | null>(null)
  const [failed, setFailed] = useState(false)
  const [kind, setKind] = useState('')
  useEffect(() => {
    let on = true
    setLines(null)
    setFailed(false)
    loadItemHistory(of, canCost ? (one) => costs.history(100, one) : undefined, (id) => cats.find((c) => c.id === id)?.name ?? id).then((l) => { if (on) setLines(l) }, () => { if (on) setFailed(true) })
    return () => { on = false }
    // Read once each time it is opened, not again on every change to the list behind it.
  }, [of, canCost]) // eslint-disable-line react-hooks/exhaustive-deps
  const cat = cats.find((c) => c.id === of.cat)
  const item = cat?.items.find((i) => i.id === of.pid)
  const all = useMemo(() => visible(lines ?? [], web), [lines, web])
  const sum = useMemo(() => summaryOf(all, item), [all, item])
  const shown = onlyKinds(all, picksOf(kind))
  const count = (k: HistoryKind) => all.filter((l) => !isAdd(l) && !isRemove(l) && l.changes.some((c) => kindOf(c.f) === k)).length
  const trails = sum.trails.filter((x) => web || !WEB_PRICE_FIELDS.includes(x.f))
  const gone = !item && all.length > 0 && isRemove(all[0]) ? all[0] : undefined
  const addedAt = sum.added?.at ?? item?.newAt
  return (
    <Sheet title={t('Item history')} onClose={onClose} wide footer={<button className="btn btn-primary" onClick={onClose}>{t('Close')}</button>}>
      <div className="quick-view">
        <div className="quick-head">
          <span className="muted" dir="auto">{cat?.name ?? of.cat}</span>
          <h3 dir="auto">{item?.name ?? of.name}</h3>
          {gone && <span className="quick-tags"><Chip tone="bad">{t('Deleted')}</Chip></span>}
        </div>
        {failed ? <p className="small alert">{t('Could not load the history. Check the connection.')}</p> : lines === null ? <p className="muted">{t('Loading…')}</p> : <>
          <dl className="quick-prices hist-facts">
            <div><dt>{t('Added')}</dt><dd>{addedAt ? when(addedAt) : t('Before the history started')}</dd>{sum.added && <small className="muted" dir="auto">{who(sum.added)}</small>}</div>
            <div><dt>{t('Last edited')}</dt><dd>{sum.edited ? when(sum.edited.at) : t('Not edited yet')}</dd>{sum.edited && <small className="muted" dir="auto">{who(sum.edited)}</small>}</div>
            <div><dt>{t('Last price change')}</dt><dd>{sum.priced ? when(sum.priced.at) : t('No price change')}</dd>{sum.priced && <small className="muted">{sum.priceEdits === 1 ? t('Changed once') : tn('Changed %n times', { n: sum.priceEdits })}</small>}</div>
            {gone && <div><dt>{t('Deleted')}</dt><dd>{when(gone.at)}</dd><small className="muted" dir="auto">{who(gone)}</small></div>}
          </dl>
          {trails.length > 0 && (
            <table className="hist-prices">
              <thead><tr><th>{t('Price')}</th><th>{t('First price')}</th><th>{item ? t('Price now') : t('Last price')}</th><th>{t('Difference')}</th></tr></thead>
              <tbody>
                {trails.map((x) => {
                  const d = x.first !== null && x.now !== null ? x.now - x.first : null
                  return <tr key={x.f}><td>{t(fieldLabel(x.f))}</td><td>{money(x.first)}</td><td><b>{money(x.now)}</b></td><td dir="ltr">{d === null ? '—' : d === 0 ? '0' : `${signed(d)}${x.first ? ` (${((d / x.first) * 100).toFixed(1)}%)` : ''}`}</td></tr>
                })}
              </tbody>
            </table>
          )}
          {all.length > 0 && (
            <div className="hist-filter">
              <FilterPick multi label={t('Show')} value={kind} onChange={setKind}
                options={[{ value: '', label: t('All changes'), count: all.length }, ...HISTORY_KINDS.filter((k) => k !== 'cost' || canCost).map((k) => ({ value: k, label: t(KIND_LABEL[k]), count: count(k) }))]} />
            </div>
          )}
          {all.length === 0 ? <p className="muted">{t('No changes since it came into the app.')}</p> : shown.length === 0 ? <p className="muted">{t('Nothing matches.')}</p> : (
            <ol className="hist-lines">
              {shown.map((l) => {
                const add = isAdd(l)
                // A new product's line lists all its fields: only the prices it started with are shown.
                const changes = add ? l.changes.filter((c) => kindOf(c.f) === 'price' && c.to) : isRemove(l) ? [] : l.changes
                return (
                  <li key={l.id} className={add ? 'hist-add' : isRemove(l) ? 'hist-gone' : l.changes.some((c) => kindOf(c.f) === 'price') ? 'hist-price' : ''}>
                    <div className="hist-line-head"><b>{titleOf(l)}</b><time className="muted" dateTime={new Date(l.at).toISOString()}>{when(l.at)}</time></div>
                    <span className="muted" dir="auto">{who(l)}</span>
                    {changes.map((c, i) => <ChangeLine key={i} c={c} added={add} />)}
                  </li>
                )
              })}
            </ol>
          )}
          {!sum.added && <p className="hint">{t('This product was in the price list before changes were recorded, so older changes are not listed.')}</p>}
        </>}
      </div>
    </Sheet>
  )
}
