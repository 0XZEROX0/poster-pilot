import type { KeyboardEvent, MouseEvent } from 'react'
import { slotOf } from '../data/builder'
import { bundleBefore, partsOut, quickText } from '../data/bundles'
import { money, type PriceCategory, type PriceItem } from '../data/prices'
import { allowed } from '../data/store'
import { t, tn } from '../i18n'
import { Sheet } from './Sheet'
import { Chip, Icon, showToast } from './ui'

// Prices > "Quick view" (perm 'prices.quick'): a PC build or bundle lists many parts that do not fit on its card,
// so this opens a large read-only window with all of them. It changes nothing, so it is also for roles that
// cannot open the product window (no Edit prices, no cost).

/** The small "Quick view" button on a build or bundle. It does not open the product window under it. */
export function QuickViewButton({ onOpen }: { onOpen: () => void }) {
  const go = (e: MouseEvent | KeyboardEvent) => { e.stopPropagation(); onOpen() }
  return (
    <button type="button" className="quick-btn" onClick={go} onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); go(e) } }} aria-label={t('Quick view')}>
      <Icon name="eye" size={14} /> {t('Quick view')}
    </button>
  )
}

/** "Send to Designer" on a bundle (perm 'prices.bundles.send') or a PC build (perm 'prices.builds.send'). */
export function SendBundleButton({ onSend }: { onSend: () => void }) {
  const go = (e: MouseEvent | KeyboardEvent) => { e.stopPropagation(); onSend() }
  return (
    <button type="button" className="quick-btn" onClick={go} onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); go(e) } }}>
      <Icon name="designer" size={14} /> {t('Send to Designer')}
    </button>
  )
}

/** The large window: name, prices and every part with its quantity and warranty. */
export function QuickViewSheet({ cat, item, cats, onSend, onClose }: { cat: PriceCategory; item: PriceItem; cats: PriceCategory[]; onSend?: () => void; onClose: () => void }) {
  const out = partsOut(item.parts, cats)
  const before = bundleBefore(item, cats)
  const after = item.alone ?? item.in
  const web = allowed('prices.web')
  const webShown = web && (item.online != null || item.onlineSale != null)
  const parts = item.parts ?? []
  const count = parts.reduce((a, p) => a + p.qty, 0)
  const copy = () => navigator.clipboard.writeText(quickText(item, web, (n) => `${before > n ? `${t('Before')}: ${money(before)}\n` : ''}${t('After')}: ${money(n)}`)).then(() => showToast(t('Copied. Paste it in WhatsApp or anywhere.')), () => showToast(t('Could not copy. Select the text and copy it by hand.')))
  return (
    <Sheet
      title={item.kind === 'build' ? t('PC build') : t('Bundle')}
      onClose={onClose}
      wide
      footer={<>
        <button className="btn" onClick={copy}>{t('Copy list')}</button>
        {onSend && <button className="btn quick-send" onClick={onSend}><Icon name="designer" size={16} /> {t('Send to Designer')}</button>}
        <button className="btn btn-primary" onClick={onClose}>{t('Close')}</button>
      </>}
    >
      <div className="quick-view">
        <div className="quick-head">
          <span className="muted" dir="auto">{item.company || cat.name}</span>
          <h3 dir="auto">{item.name || t('(no name)')}</h3>
          <span className="quick-tags">
            <Chip tone="info"><Icon name="lock" size={12} /> {tn('%n parts', { n: count })}</Chip>
            {item.warranty ? <Chip>{tn('%n y', { n: item.warranty })}</Chip> : null}
            {item.out && <Chip tone="bad">{t(item.soon ? 'Coming soon' : 'Out of stock')}</Chip>}
            {out.length > 0 && <Chip tone="warn">{tn(out.length === 1 ? '%n part out of stock' : '%n parts out of stock', { n: out.length })}</Chip>}
          </span>
        </div>
        <dl className="quick-prices">
          <div><dt>{t('Before')}</dt><dd><s>{before > 0 ? money(before) : '—'}</s></dd></div>
          <div className="quick-after"><dt>{t('After')}</dt><dd>{after != null ? money(after) : '—'}{after != null && before > after && <small> · {tn('Save %s', { s: money(before - after) })}</small>}</dd></div>
          {webShown && <div><dt>{t('Price before')}</dt><dd>{item.online != null ? money(item.online) : '—'}</dd></div>}
          {webShown && <div><dt>{t('Price after')}</dt><dd>{item.onlineSale != null ? money(item.onlineSale) : '—'}</dd></div>}
        </dl>
        {parts.length ? (
          <ol className="quick-parts">
            {parts.map((p, i) => (
              <li key={i} className={out.includes(i) ? 'quick-out' : undefined}>
                <span className="quick-slot">{t(slotOf(p.slot).label)}</span>
                <span className="quick-name" dir="auto">{p.qty > 1 && <b>{p.qty} × </b>}{p.name}</span>
                <span className="quick-war">{out.includes(i) && <Chip tone="warn">{t('Out of stock')}</Chip>} {p.warranty ? tn('%n y', { n: p.warranty }) : null}</span>
              </li>
            ))}
          </ol>
        ) : <p className="hint">{t('No parts saved.')}</p>}
        <p className="hint"><Icon name="lock" size={14} /> {item.kind === 'build' ? t('A PC build with a fixed price: it does not follow its parts’ prices.') : t('A bundle with a fixed price: it does not follow its products’ prices.')}</p>
      </div>
    </Sheet>
  )
}
