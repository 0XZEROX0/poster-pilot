import { useState, type ReactNode } from 'react'
import { myNameFor } from '../data/profiles'
import { getAuth } from 'firebase/auth'
import { firestore } from '../data/firebase'
import { money, prices, type PriceCategory, type PriceItem } from '../data/prices'
import { mktOf, webPrice, type MktView } from '../data/priceMarket'
import type { MarketHit } from '../data/types'
import { locale, t } from '../i18n'
import { Sheet } from './Sheet'
import { Icon, showToast } from './ui'

// Competitor prices on the Prices page, only for people who may edit prices: a red line on a product that a shop
// sells cheaper than the website, a sheet that says who is cheaper, and Check again / Ignore / change the price.

const egp = (n: number) => `${money(n)} EGP`
const when = (ms: number) => new Date(ms).toLocaleString(locale(), { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })
const fail = () => showToast(t('Could not save. Check the connection.'))
const me = () => (firestore ? myNameFor(getAuth(firestore.app).currentUser) : 'You')

export const checkAgain = (cat: string, item: PriceItem) =>
  prices.mark(cat, item.id, { mktAsk: Date.now() }).then(() => showToast(t('Checking competitor prices again')), fail)

/**
 * The line on a card or a table row: red with who is cheapest when a shop is cheaper than the website,
 * "Checking…" after Check again. Nothing otherwise, so the list stays calm.
 */
export function MarketLine({ item, onOpen }: { item: PriceItem; onOpen: () => void }) {
  const v = mktOf(item)
  if (v.state === 'checking') return <span className="mkt-line mkt-checking">{t('Checking competitor prices…')}</span>
  if (v.state !== 'done' || !v.cheaper.length || v.ignored || !v.ours) return null
  const best = v.cheaper[0]
  return (
    <button className="mkt-line mkt-cheaper" onClick={onOpen} title={t('See who is cheaper')}>
      <Icon name="fix" size={14} />
      <span>{v.cheaper.length === 1 ? t('Cheaper at {shop}').replace('{shop}', best.shop) : t('{n} shops are cheaper').replace('{n}', String(v.cheaper.length))}</span>
      <b dir="ltr">{money(best.price)} (−{money(v.ours - best.price)})</b>
    </button>
  )
}

/** Draws a price edit box (the Prices page's own), so a price can be changed right in the panel. */
export type PriceCellFn = (value: number | null, label: string, onSave: (v: number | null) => void) => ReactNode

const stockText = (h: MarketHit) => (h.inStock === false ? t('out of stock') : h.inStock === null ? t('stock unknown') : '')

/** Everything the check found for one product, with the buttons. Used in the sheet and in the product's own page. */
export function MarketPanel({ cat, item, cell }: { cat: PriceCategory; item: PriceItem; cell?: PriceCellFn }) {
  const [busy, setBusy] = useState(false)
  const v: MktView = mktOf(item)
  const ours = webPrice(item)
  const run = async (f: () => Promise<unknown>) => { setBusy(true); try { await f() } finally { setBusy(false) } }
  const ignore = (price: number) => run(() => prices.mark(cat.id, item.id, { mktIgnore: { price, at: Date.now(), byName: me() } }).then(() => showToast(t('Ignored until a shop goes lower')), fail))
  const unignore = () => run(() => prices.mark(cat.id, item.id, { mktIgnore: null }).catch(fail))
  const save = (field: 'online' | 'onlineSale', value: number | null) => prices.save(cat.id, item.id, { [field]: value }, item).catch(fail)
  const tone = v.state === 'done' && v.cheaper.length ? (v.ignored ? 'mkt-panel-ignored' : 'mkt-panel-bad') : v.state === 'done' && v.hits.length ? 'mkt-panel-good' : ''
  return (
    <section className={`mkt-panel ${tone}`}>
      <div className="mkt-panel-head">
        <b>{t('Competitor prices')}</b>
        <button className="btn btn-ghost btn-small" disabled={busy || v.state === 'checking'} onClick={() => run(() => checkAgain(cat.id, item))}><Icon name="redo" size={16} />{t('Check again')}</button>
      </div>
      {v.state === 'checking' && <p className="muted small">{t('Checking competitor prices…')}</p>}
      {v.state === 'none' && <p className="muted small">{t('Not checked yet. It is checked every day at 12 PM, or now with Check again.')}</p>}
      {v.state === 'error' && <p className="small">{t('The check did not work this time.')} <span className="muted" dir="auto">{v.error}</span></p>}
      {v.state === 'done' && (
        <>
          <p className="mkt-verdict">
            <span>{t('Your website price')}: <b dir="ltr">{ours ? egp(ours) : '—'}</b></span>
            {!ours ? <span className="muted">{t('No website price to compare with.')}</span>
              : !v.hits.length ? <span className="muted">{t('Not found at the shops')}</span>
              : v.cheaper.length ? <span className="mkt-bad">{v.cheaper.length === 1 ? t('1 shop is cheaper') : t('{n} shops are cheaper').replace('{n}', String(v.cheaper.length))} · {t('cheapest')} <b dir="ltr">{egp(v.cheaper[0].price)}</b> ({v.cheaper[0].shop})</span>
              : <span className="mkt-good">{t('No shop is cheaper.')}</span>}
            {v.ignored && item.mktIgnore && <span className="muted">{t('Ignored by {name} on {date}. It shows again if a shop goes lower than {price}.').replace('{name}', item.mktIgnore.byName || '—').replace('{date}', when(item.mktIgnore.at)).replace('{price}', money(item.mktIgnore.price))}</span>}
          </p>
          {v.hits.length > 0 && (
            <ul className="mkt-hits">
              {v.hits.map((h, i) => {
                const lower = Boolean(ours && h.inStock !== false && h.price < ours)
                return (
                  <li key={i} className={lower ? 'mkt-hit-lower' : ''}>
                    <span className="mkt-shop">{h.shop}</span>
                    <a href={h.url} target="_blank" rel="noreferrer" dir="ltr">{egp(h.price)}</a>
                    {ours ? <span className={`mkt-diff${lower ? ' mkt-bad' : ''}`} dir="ltr">{h.price < ours ? '−' : h.price > ours ? '+' : '±'}{money(Math.abs(h.price - ours))}</span> : <span />}
                    <span className="mkt-title muted small" dir="auto">{h.title}{stockText(h) && ` · ${stockText(h)}`}{h.note && ` · ${h.note}`}</span>
                  </li>
                )
              })}
            </ul>
          )}
          {cell && ours !== null && v.cheaper.length > 0 && (
            <div className="mkt-change">
              <span className="small muted">{t('Change your website price')}</span>
              <div className="mkt-change-cells">
                <label><span>{t('Price before')}</span>{cell(item.online ?? null, t('Price before'), (n) => save('online', n))}</label>
                <label><span>{t('Price after')}</span>{cell(item.onlineSale ?? null, t('Price after'), (n) => save('onlineSale', n))}</label>
              </div>
            </div>
          )}
          <div className="mkt-actions">
            {v.cheaper.length > 0 && !v.ignored && <button className="btn btn-small" disabled={busy} onClick={() => ignore(v.cheaper[0].price)}><Icon name="close" size={16} />{t('Ignore')}</button>}
            {item.mktIgnore && <button className="btn btn-ghost btn-small" disabled={busy} onClick={unignore}>{t('Stop ignoring')}</button>}
          </div>
          <p className="muted small">{t('Checked')} {when(v.at)}{v.shops.length ? ` · ${v.shops.join(', ')}` : ''}</p>
        </>
      )}
    </section>
  )
}

/** "Who is cheaper": the panel on its own, opened from the red line. */
export function MarketSheet({ cat, item, onClose, cell }: { cat: PriceCategory; item: PriceItem; onClose: () => void; cell?: PriceCellFn }) {
  return (
    <Sheet title={item.name} onClose={onClose}>
      <MarketPanel cat={cat} item={item} cell={cell} />
    </Sheet>
  )
}
