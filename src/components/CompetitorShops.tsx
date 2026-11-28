import { useEffect, useState } from 'react'
import { cleanUrl, competitorShops, homeOf, KIND_TEXT, shopState, type CompetitorShop, type ShopState } from '../data/competitorShops'
import { money } from '../data/prices'
import { locale, t } from '../i18n'
import { Sheet } from './Sheet'
import { Chip, Icon, showToast } from './ui'

// Prices > Competitor shops: the shops both price checks compare with (offers, and every price list product).
// People who may edit prices see the list, add a shop by name and link, change or switch one off, and test it.

const fail = (e: unknown) => showToast((e as { code?: string }).code === 'permission-denied' ? t('Your role does not allow this.') : t('Could not save. Check the connection.'))
const when = (ms: number) => new Date(ms).toLocaleString(locale(), { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })

const STATE: Record<ShopState, { tone: 'neutral' | 'good' | 'warn' | 'bad' | 'info'; text: string }> = {
  off: { tone: 'neutral', text: 'Off' },
  testing: { tone: 'info', text: 'Testing…' },
  untested: { tone: 'neutral', text: 'Not tested yet' },
  works: { tone: 'good', text: 'Works' },
  empty: { tone: 'warn', text: 'Works, found nothing yet' },
  blocked: { tone: 'bad', text: 'Blocked' },
  failed: { tone: 'bad', text: 'Not working' },
}

/** The list and its form. Opened from the Prices page. */
export function CompetitorShopsSheet({ onClose }: { onClose: () => void }) {
  const [shops, setShops] = useState<CompetitorShop[] | null>(null)
  const [error, setError] = useState('')
  const [edit, setEdit] = useState<CompetitorShop | 'new' | null>(null)
  useEffect(() => competitorShops.watch(setShops, setError), [])
  const list = shops ?? []
  const on = list.filter((s) => s.on).length
  return (
    <Sheet title={t('Competitor shops')} onClose={onClose} wide footer={edit ? undefined : <button className="btn btn-primary" onClick={() => setEdit('new')}><Icon name="plus" size={18} />{t('Add a shop')}</button>}>
      <p className="hint">{t('Offers and every price list product are compared with these shops: each new offer, every day at 12 PM, and when you press Check again.')}</p>
      {error && <p className="banner banner-bad" dir="ltr">{error}</p>}
      {!shops && !error && <p className="muted">{t('Loading…')}</p>}
      {edit === 'new' && <ShopForm list={list} onDone={() => setEdit(null)} />}
      {shops && (
        <>
          <p className="small muted">{t('{n} of {all} shops are checked.').replace('{n}', String(on)).replace('{all}', String(list.length))}</p>
          <ul className="shop-list">
            {list.map((s) => (edit && edit !== 'new' && edit.id === s.id
              ? <li key={s.id} className="shop-row shop-row-edit"><ShopForm list={list} shop={s} onDone={() => setEdit(null)} /></li>
              : <ShopRow key={s.id} shop={s} list={list} onEdit={() => setEdit(s)} />))}
          </ul>
        </>
      )}
      <details className="shop-help">
        <summary>{t('How a new shop is read')}</summary>
        <p className="hint">{t('The checker reads only the pages every customer can open. It tries, in order: the shop platform\'s own product search (Shopify, WooCommerce, OpenCart), the shop\'s search page, and, for shops whose search is built by JavaScript or hidden behind a bot check (like Sigma), the product list the shop gives to Google (its sitemap) and each product page\'s price data. A website that shows a captcha to everyone cannot be read; it is marked Blocked.')}</p>
        <p className="hint">{t('If a shop is not found, open its search, search for any word, and paste that link with {q} in place of the word, for example https://shop.com/search?q={q}.')}</p>
      </details>
    </Sheet>
  )
}

function ShopRow({ shop: s, list, onEdit }: { shop: CompetitorShop; list: CompetitorShop[]; onEdit: () => void }) {
  const [busy, setBusy] = useState(false)
  const [sure, setSure] = useState(false)
  const st = shopState(s)
  const run = async (f: () => Promise<unknown>) => { setBusy(true); try { await f() } catch (e) { fail(e) } finally { setBusy(false) } }
  const kind = s.test?.kind && s.test.kind !== 'builtin' ? KIND_TEXT[s.test.kind] : s.builtin ? KIND_TEXT.builtin : ''
  return (
    <li className={`shop-row${s.on ? '' : ' shop-off'}`}>
      <div className="shop-main">
        <b dir="auto">{s.name}</b>
        <a href={homeOf(s.url)} target="_blank" rel="noreferrer" dir="ltr" className="shop-url">{s.url.replace(/^https?:\/\//, '')}</a>
      </div>
      <div className="shop-state">
        <Chip tone={STATE[st].tone}>{t(STATE[st].text)}</Chip>
        {kind && <span className="small muted">{t(kind)}</span>}
      </div>
      {s.test && st !== 'testing' && (
        <p className="small muted shop-test">
          {t('Tested')} {when(s.test.at)}{s.test.tried > 0 && ` · ${t('found {n} of {all} test products').replace('{n}', String(s.test.found)).replace('{all}', String(s.test.tried))}`}
          {s.test.hits.length > 0 && <> · {s.test.hits.map((h, i) => <a key={i} href={h.url} target="_blank" rel="noreferrer" dir="ltr" title={h.title}>{i ? ', ' : ''}{money(h.price)}</a>)}</>}
          {s.test.note && <><br />{t(s.test.note)}</>}
        </p>
      )}
      <div className="shop-actions">
        <label className="check-line"><input type="checkbox" checked={s.on} disabled={busy} onChange={(e) => run(() => competitorShops.change(s, { on: e.target.checked }, list))} /> {t('Check this shop')}</label>
        <button className="btn btn-ghost btn-small" disabled={busy || st === 'testing'} onClick={() => run(() => competitorShops.test(s, list).then(() => showToast(t('Testing the shop. It takes about a minute.'))))}><Icon name="redo" size={16} />{t('Test')}</button>
        <button className="btn btn-ghost btn-small" disabled={busy} onClick={onEdit}><Icon name="edit" size={16} />{t('Change')}</button>
        {sure
          ? <button className="btn btn-danger btn-small" disabled={busy} onClick={() => run(() => competitorShops.remove(s, list))}>{t('Remove for good')}</button>
          : <button className="btn btn-ghost btn-small" disabled={busy} onClick={() => setSure(true)}><Icon name="trash" size={16} />{t('Remove')}</button>}
      </div>
    </li>
  )
}

function ShopForm({ list, shop, onDone }: { list: CompetitorShop[]; shop?: CompetitorShop; onDone: () => void }) {
  const [name, setName] = useState(shop?.name ?? '')
  const [url, setUrl] = useState(shop?.url ?? '')
  const [busy, setBusy] = useState(false)
  const clean = cleanUrl(url)
  const nameTaken = list.some((s) => s.id !== shop?.id && s.name.trim().toLowerCase() === name.trim().toLowerCase())
  const urlTaken = Boolean(clean) && list.some((s) => s.id !== shop?.id && homeOf(s.url).replace('://www.', '://') === homeOf(clean).replace('://www.', '://') && !/\{q\}/i.test(clean))
  const problem = !name.trim() ? '' : nameTaken ? t('A shop with this name is already in the list.') : url.trim() && !clean ? t('Type the website address, for example https://shop.com') : urlTaken ? t('This website is already in the list.') : ''
  const ok = Boolean(name.trim() && clean && !problem)
  const save = async () => {
    if (!ok) return
    setBusy(true)
    try {
      if (shop) await competitorShops.change(shop, { name: name.trim().slice(0, 40), url: clean }, list)
      else await competitorShops.add(name.trim().slice(0, 40), clean, list)
      showToast(shop && clean === shop.url ? t('Saved') : t('Saved. Testing the shop now, it takes about a minute.'))
      onDone()
    } catch (e) {
      fail(e)
    } finally {
      setBusy(false)
    }
  }
  return (
    <div className="form shop-form">
      <label><span>{t('Shop name')}</span><input value={name} onChange={(e) => setName(e.target.value)} dir="auto" maxLength={40} placeholder="2B" autoFocus /></label>
      <label><span>{t('Website link')}</span><input value={url} onChange={(e) => setUrl(e.target.value)} dir="ltr" inputMode="url" placeholder="https://shop.com" onKeyDown={(e) => e.key === 'Enter' && save()} /></label>
      {shop?.builtin && clean && clean !== shop.url && <p className="hint">{t('A new link is read like any added shop (the first shops have their own reader).')}</p>}
      {problem && <p className="small mkt-bad">{problem}</p>}
      <div className="shop-actions">
        <button className="btn btn-primary" disabled={!ok || busy} onClick={save}>{shop ? t('Save') : t('Add and test')}</button>
        <button className="btn btn-ghost" disabled={busy} onClick={onDone}>{t('Cancel')}</button>
      </div>
    </div>
  )
}
