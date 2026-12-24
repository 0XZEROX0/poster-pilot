import { useEffect, useMemo, useState, type KeyboardEvent, type ReactNode } from 'react'
import { nameOf } from '../data/profiles'
import { bulkPatches, bundleProducts, groupKey, casePsu, productOf, fieldLabel, loadWebProducts, matches, money, newProductId, parseMoney, prices, SPEC_FIELDS, SPEC_LABEL, specChips, sameName as sameNameLoose, STOCK_LABEL, stockOf, stockPatch, TAG_LABEL, tagOf, usePrices, webNameDiff, webNeedsOption, webNeedsReview, webPending, webStockLabel, webPageBusy, wantsWebPage, draftEditUrl, type WebPageState, type ItemPatch, type StockState, type PriceCategory, type PriceChange, type PriceItem, type WebAlt, type WebOption, type WebProduct } from '../data/prices'
import { costKey, costs, lowestPrice, profitOf, profitText, setCostShown, useCosts, useCostShown, type CostMap } from '../data/costs'
import { allowed } from '../data/store'
import { locale, t, tn } from '../i18n'
import { MarketLine, MarketPanel, MarketSheet, type PriceCellFn } from './PriceMarket'
import { CompetitorShopsSheet } from './CompetitorShops'
import { CategoriesSheet } from './PriceCategories'
import { BundleSheet } from './BundleSheet'
import { QuickViewButton, QuickViewSheet, SendBundleButton } from './PriceQuickView'
import { bundleBefore, KIND_CAT_NAME, kindCategory, misplaced, partsOut, postBuildOf } from '../data/bundles'
import { isCheaperElsewhere, mktOf } from '../data/priceMarket'
import { Sheet } from './Sheet'
import { Chip, Empty, FilterBar, FilterPick, FindPick, Icon, multiPicks, SearchBox, showToast } from './ui'
import { keepPicks, onlyPick, pickAny, picked, togglePick } from '../data/picks'
import { useKept } from '../data/kept'
import { brandIndex, brandsOf } from '../data/logic'
import type { Product } from '../data/types'
import type { Data } from '../data/types'
import { deleteTicked, ManyEditSheet, PriceBulkBar, PriceSendSheet, TickBox, tickId } from './PriceBulk'
import { NewPostSheet } from './NewPostSheet'
import { useDesktop } from './useDesktop'
import { CostEye } from './CostEye'
import { WebPageFix } from './WebPageFix'
import { HistoryButton, ItemHistorySheet } from './PriceHistory'
import type { ItemRef } from '../data/priceHistory'

/** How many rows are drawn before "Show all": a long list of number fields is slow on a phone. */
const PAGE = 120

const fail = (e: unknown) => showToast((e as { code?: string }).code === 'permission-denied' ? t('Your role does not allow this.') : t('Could not save. Check the connection.'))

const VIEW_KEY = 'posterpilot.prices.view'
type ViewMode = 'list' | 'grid'
const savedView = (): ViewMode => {
  try {
    return localStorage.getItem(VIEW_KEY) === 'grid' ? 'grid' : 'list'
  } catch {
    return 'list'
  }
}

/** Price before / Price after (the website prices) show only to roles with 'See website prices'. The owner always sees them. */
const seeWeb = () => allowed('prices.web')
const WEB_FIELDS = ['online', 'onlineSale']

let tidied = false
/** Moves each misplaced build or bundle to its kind's category (made when missing and the role may add categories). */
async function tidyKinds(cats: PriceCategory[], wrong: ReturnType<typeof misplaced>, costMap: CostMap | null) {
  const target: Partial<Record<'build' | 'bundle', PriceCategory>> = {}
  for (const kind of ['build', 'bundle'] as const) {
    if (!wrong.some((w) => w.kind === kind)) continue
    const found = kindCategory(kind, cats)
    if (found) { target[kind] = found; continue }
    if (!allowed('prices.categories')) continue
    const id = await prices.addCategory(KIND_CAT_NAME[kind], Math.max(0, ...cats.map((c) => c.order)) + 1)
    target[kind] = { id, name: KIND_CAT_NAME[kind], order: 0, items: [] }
  }
  const steps = wrong.filter((w) => target[w.kind]).map((w) => {
    const to = target[w.kind]!
    return { cat: w.cat.id, item: w.item, move: { cat: to.id, catName: to.name, fromName: w.cat.name, id: newProductId() } }
  })
  if (!steps.length) return
  await prices.many(steps)
  if (costMap) for (const s of steps) {
    const c = costMap[costKey(s.cat, s.item.id)]
    if (c !== undefined && c !== null) await costs.move({ cat: s.cat, pid: s.item.id }, { cat: s.move.cat, pid: s.move.id }, c).catch(() => {})
  }
  const builds = steps.filter((s) => s.item.kind === 'build').length
  showToast(builds === steps.length ? tn('%n PC builds moved to their own category', { n: builds }) : tn('%n builds and bundles moved to their own categories', { n: steps.length }))
}

/** The price list: find a product, change a price where it is shown, and see who changed what. */
export function PricesView({ data }: { data: Data }) {
  const { loaded, cats, error } = usePrices()
  const canEdit = allowed('prices.edit')
  // Competitor prices are compared with the website price, so they show to people who may edit prices and see website prices.
  const canMkt = canEdit && seeWeb()
  // Confirming, picking and unlinking website links (perm 'prices.weblink', with Edit prices).
  const canLinks = canEdit && allowed('prices.weblink')
  // What each product costs: only for roles with 'See and edit cost' (the database refuses everyone else), and
  // only on screen after the eye is pressed.
  const { costs: costMap } = useCosts()
  const canCost = allowed('cost')
  // PC builds saved in Bundles (and bundles in PC build) move to their own category once, for a role that may move products.
  useEffect(() => {
    if (!loaded || tidied || !(allowed('prices.edit') && allowed('prices.bulk'))) return
    const wrong = misplaced(cats)
    if (!wrong.length) return
    tidied = true
    tidyKinds(cats, wrong, allowed('cost') ? costMap : null).catch(() => { tidied = false })
  }, [loaded, cats, costMap])
  // The product window is only for people who can change something in it (prices, website link, cost).
  const canOpen = canEdit || canCost
  const showCost = useCostShown() && canCost
  const wide = useDesktop('(min-width: 900px)')
  const [cat, setCat] = useKept('prices.cat', '')
  const [search, setSearch] = useKept('prices.search', '')
  const [hidden, setHidden] = useKept('prices.hidden', false)
  const [stock, setStock] = useKept<string>('prices.stock', '')
  const canTags = allowed('prices.tags')
  const [webKept, setWebF] = useKept<string>('prices.web', '')
  // Needs review and Linked automatically are for people who review website links.
  // Each filter can hold several choices (data/picks.ts): a product shows when it matches any of them.
  const webF = keepPicks(webKept, (f) => canLinks || (f !== 'check' && f !== 'auto'))
  // 'Brand and price filters': a Brand drop-down (Company column, product lines folded: Asus Prime and Asus Tuf are Asus)
  // and a Price drop-down in bands of the price on its own. Without the permission neither shows nor filters.
  const canFilters = allowed('prices.filters')
  const [brandK, setBrand] = useKept('prices.brand', '')
  const [priceK, setPrice] = useKept<string>('prices.price', '')
  const brand = canFilters ? brandK : ''
  const band = canFilters ? priceK : ''
  const brandOf = useMemo(() => {
    const list = cats.flatMap((c) => c.items.map((i) => ({ company: i.company ?? '', category: c.name, name: i.name }) as Product))
    const idx = brandIndex(list)
    const out = new Map<PriceItem, string>()
    for (const c of cats) for (const i of c.items) out.set(i, brandsOf({ items: [{ name: i.name, category: c.name }] } as never, idx)[0] ?? 'Other')
    return out
  }, [cats])
  // Products sent in a task ("category/product"): only they show, whatever the other filters, until cleared.
  const [only, setOnly] = useKept<string[]>('prices.only', [])
  useEffect(() => {
    const on = (e: Event) => { setOnly((e as CustomEvent<string[]>).detail); setCat(''); setSearch('') }
    addEventListener('pp:prices-only', on)
    return () => removeEventListener('pp:prices-only', on)
  }, [setOnly, setCat, setSearch])
  const [mkt, setMkt] = useState<{ cat: string; id: string } | null>(null)
  const [view, setView] = useState<ViewMode>(savedView)
  // "Show all" counts for the list it was pressed on; another category or search starts short again.
  const [allFor, setAllFor] = useState<string | null>(null)
  const all = allFor === `${cat}|${search}`
  const [open, setOpen] = useState<{ cat: string; item: PriceItem | null } | null>(null)
  const [changes, setChanges] = useState(false)
  // The history of one product, also for roles that can change nothing here ('See item history').
  const canHistory = allowed('prices.history')
  const [histOf, setHistOf] = useState<ItemRef | null>(null)
  const historyFor = (c: PriceCategory, item: PriceItem) => (canHistory ? () => setHistOf({ cat: c.id, pid: item.id, name: item.name }) : undefined)
  const [bulk, setBulk] = useState(false)
  const [shopsOpen, setShopsOpen] = useState(false)
  const [catsOpen, setCatsOpen] = useState(false)
  const canCats = allowed('prices.categories') || allowed('prices.order')
  // Builds and bundles with a fixed price ('Add builds and bundles', together with 'Edit prices').
  const canBuilds = canEdit && allowed('prices.builds')
  const [bundle, setBundle] = useState<{ cat?: string; item: PriceItem | null } | null>(null)
  // Quick view of a build or bundle with all its parts, for everyone with 'Quick view of builds and bundles' (view-only roles too).
  const canQuick = allowed('prices.quick')
  const [catQ, setCatQ] = useState('')
  const [quick, setQuick] = useState<{ cat: PriceCategory; item: PriceItem } | null>(null)
  const quickFor = (c: PriceCategory, item: PriceItem) => (canQuick && item.kind ? () => setQuick({ cat: c, item }) : undefined)
  // 'Send bundles to Designer' / 'Send PC builds to Designer': one bundle or build goes to Designer as an offer on its own.
  // A PC build takes its parts along, so its poster shows every part around one part in the middle.
  const canBundleSend = allowed('prices.bundles.send')
  const canBuildSend = allowed('prices.builds.send')
  const [sendOne, setSendOne] = useState<{ cat: PriceCategory; item: PriceItem } | null>(null)
  // A bundle goes to Designer as its products, each its own item on the poster (own photo, name and place).
  const sendBundle = useMemo(() => (sendOne?.item.kind === 'bundle' ? bundleProducts(sendOne.item, cats, data.products) : []), [sendOne, cats, data.products])
  const sendFor = (c: PriceCategory, item: PriceItem) => ((item.kind === 'bundle' && canBundleSend) || (item.kind === 'build' && canBuildSend) ? () => setSendOne({ cat: c, item }) : undefined)
  // A build or bundle with a part that is out of stock in the price list is marked, and so is that part.
  const outOf = (item: PriceItem) => (item.kind ? partsOut(item.parts, cats).length : 0)
  const openItem = (c: PriceCategory, item: PriceItem) => (item.kind && canBuilds ? setBundle({ cat: c.id, item }) : setOpen({ cat: c.id, item }))
  // Ticking products: to change or delete many at once ('prices.bulk'), or send them to Designer. Everyone who may send
  // to Designer can tick: 'Send products to Designer', 'Send bundles/PC builds to Designer', or 'Create offers' (who can
  // add offers in Designer itself). Without 'prices.bulk' the bar shows only the send buttons, never Edit or Delete.
  const canMany = canEdit && allowed('prices.bulk')
  const canSend = allowed('prices.designer') || allowed('offers.create') || canBundleSend || canBuildSend
  // 'Send products to a member': ticked products go to someone's tasks, with what to do and a note.
  const canSendTo = allowed('prices.sendto')
  const canTick = canMany || canSend || canSendTo
  const [sendToOpen, setSendToOpen] = useState(false)
  const [ticked, setTicked] = useState<Set<string>>(new Set())
  const [manyOpen, setManyOpen] = useState(false)
  const [sendOpen, setSendOpen] = useState(false)
  // Several categories can be chosen from the drop-down; `current` is the one category when only one is chosen.
  const catOk = (c: PriceCategory) => picked(cat, c.id)
  const current = cats.find((c) => c.id === onlyPick(cat))
  const rows = useMemo(() => {
    const out: { cat: PriceCategory; item: PriceItem }[] = []
    if (only.length) {
      for (const c of cats) for (const item of c.items) if (only.includes(`${c.id}/${item.id}`)) out.push({ cat: c, item })
      return out
    }
    for (const c of cats.filter(catOk)) for (const item of c.items) if ((hidden || !item.hidden) && stocksOk(item, stock) && websOk(item, webF) && picked(brand, brandOf.get(item) ?? 'Other') && bandsOk(item, band) && matches(item, search)) out.push({ cat: c, item })
    return out
  }, [cats, cat, search, hidden, stock, webF, only, brand, band, brandOf]) // eslint-disable-line react-hooks/exhaustive-deps
  // The numbers beside every filter choice count what the other filters leave: with In stock picked,
  // each category counts only its in-stock products, and so on for every filter.
  const counts = useMemo(() => {
    type Skip = 'cat' | 'stock' | 'web' | 'hidden' | 'brand' | 'band'
    const keep = (c: PriceCategory, i: PriceItem, skip: Skip) => (skip === 'cat' || catOk(c))
      && (skip === 'hidden' || hidden || !i.hidden) && (skip === 'stock' || stocksOk(i, stock))
      && (skip === 'web' || websOk(i, webF)) && (skip === 'brand' || picked(brand, brandOf.get(i) ?? 'Other'))
      && (skip === 'band' || bandsOk(i, band)) && matches(i, search)
    const n = (skip: Skip, test: (i: PriceItem, c: PriceCategory) => boolean) => cats.reduce((sum, c) => sum + c.items.filter((i) => keep(c, i, skip) && test(i, c)).length, 0)
    const byCat = new Map(cats.map((c) => [c.id, c.items.filter((i) => keep(c, i, 'cat')).length]))
    return {
      byCat,
      total: [...byCat.values()].reduce((a, b) => a + b, 0),
      stock: { '': n('stock', () => true), in: n('stock', (i) => !i.out), out: n('stock', (i) => stockOf(i) === 'out'), soon: n('stock', (i) => Boolean(i.soon)), new: n('stock', (i) => tagOf(i) === 'new'), back: n('stock', (i) => tagOf(i) === 'back') },
      web: Object.fromEntries((['', 'check', 'auto', 'names', 'linked', 'none', 'cheaper'] as WebFilter[]).map((f) => [f, n('web', (i) => webOk(i, f))])) as Record<WebFilter, number>,
      hidden: n('hidden', (i) => Boolean(i.hidden)),
      brands: (() => {
        const m = new Map<string, number>()
        for (const c of cats) for (const i of c.items) {
          const b = brandOf.get(i) ?? 'Other'
          if (!m.has(b)) m.set(b, 0)
          if (keep(c, i, 'brand')) m.set(b, m.get(b)! + 1)
        }
        return m
      })(),
      brandAll: n('brand', () => true),
      bands: Object.fromEntries(BANDS.map((b) => [b, n('band', (i) => bandOk(i, b))])) as Record<PriceBand, number>,
    }
  }, [cats, cat, search, hidden, stock, webF, brand, band, brandOf]) // eslint-disable-line react-hooks/exhaustive-deps

  if (!loaded) return <div className="splash">{t('Loading…')}</div>
  if (error) return <p className="banner banner-bad" dir="ltr">{error}</p>
  if (!cats.length) return <div className="view"><Empty icon="prices" text={t('The price list has not been moved into the app yet.')} /></div>

  const pickView = (next: ViewMode) => {
    setView(next)
    try {
      localStorage.setItem(VIEW_KEY, next)
    } catch {
      // No storage: the choice lasts for this visit.
    }
  }
  const shown = all ? rows : rows.slice(0, PAGE)
  // Only the ticked products the filters still show count, so a product that left the list is never changed by surprise.
  const tickedRows = canTick ? rows.filter((r) => ticked.has(tickId(r.cat, r.item))) : []
  const allTicked = rows.length > 0 && tickedRows.length === rows.length
  const tickAll = () => setTicked(new Set(rows.map((r) => tickId(r.cat, r.item))))
  const tickNone = () => setTicked(new Set())
  const tick = (c: PriceCategory, item: PriceItem) => {
    const id = tickId(c, item)
    setTicked((s) => { const next = new Set(s); if (next.has(id)) next.delete(id); else next.add(id); return next })
  }
  const tickOf = (c: PriceCategory, item: PriceItem) => (canTick ? { on: ticked.has(tickId(c, item)), onToggle: () => tick(c, item) } : undefined)
  // A heading where the category (on "All") or the group (AIR, Liquid…) changes.
  const heads = shown.map(({ cat: c, item }, i) => {
    const prev = shown[i - 1]
    const catHead = !current && prev?.cat.id !== c.id ? c.name : ''
    const g = item.groupShown ?? item.group
    const groupHead = g && (catHead || groupKey(g) !== groupKey(prev?.item.groupShown ?? prev?.item.group)) ? g : ''
    return { catHead, groupHead }
  })
  const hiddenCount = counts.hidden
  const total = counts.total
  // The side list's own find box: typing narrows the categories (names that start with it first); Enter opens the first.
  const catNeedle = catQ.trim().toLowerCase()
  const railCats = !catNeedle ? cats : [...cats.filter((c) => c.name.toLowerCase().startsWith(catNeedle)), ...cats.filter((c) => !c.name.toLowerCase().startsWith(catNeedle) && c.name.toLowerCase().includes(catNeedle))]
  return (
    <div className="view prices">
      <div className="prices-layout">
        {/* Wide screens list the categories down the side; narrow ones pick from the Category drop-down. */}
        {wide && <nav className="cat-rail" aria-label={t('Category')}>
          {cats.length > 6 && <span className="search cat-find">
            <Icon name="search" size={16} />
            <input value={catQ} placeholder={t('Find a category…')} aria-label={t('Find a category')} onChange={(e) => setCatQ(e.target.value)}
              onKeyDown={(e) => { if (e.key === 'Enter' && railCats[0]) { setCat(railCats[0].id); setCatQ('') } if (e.key === 'Escape') setCatQ('') }} />
            {catQ && <button onClick={() => setCatQ('')} aria-label={t('Clear')}><Icon name="close" size={14} /></button>}
          </span>}
          {!catQ && <button className={cat === '' ? 'cat on' : 'cat'} aria-pressed={cat === ''} onClick={() => setCat('')}><span>{t('All')}</span><i>{total}</i></button>}
          {!catQ && multiPicks() && <p className="hint cat-multi">{t('Hold Ctrl to choose several')}</p>}
          {railCats.length === 0 && <p className="hint cat-none">{t('Nothing matches')}</p>}
          {railCats.map((c) => (
            <button key={c.id} className={cat && catOk(c) ? 'cat on' : 'cat'} aria-pressed={Boolean(cat) && catOk(c)} onClick={(e) => { setCat(multiPicks() && (e.ctrlKey || e.metaKey) ? keepPicks(togglePick(cat, c.id), (id) => cats.some((x) => x.id === id)) : c.id); setCatQ('') }}><span>{c.name}</span><i>{counts.byCat.get(c.id) ?? 0}</i></button>
          ))}
        </nav>}
        <div className="prices-main">
          <div className="review-bar tools">
            <SearchBox value={search} onChange={setSearch} placeholder={t('Search name, company, socket…')} />
            <div className="seg" role="group" aria-label={t('View')}>
              <button className={view === 'list' ? 'on' : ''} aria-pressed={view === 'list'} title={t('List')} onClick={() => pickView('list')}><Icon name="rows" size={18} /></button>
              <button className={view === 'grid' ? 'on' : ''} aria-pressed={view === 'grid'} title={t('Cards')} onClick={() => pickView('grid')}><Icon name="cards" size={18} /></button>
            </div>
            {canCost && <CostEye />}
            <button className="link" onClick={() => setChanges(true)}><Icon name="clock" size={16} />{t('Changes')}</button>
            {canEdit && <button className="link" onClick={() => setShopsOpen(true)} title={t('Which shops prices are compared with')}><Icon name="globe" size={16} />{t('Competitor shops')}</button>}
            {canCats && <button className="link" onClick={() => setCatsOpen(true)} title={t('Add, rename, delete or reorder categories')}><Icon name="edit" size={16} />{t('Categories')}</button>}
            {canEdit && current && <button className="link" onClick={() => setBulk(true)}><Icon name="edit" size={16} />{t('Change all by %')}</button>}
            {canBuilds && <button className="btn" onClick={() => setBundle({ cat: current?.id, item: null })} title={t('Make a PC build or a bundle with a fixed price')}><Icon name="builder" size={18} />{t('Build / bundle')}</button>}
            {canEdit && <button className="btn btn-primary" onClick={() => setOpen({ cat: current?.id ?? cats[0].id, item: null })}><Icon name="plus" size={18} />{t('Product')}</button>}
          </div>
          <FilterBar>
            {!wide && <FindPick multi label={t('Category')} value={cat} onChange={setCat} options={[{ value: '', label: t('All categories'), count: total }, ...cats.map((c) => ({ value: c.id, label: c.name, count: counts.byCat.get(c.id) ?? 0 }))]} />}
            <FilterPick multi label={t('Stock')} value={stock} onChange={setStock}
              options={[{ value: '', label: t('All stock'), count: counts.stock[''] }, { value: 'in', label: t('In stock'), count: counts.stock.in }, { value: 'out', label: t('Out of stock'), count: counts.stock.out }, { value: 'soon', label: t('Coming soon'), count: counts.stock.soon },
                ...(canTags ? [{ value: 'new', label: t('New arrivals'), count: counts.stock.new }, { value: 'back', label: t('Back in stock'), count: counts.stock.back }] : [])]} />
            <FilterPick multi label={t('Website')} value={webF} onChange={setWebF}
              options={[
                { value: '', label: t('All'), count: counts.web[''] },
                ...(canLinks ? [{ value: 'check', label: t('Needs review'), count: counts.web.check }, { value: 'auto', label: t('Linked automatically'), count: counts.web.auto }] : []),
                { value: 'names', label: t('Name differs on the website'), count: counts.web.names },
                { value: 'linked', label: t('On the website'), count: counts.web.linked },
                { value: 'none', label: t('Not on the website'), count: counts.web.none },
                ...(canMkt ? [{ value: 'cheaper', label: t('Cheaper at a competitor'), count: counts.web.cheaper }] : []),
              ]} />
            {canFilters && <FilterPick multi label={t('Brand')} value={brand} onChange={setBrand}
              options={[{ value: '', label: t('All brands'), count: counts.brandAll },
                ...[...counts.brands].sort((a, b) => Number(a[0] === 'Other') - Number(b[0] === 'Other') || a[0].localeCompare(b[0]))
                  .map(([b, c]) => ({ value: b, label: b === 'Other' ? t('Other') : b, count: c }))]} />}
            {canFilters && <FilterPick multi label={t('Price')} value={band} onChange={setPrice}
              options={BANDS.map((b) => ({ value: b, label: bandLabel(b), count: counts.bands[b] }))} />}
          </FilterBar>
          {only.length > 0 && (
            <p className="banner banner-link prices-only">
              {tn(only.length === 1 ? 'Showing the product sent to you.' : 'Showing the %n products sent to you.', { n: only.length })}
              {rows.length < only.length && ` ${tn('%n of them are no longer in the price list.', { n: only.length - rows.length })}`}
              <button onClick={() => setOnly([])}>{t('Show every product')}</button>
            </p>
          )}
          {(hiddenCount > 0 || (canTick && rows.length > 0)) && (
            <div className="prices-checks">
              {canTick && rows.length > 0 && <label className="check-line"><input type="checkbox" checked={allTicked} ref={(el) => { if (el) el.indeterminate = tickedRows.length > 0 && !allTicked }} onChange={() => (allTicked ? tickNone() : tickAll())} /> {t('Select all')} ({rows.length})</label>}
              {hiddenCount > 0 && <label className="check-line"><input type="checkbox" checked={hidden} onChange={(e) => setHidden(e.target.checked)} /> {t('Show hidden products')} ({hiddenCount})</label>}
            </div>
          )}
          {rows.length === 0 ? <Empty icon="search" text={t('Nothing matches.')} /> : view === 'list' ? (
            <div className={`ptable${showCost ? ' with-cost' : ''}${seeWeb() ? '' : ' no-web'}`} role="table">
              <div className="ptable-row ptable-head" role="row">
                <span role="columnheader">{t('Product')}</span>
                <span role="columnheader" className="ptable-specs">{t('Specs')}</span>
                <span role="columnheader" className="ptable-stock">{t('Stock')}</span>
                <span role="columnheader" className="ptable-num">{t('In build')}</span>
                <span role="columnheader" className="ptable-num">{t('Alone')}</span>
                {seeWeb() && (
                  <span className="ptable-web ptable-web-head" title={t('Website prices')}>
                    <span role="columnheader" className="ptable-num">{t('Price before')}</span>
                    <span role="columnheader" className="ptable-num">{t('Price after')}</span>
                  </span>
                )}
                {showCost && <span role="columnheader" className="ptable-num ptable-cost">{t('Cost')}</span>}
              </div>
              {shown.map(({ cat: c, item }, i) => (
                <ListRow key={`${c.id}/${item.id}`} cat={c} item={item} tick={tickOf(c, item)} onQuick={quickFor(c, item)} onHistory={historyFor(c, item)} onSendBundle={sendFor(c, item)} partsOut={outOf(item)} before={item.kind ? bundleBefore(item, cats) : 0} canEdit={canEdit} cost={showCost ? costMap : null} {...heads[i]} onOpen={canOpen ? () => openItem(c, item) : undefined} onMkt={canMkt ? () => setMkt({ cat: c.id, id: item.id }) : undefined} />
              ))}
            </div>
          ) : (
            <div className="pgrid">
              {shown.map(({ cat: c, item }, i) => (
                <PriceCard key={`${c.id}/${item.id}`} cat={c} item={item} tick={tickOf(c, item)} onQuick={quickFor(c, item)} onHistory={historyFor(c, item)} onSendBundle={sendFor(c, item)} partsOut={outOf(item)} before={item.kind ? bundleBefore(item, cats) : 0} canEdit={canEdit} cost={showCost ? costMap : null} {...heads[i]} onOpen={canOpen ? () => openItem(c, item) : undefined} onMkt={canMkt ? () => setMkt({ cat: c.id, id: item.id }) : undefined} />
              ))}
            </div>
          )}
          {!all && rows.length > PAGE && <button className="btn" onClick={() => setAllFor(`${cat}|${search}`)}>{t('Show all')} ({rows.length})</button>}
        </div>
      </div>
      {open && <ProductSheet cats={cats} cat={open.cat} item={open.item} canEdit={canEdit} canCost={canCost} canMkt={canMkt} costMap={canCost ? costMap : null} onHistory={canHistory ? setHistOf : undefined} onClose={() => setOpen(null)} />}
      {mkt && (() => {
        // Opened from the red line. It follows the live list, so a new price or a new check shows at once.
        const c = cats.find((x) => x.id === mkt.cat)
        const item = c?.items.find((i) => i.id === mkt.id)
        return c && item ? <MarketSheet cat={c} item={item} cell={priceCell} onClose={() => setMkt(null)} /> : null
      })()}
      {quick && <QuickViewSheet cat={quick.cat} item={quick.item} cats={cats} onSend={sendFor(quick.cat, quick.item) && (() => { setSendOne(quick); setQuick(null) })} onClose={() => setQuick(null)} />}
      {sendOne && <NewPostSheet data={data} start={sendBundle.length ? sendBundle : [productOf(sendOne.cat, sendOne.item, data.products)]} startBundle={sendBundle.length > 0} startPrices={{ before: String(bundleBefore(sendOne.item, cats) || ''), after: String(priceOf(sendOne.item) ?? '') }} startBuild={sendOne.item.kind === 'build' ? postBuildOf(sendOne.item) : undefined} onClose={() => setSendOne(null)} />}
      {bundle && <BundleSheet cats={cats} cat={bundle.cat} item={bundle.item} onClose={() => setBundle(null)} onSaved={(c) => { if (cat && cat !== c) setCat(c) }} />}
      {catsOpen && <CategoriesSheet cats={cats} onClose={() => setCatsOpen(false)} onAdded={setCat} />}
      {changes && <ChangesSheet cats={cats} withCost={canCost} onItem={canHistory ? setHistOf : undefined} onClose={() => setChanges(false)} />}
      {histOf && <ItemHistorySheet cats={cats} of={histOf} onClose={() => setHistOf(null)} />}
      {bulk && current && <BulkSheet cat={current} onClose={() => setBulk(false)} />}
      {shopsOpen && <CompetitorShopsSheet onClose={() => setShopsOpen(false)} />}
      {canTick && !manyOpen && !sendOpen && !sendToOpen && (
        <PriceBulkBar n={tickedRows.length} total={rows.length} onAll={tickAll} onNone={tickNone}
          onSendTo={canSendTo ? () => setSendToOpen(true) : undefined}
          onSend={canSend ? () => {
            // A PC build has its own poster with all its parts, so it is sent on its own (its Send to Designer button).
            const builds = tickedRows.filter((r) => r.item.kind === 'build').length
            if (builds) showToast(t('PC builds were left out: send each PC build with its own Send to Designer button.'))
            if (builds < tickedRows.length) setSendOpen(true)
          } : undefined}
          onEdit={canMany ? () => setManyOpen(true) : undefined}
          onDelete={canMany ? async () => { if (await deleteTicked(tickedRows, canCost ? costMap : null)) tickNone() } : undefined} />
      )}
      {sendToOpen && tickedRows.length > 0 && <PriceSendSheet list={tickedRows} onClose={() => setSendToOpen(false)} onSent={() => { setSendToOpen(false); tickNone() }} />}
      {manyOpen && tickedRows.length > 0 && <ManyEditSheet list={tickedRows} cats={cats} costMap={canCost ? costMap : null} onClose={() => setManyOpen(false)} onDone={() => { setManyOpen(false); tickNone() }} />}
      {sendOpen && tickedRows.length > 0 && <NewPostSheet data={data} start={tickedRows.filter((r) => r.item.kind !== 'build').map((r) => productOf(r.cat, r.item, data.products))} onClose={() => { setSendOpen(false); tickNone() }} />}
    </div>
  )
}

/** cost: the costs when they are on screen, else null. onMkt: opens the competitor prices (only for those who may see them). */
type RowProps = { cat: PriceCategory; item: PriceItem; tick?: { on: boolean; onToggle: () => void }; canEdit: boolean; cost: CostMap | null; catHead: string; groupHead: string; onOpen?: () => void; onMkt?: () => void; onQuick?: () => void; onHistory?: () => void; onSendBundle?: () => void; partsOut?: number; before?: number }

/**
 * The name part of a row or card. Not a <button>, so the product name can be selected and copied.
 * With onOpen it opens the product on click, Enter or Space, but not when the click ended a text selection.
 * Without onOpen (a role that can change nothing here) it is plain text.
 */
function Opener({ className, role, onOpen, children }: { className: string; role?: string; onOpen?: () => void; children: ReactNode }) {
  if (!onOpen) return <div className={`${className} p-static`} role={role}>{children}</div>
  return (
    <div
      className={className}
      role={role ?? 'button'}
      tabIndex={0}
      onClick={() => { if (!window.getSelection()?.toString()) onOpen() }}
      onKeyDown={(e) => { if (e.target === e.currentTarget && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); onOpen() } }}
    >
      {children}
    </div>
  )
}

/** Profit on the product's lowest price, and which price that is: "500 (6.4%) · In build". */
function ProfitLine({ item, cost }: { item: { in?: number | null; alone?: number | null; online?: number | null; onlineSale?: number | null }; cost: number | null }) {
  const low = lowestPrice(item, seeWeb())
  const p = profitOf(low?.price, cost)
  if (!low || !p) return <>—</>
  return <><b className={p.profit < 0 ? 'bad' : 'good'}>{profitText(p)}</b> <small className="muted">· {t(low.label)} {money(low.price)}</small></>
}

/** The cost of one product as its own edit box. In the list, the profit on its lowest price is under it. */
function CostCell({ cat, item, cost, withProfit }: { cat: PriceCategory; item: PriceItem; cost: CostMap; withProfit?: boolean }) {
  const value = cost[costKey(cat.id, item.id)] ?? null
  return (
    <span className="cost-cell">
      <PriceCell value={value} label={t('Cost')} canEdit onSave={(v) => costs.save(cat.id, item.id, item.name, v, value).catch(fail)} />
      {withProfit && value !== null && <span className="cost-profit"><ProfitLine item={item} cost={value} /></span>}
    </span>
  )
}

const specsOf = (item: PriceItem) => specChips(item)

type WebFilter = '' | 'check' | 'auto' | 'names' | 'linked' | 'none' | 'cheaper'
const webOk = (item: PriceItem, f: WebFilter) =>
  !f || (f === 'cheaper' ? isCheaperElsewhere(item) : f === 'check' ? webNeedsReview(item) || webNeedsOption(item) : f === 'auto' ? Boolean(item.web?.ok && item.web.auto)
    : f === 'names' ? Boolean(item.web?.ok && webNameDiff(item)) : f === 'linked' ? Boolean(item.web?.ok) : !item.web?.ok)

type StockFilter = '' | StockState | 'new' | 'back'

/** Price bands for the Price drop-down, in EGP, on the price on its own (a build or bundle's one price). */
type PriceBand = '' | '0-1000' | '1000-3000' | '3000-5000' | '5000-10000' | '10000-20000' | '20000-40000' | '40000-' | 'none'
const BANDS: PriceBand[] = ['', '0-1000', '1000-3000', '3000-5000', '5000-10000', '10000-20000', '20000-40000', '40000-', 'none']
const priceOfItem = (item: Pick<PriceItem, 'alone' | 'in'>) => item.alone ?? item.in ?? null
const bandOk = (item: Pick<PriceItem, 'alone' | 'in'>, b: PriceBand) => {
  if (!b) return true
  const v = priceOfItem(item)
  if (b === 'none') return !v
  if (!v) return false
  const [lo, hi] = b.split('-').map((x) => (x ? Number(x) : Infinity))
  return v >= lo && v < hi
}
const bandLabel = (b: PriceBand) => {
  if (!b) return t('All prices')
  if (b === 'none') return t('No price')
  const [lo, hi] = b.split('-').map((x) => (x ? Number(x).toLocaleString(locale()) : ''))
  return lo === '0' ? tn('Under %n', { n: hi }) : !hi ? tn('%n and more', { n: lo }) : tn('%a to %b', { a: lo, b: hi })
}
/** In stock, out of stock, coming soon, or (with the tags) added or back in stock in the last few days. */
const stockOk = (item: PriceItem, f: StockFilter) => !f || (f === 'new' || f === 'back' ? allowed('prices.tags') && tagOf(item) === f : stockOf(item) === f)
/** The same three filters with several choices: a product passes when it matches any of them. */
const stocksOk = (item: PriceItem, v: string) => pickAny(v, (f) => stockOk(item, f as StockFilter))
const websOk = (item: PriceItem, v: string) => pickAny(v, (f) => webOk(item, f as WebFilter))
const bandsOk = (item: Pick<PriceItem, 'alone' | 'in'>, v: string) => pickAny(v, (b) => bandOk(item, b as PriceBand))

/** "New arrival" or "Back in stock" for a few days, for roles with 'See New arrival and Back in stock'. */
function TagChip({ item }: { item: PriceItem }) {
  const tag = allowed('prices.tags') ? tagOf(item) : ''
  if (!tag) return null
  return <span className={`ptag ptag-${tag}`}>{t(TAG_LABEL[tag])}</span>
}

/** Where the product stands with the website, as a small chip next to its name. */
/** "PC build · 7 parts" on a build or bundle, with its parts on hover. */
function KindChip({ item }: { item: PriceItem }) {
  if (!item.kind) return null
  const n = (item.parts ?? []).reduce((a, p) => a + p.qty, 0)
  return <span title={(item.parts ?? []).map((p) => (p.qty > 1 ? `${p.qty}x ${p.name}` : p.name)).join('\n')}><Chip tone="info"><Icon name="lock" size={12} /> {item.kind === 'build' ? t('PC build') : t('Bundle')} · {tn('%n parts', { n })}</Chip></span>
}

function WebChip({ item }: { item: PriceItem }) {
  const w = item.web
  const page = item.webPage
  if (!w) {
    // Its page on the website is being made, or could not be made (shown to everyone, so nobody thinks it is online).
    if (!page) return null
    if (page.state === 'failed' || page.state === 'nospecs' || (!webPageBusy(page) && (page.state === 'asked' || page.state === 'working'))) return <Chip tone="bad">{t("Couldn't add to website")}</Chip>
    if (page.state === 'asked' || page.state === 'working') return <Chip tone="info">{t('Adding to website…')}</Chip>
    if (page.state === 'maybe') return <Chip tone="warn">{t('Maybe on the website')}</Chip>
    return null
  }
  if (page?.state === 'done' && page.draft === w.id && !w.error) return <Chip tone="info">{page.publish ? t('Making it public…') : page.vis === 'private' ? t('Private on the website') : t('Website draft')}</Chip>
  if (webNeedsReview(item)) return <Chip tone="warn">{t('Needs review')}</Chip>
  if (webNeedsOption(item)) return <Chip tone="warn">{t('Choose website option')}</Chip>
  if (w.error) return <Chip tone="bad">{t('Website error')}</Chip>
  if (webPending(item).length) return <Chip tone="info">{t('Sending to website…')}</Chip>
  if (webNameDiff(item)) return <Chip tone="warn">{t('Name differs')}</Chip>
  return <Chip tone="good">{t('Website')}</Chip>
}
const saver = (cat: PriceCategory, item: PriceItem) => (field: 'in' | 'alone' | 'online' | 'onlineSale', value: number | null) => prices.save(cat.id, item.id, { [field]: value }, item).catch(fail)
/** A PC build or bundle has one price (set when it was made). It is kept in both In build and Alone, so everything that reads them still works. */
const savePrice = (cat: PriceCategory, item: PriceItem) => (value: number | null) => prices.save(cat.id, item.id, { in: value, alone: value }, item).catch(fail)
const priceOf = (item: PriceItem) => item.alone ?? item.in

/** One line of the table: name and company, specs, then the two prices you can type into. */
function ListRow({ cat, item, tick, canEdit, cost, catHead, groupHead, onOpen, onMkt, onQuick, onHistory, onSendBundle, partsOut: out = 0, before = 0 }: RowProps) {
  const save = saver(cat, item)
  const red = Boolean(onMkt) && isCheaperElsewhere(item)
  return (
    <>
      {catHead && <div className="ptable-cat" role="row"><span role="cell">{catHead}</span></div>}
      {groupHead && <div className="ptable-group" role="row"><span role="cell">{groupHead}</span></div>}
      <div className={`ptable-row${item.hidden ? ' price-hidden' : ''}${red ? ' ptable-cheaper' : ''}${out ? ' part-out' : ''}${tick?.on ? ' ticked' : ''}`} role="row">
        <Opener className={`ptable-name${tick ? ' with-tick' : ''}`} role="cell" onOpen={onOpen}>
          {tick && <TickBox on={tick.on} onToggle={tick.onToggle} name={item.name} />}
          <span className="row-title" dir="auto">{item.name || t('(no name)')}</span>
          <span className="ptable-meta">
            {item.company && <span dir="auto">{item.company}</span>}
            {item.warranty ? <span>{tn('%n y', { n: item.warranty })}</span> : null}
            {item.onlyBuild && <Chip tone="bad">{t('Only build')}</Chip>}
            {item.hidden && <Chip tone="warn">{t('Hidden')}</Chip>}
            <KindChip item={item} />
            <TagChip item={item} />
            {out > 0 && <Chip tone="warn">{tn(out === 1 ? '%n part out of stock' : '%n parts out of stock', { n: out })}</Chip>}
            {onQuick && <QuickViewButton onOpen={onQuick} />}
            {onSendBundle && <SendBundleButton onSend={onSendBundle} />}
            <WebChip item={item} />
            {onHistory && <HistoryButton onOpen={onHistory} />}
          </span>
        </Opener>
        <span className="ptable-specs" role="cell">{specsOf(item).map((s) => <Chip key={s} tone="info">{s}</Chip>)}</span>
        <span className="ptable-stock" role="cell"><StockToggle cat={cat} item={item} canEdit={canEdit} /></span>
        {item.kind ? (
          <span className="ptable-one">
            {before > 0 && <span className="price-before"><small>{t('Before')}</small><s>{money(before)}</s></span>}
            <small>{t('After')}</small><PriceCell value={priceOf(item)} label={t('After')} canEdit={canEdit} onSave={savePrice(cat, item)} />
          </span>
        ) : <>
          <PriceCell value={item.in} label={t('In build')} canEdit={canEdit} onSave={(v) => save('in', v)} />
          <PriceCell value={item.alone} label={t('Alone')} canEdit={canEdit} onSave={(v) => save('alone', v)} />
        </>}
        {seeWeb() && (
          <span className="ptable-web" title={t('Website prices')}>
            <PriceCell value={item.online ?? null} label={t('Price before')} canEdit={canEdit} onSave={(v) => save('online', v)} />
            <PriceCell value={item.onlineSale ?? null} label={t('Price after')} canEdit={canEdit} onSave={(v) => save('onlineSale', v)} />
          </span>
        )}
        {cost && <CostCell cat={cat} item={item} cost={cost} withProfit />}
      </div>
      {onMkt && <MarketRow item={item} onOpen={onMkt} />}
    </>
  )
}

/** The same product as a card: tap the top to open it, type into either price at the bottom. */
function PriceCard({ cat, item, tick, canEdit, cost, catHead, groupHead, onOpen, onMkt, onQuick, onHistory, onSendBundle, partsOut: out = 0, before = 0 }: RowProps) {
  const save = saver(cat, item)
  const red = Boolean(onMkt) && isCheaperElsewhere(item)
  return (
    <>
      {catHead && <h3 className="pgrid-head">{catHead}</h3>}
      {groupHead && <h4 className="pgrid-group">{groupHead}</h4>}
      <article className={`pcard${item.hidden ? ' price-hidden' : ''}${item.out ? ' pcard-out' : ''}${red ? ' pcard-cheaper' : ''}${out ? ' part-out' : ''}${tick ? ' with-tick' : ''}${tick?.on ? ' ticked' : ''}`}>
        {/* One row on top: tick box, brand, stock. The stock pill sits in the row (never over the brand), sized to its own word. */}
        <div className="pcard-head">
          {tick && <span className="pcard-tick"><TickBox on={tick.on} onToggle={tick.onToggle} name={item.name} /></span>}
          <span className="pcard-company" dir="auto" onClick={onOpen ? () => { if (!window.getSelection()?.toString()) onOpen() } : undefined}>{item.company || cat.name}</span>
          <span className="pcard-stock"><StockToggle cat={cat} item={item} canEdit={canEdit} /></span>
        </div>
        <Opener className="pcard-top" onOpen={onOpen}>
          <span className="row-title" dir="auto">{item.name || t('(no name)')}</span>
          <span className="pcard-tags">
            {specsOf(item).map((s) => <Chip key={s} tone="info">{s}</Chip>)}
            {item.warranty ? <Chip>{tn('%n y', { n: item.warranty })}</Chip> : null}
            {item.onlyBuild && <Chip tone="bad">{t('Only build')}</Chip>}
            {item.hidden && <Chip tone="warn">{t('Hidden')}</Chip>}
            <KindChip item={item} />
            <TagChip item={item} />
            {out > 0 && <Chip tone="warn">{tn(out === 1 ? '%n part out of stock' : '%n parts out of stock', { n: out })}</Chip>}
            {onQuick && <QuickViewButton onOpen={onQuick} />}
            {onSendBundle && <SendBundleButton onSend={onSendBundle} />}
            <WebChip item={item} />
            {onHistory && <HistoryButton onOpen={onHistory} />}
          </span>
        </Opener>
        {onMkt && <MarketLine item={item} onOpen={onMkt} />}
        <div className="pcard-prices">
          {item.kind
            ? <>
              <div className="pcard-before"><span>{t('Before')}</span><s>{before > 0 ? money(before) : '—'}</s></div>
              <label><span>{t('After')}</span><PriceCell value={priceOf(item)} label={t('After')} canEdit={canEdit} onSave={savePrice(cat, item)} /></label>
            </>
            : <>
              <label><span>{t('In build')}</span><PriceCell value={item.in} label={t('In build')} canEdit={canEdit} onSave={(v) => save('in', v)} /></label>
              <label><span>{t('Alone')}</span><PriceCell value={item.alone} label={t('Alone')} canEdit={canEdit} onSave={(v) => save('alone', v)} /></label>
            </>}
          {seeWeb() && <div className="pcard-web">
            <span className="pcard-web-tag"><Icon name="globe" size={12} />{t('Website')}</span>
            <label><span>{t('Price before')}</span><PriceCell value={item.online ?? null} label={t('Price before')} canEdit={canEdit} onSave={(v) => save('online', v)} /></label>
            <label><span>{t('Price after')}</span><PriceCell value={item.onlineSale ?? null} label={t('Price after')} canEdit={canEdit} onSave={(v) => save('onlineSale', v)} /></label>
          </div>}
          {cost && <label className="pcard-cost"><span>{t('Cost')}</span><CostCell cat={cat} item={item} cost={cost} /></label>}
          {cost && <div className="pcard-profit"><span>{t('Profit')}</span><span className="cost-profit"><ProfitLine item={item} cost={cost[costKey(cat.id, item.id)] ?? null} /></span></div>}
        </div>
      </article>
    </>
  )
}

/** The competitor line under a table row, only when there is something to say (a cheaper shop, or checking). */
function MarketRow({ item, onOpen }: { item: PriceItem; onOpen: () => void }) {
  if (!isCheaperElsewhere(item) && mktOf(item).state !== 'checking') return null
  return <div className="ptable-mkt" role="row"><span role="cell"><MarketLine item={item} onOpen={onOpen} /></span></div>
}

/** A website price edit box inside the competitor prices panel. */
const priceCell: PriceCellFn = (value, label, onSave) => <PriceCell value={value} label={label} canEdit onSave={onSave} />

/**
 * In stock, out of stock or coming soon. People who edit prices pick it from a small drop-down, and it is saved and
 * logged like a price. Coming soon is offered with 'Mark products Coming soon' (or when the product already is).
 */
function StockToggle({ cat, item, canEdit }: { cat: PriceCategory; item: PriceItem; canEdit: boolean }) {
  const state = stockOf(item)
  const label = t(STOCK_LABEL[state])
  const cls = `stock stock-${state}`
  if (!canEdit) return <span className={cls} title={label}><i aria-hidden="true" /><span>{label}</span></span>
  const states: StockState[] = allowed('prices.soon') || state === 'soon' ? ['in', 'out', 'soon'] : ['in', 'out']
  return (
    <label className={`${cls} stock-pick`} title={t('Change stock')}>
      <i aria-hidden="true" />
      <span>{label}</span>
      <Icon name="down" size={14} />
      <select aria-label={t('Stock')} value={state} onChange={(e) => prices.save(cat.id, item.id, stockPatch(e.target.value as StockState), item).catch(fail)}>
        {states.map((x) => <option key={x} value={x}>{t(STOCK_LABEL[x])}</option>)}
      </select>
    </label>
  )
}

/** A price that is also its own edit box: type, then Enter or tap away. Escape puts it back. */
function PriceCell({ value, label, canEdit, onSave }: { value: number | null; label: string; canEdit: boolean; onSave: (v: number | null) => void }) {
  const [text, setText] = useState<string | null>(null)
  if (!canEdit) return <span className="price-cell" aria-label={label}>{money(value)}</span>
  const done = () => {
    if (text === null) return
    const v = parseMoney(text)
    setText(null)
    if (v === undefined) return showToast(t('Not a number.'))
    if (v !== value) onSave(v)
  }
  const onKey = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') (e.target as HTMLInputElement).blur()
    if (e.key === 'Escape') { setText(null); (e.target as HTMLInputElement).blur() }
  }
  return (
    <input
      className="price-cell price-input"
      inputMode="numeric"
      aria-label={label}
      value={text ?? money(value).replace('—', '')}
      placeholder="—"
      onFocus={(e) => { setText(value === null ? '' : String(value)); requestAnimationFrame(() => e.target.select()) }}
      onChange={(e) => setText(e.target.value)}
      onBlur={done}
      onKeyDown={onKey}
    />
  )
}

/** One product: every field, its history, hide or delete. Also used to add a product. */
function ProductSheet({ cats, cat: startCat, item, canEdit, canCost, canMkt, costMap, onHistory, onClose }: { cats: PriceCategory[]; cat: string; item: PriceItem | null; canEdit: boolean; canCost: boolean; canMkt: boolean; costMap: CostMap | null; onHistory?: (of: ItemRef) => void; onClose: () => void }) {
  const [cat, setCat] = useState(startCat)
  const [name, setName] = useState(item?.name ?? '')
  const [company, setCompany] = useState(item?.company ?? '')
  const [inb, setIn] = useState(item?.in === null || item?.in === undefined ? '' : String(item.in))
  const [alone, setAlone] = useState(item?.alone === null || item?.alone === undefined ? '' : String(item.alone))
  const [online, setOnline] = useState(item?.online === null || item?.online === undefined ? '' : String(item.online))
  const [onlineSale, setOnlineSale] = useState(item?.onlineSale === null || item?.onlineSale === undefined ? '' : String(item.onlineSale))
  // The cost as it was when the sheet opened, and as typed. Only for roles with 'See and edit cost'.
  const cost0 = item && costMap ? costMap[costKey(startCat, item.id)] ?? null : null
  const [cost, setCost] = useState(cost0 === null ? '' : String(cost0))
  const costOn = useCostShown()
  // The online prices can also change while this is open (linking to the website fills them), so Save only
  // writes them when they were typed here.
  const [online0, onlineSale0] = useState(() => [online, onlineSale])[0]
  const [warranty, setWarranty] = useState(item?.warranty === null || item?.warranty === undefined ? '' : String(item.warranty))
  // A group spelled another way ("Air cooler") opens as the one spelling the list uses ("AIR").
  const [group, setGroup] = useState(item?.group ? item.groupShown ?? item.group : '')
  const [specs, setSpecs] = useState<Record<string, string>>(item?.specs ?? {})
  const [hiddenOn, setHidden] = useState(item?.hidden ?? false)
  const [stockOn, setStockOn] = useState<StockState>(item ? stockOf(item) : 'in')
  const [busy, setBusy] = useState(false)
  const [sure, setSure] = useState(false)
  const specFields = SPEC_FIELDS[cat] ?? []
  const guessedPsu = cat === 'case' ? casePsu({ id: '', name, in: null, alone: null, warranty: null, company: '' }) : ''
  // Suggestions for specs and companies come from what the list already uses.
  const known = (key: string) => [...new Set(cats.flatMap((c) => c.items.map((i) => i.specs?.[key] ?? '')).filter(Boolean))].sort()
  // Companies of this category first, then the ones used elsewhere in the list.
  const companies = [...new Set((cats.find((c) => c.id === cat)?.items ?? []).map((i) => i.company.trim()).filter(Boolean))].sort((a, b) => a.localeCompare(b))
  const otherCompanies = [...new Set(cats.flatMap((c) => c.items.map((i) => i.company.trim())).filter((c) => c && !companies.includes(c)))].sort((a, b) => a.localeCompare(b))

  const save = async () => {
    const nums = [inb, alone, warranty, online, onlineSale].map(parseMoney)
    const costNow = canCost ? parseMoney(cost) : cost0
    if (costNow === undefined) return showToast(t('Not a number.'))
    if (!canEdit) {
      // A role that may change cost but not prices: only the cost is saved.
      if (!item || costNow === cost0) return onClose()
      setBusy(true)
      try {
        await costs.save(startCat, item.id, item.name, costNow, cost0)
        showToast(t('Saved'))
        onClose()
      } catch (e) {
        fail(e)
        setBusy(false)
      }
      return
    }
    if (nums.some((n) => n === undefined)) return showToast(t('Not a number.'))
    if (!name.trim()) return showToast(t('Give the product a name.'))
    const patch: ItemPatch = { name: name.trim(), company: company.trim(), in: nums[0]!, alone: nums[1]!, warranty: nums[2]!, group: group.trim() || undefined, hidden: hiddenOn || undefined, ...stockPatch(stockOn) }
    if (online !== online0) patch.online = nums[3] ?? undefined
    if (onlineSale !== onlineSale0) patch.onlineSale = nums[4] ?? undefined
    const cleanSpecs = Object.fromEntries(specFields.map((k) => [k, (specs[k] ?? '').trim()]))
    if (specFields.length) patch.specs = cleanSpecs
    setBusy(true)
    try {
      if (item && cat !== startCat) {
        // Moving to another category: add it there, then take it out of the old one. Its cost follows.
        const keep = live(cats, startCat, item)
        const id = newProductId()
        await prices.save(cat, id, { online: keep.online, onlineSale: keep.onlineSale, web: keep.web && (JSON.parse(JSON.stringify(keep.web)) as typeof keep.web), webNo: keep.webNo, kind: keep.kind, parts: keep.parts, ...patch }, null)
        await prices.remove(startCat, item)
        if (cost0 !== null) await costs.move({ cat: startCat, pid: item.id }, { cat, pid: id }, cost0)
        if (canCost && costNow !== cost0) await costs.save(cat, id, patch.name!, costNow, cost0)
      } else {
        const id = item?.id ?? newProductId()
        await prices.save(cat, id, patch, item)
        if (canCost && costNow !== cost0) await costs.save(cat, id, patch.name!, costNow, cost0)
        // A new product gets its page on static-eg.com made by itself (perm 'Make website pages'). The engine first
        // looks for it on the website, so a product that is already there is only linked.
        if (!item && allowed('prices.webpage') && wantsWebPage({ name: patch.name!, kind: undefined, web: undefined })) await prices.askWebPage(cat, id).catch(() => {})
      }
      showToast(t('Saved'))
      onClose()
    } catch (e) {
      fail(e)
      setBusy(false)
    }
  }
  const remove = async () => {
    if (!item) return
    setBusy(true)
    try {
      await prices.remove(startCat, item)
      if (cost0 !== null) await costs.remove(startCat, item.id).catch(() => {})
      showToast(t('Deleted'))
      onClose()
    } catch (e) {
      fail(e)
      setBusy(false)
    }
  }
  const ro = !canEdit
  return (
    <Sheet
      title={item ? item.name : t('New product')}
      onClose={onClose}
      footer={canEdit || (canCost && item) ? (
        <>
          {canEdit && item && (sure ? <button className="btn btn-danger" disabled={busy} onClick={remove}>{t('Delete for good')}</button> : <button className="btn btn-ghost" onClick={() => setSure(true)}><Icon name="trash" size={18} />{t('Delete')}</button>)}
          <button className="btn btn-primary" disabled={busy} onClick={save}>{t('Save')}</button>
        </>
      ) : undefined}
    >
      <div className="form">
        <FindPick form label={t('Category')} value={cat} disabled={ro} onChange={setCat} options={cats.map((c) => ({ value: c.id, label: c.name }))} />
        <label><span>{t('Name')}</span><input dir="auto" value={name} readOnly={ro} onChange={(e) => setName(e.target.value)} /></label>
        {item?.kind && (
          <div className="bk-parts">
            <p className="hint"><Icon name="lock" size={14} /> {item.kind === 'build' ? t('A PC build with a fixed price: it does not follow its parts’ prices.') : t('A bundle with a fixed price: it does not follow its products’ prices.')}</p>
            <ul>{(item.parts ?? []).map((p, i) => <li key={i} dir="auto">{p.qty > 1 ? `${p.qty} × ` : ''}{p.name}</li>)}</ul>
          </div>
        )}
        {item?.kind ? (
          // A build or bundle has one price; it is saved as both In build and Alone.
          <label><span>{t('Price')}</span><input inputMode="numeric" value={alone || inb} readOnly={ro} onChange={(e) => { setIn(e.target.value); setAlone(e.target.value) }} /></label>
        ) : (
          <div className="form-row two">
            <label><span>{t('In build')}</span><input inputMode="numeric" value={inb} readOnly={ro} onChange={(e) => setIn(e.target.value)} /></label>
            <label><span>{t('Alone')}</span><input inputMode="numeric" value={alone} readOnly={ro} onChange={(e) => setAlone(e.target.value)} /></label>
          </div>
        )}
        {seeWeb() && <fieldset className="web-prices">
          <legend><Icon name="globe" size={14} />{t('Website prices')}</legend>
          <div className="form-row two">
            <label><span>{t('Price before')}</span><input inputMode="numeric" value={online} readOnly={ro} placeholder={t('Website price')} onChange={(e) => setOnline(e.target.value)} /></label>
            <label><span>{t('Price after')}</span><input inputMode="numeric" value={onlineSale} readOnly={ro} placeholder={t('Empty = no sale')} onChange={(e) => setOnlineSale(e.target.value)} /></label>
          </div>
        </fieldset>}
        {canCost && (
          <div className="cost-field">
            <label><span>{t('Cost')} <small className="muted">({t('only people allowed to see cost see this')})</small></span>
              <span className="cost-input">
                {costOn
                  ? <input inputMode="numeric" value={cost} placeholder={t('What it costs the shop')} onChange={(e) => setCost(e.target.value)} />
                  : <input readOnly value={cost ? '•••••' : ''} placeholder="—" aria-label={t('Cost (hidden)')} onFocus={() => setCostShown(true)} />}
                <CostEye compact />
              </span>
            </label>
            {costOn && (() => {
              const c = parseMoney(cost) ?? null
              if (c === null) return null
              const typed = { in: parseMoney(inb) ?? null, alone: parseMoney(alone) ?? null, online: parseMoney(online) ?? null, onlineSale: parseMoney(onlineSale) ?? null }
              return <p className="hint cost-profit">{t('Profit on the lowest price')}: <ProfitLine item={typed} cost={c} /></p>
            })()}
          </div>
        )}
        <label><span>{t('Warranty (years)')}</span><input inputMode="numeric" value={warranty} readOnly={ro} onChange={(e) => setWarranty(e.target.value)} /></label>
        <ChoiceField label={t('Company')} value={company} options={companies} more={otherCompanies} moreLabel={t('Other companies')} readOnly={ro} onChange={setCompany} />
        {specFields.length > 0 && (
          <div className="form-row two">
            {specFields.map((k) => (
              <ChoiceField key={k} label={t(SPEC_LABEL[k])} value={specs[k] ?? ''} options={k === 'psu' ? [...new Set(['No', ...known(k)])] : known(k)} readOnly={ro} onChange={(v) => setSpecs({ ...specs, [k]: v })} />
            ))}
          </div>
        )}
        {cat === 'case' && !(specs.psu ?? '').trim() && <p className="hint">{guessedPsu ? tn('Comes with a %w power supply, going by the name. The Builder will not ask for another one.', { w: guessedPsu }) : t('No power supply, going by the name. Pick a wattage above if this case comes with one.')}</p>}
        <ChoiceField label={t('Group')} value={group} options={groupsOf(cats.find((c) => c.id === cat))} readOnly={ro} onChange={setGroup} />
        <label><span>{t('Stock')}</span>
          <select value={stockOn} disabled={ro} onChange={(e) => setStockOn(e.target.value as StockState)}>
            {(['in', 'out', 'soon'] as StockState[]).filter((x) => x !== 'soon' || allowed('prices.soon') || stockOn === 'soon' || item?.soon).map((x) => <option key={x} value={x}>{t(STOCK_LABEL[x])}</option>)}
          </select>
        </label>
        <label className="check"><input type="checkbox" checked={hiddenOn} disabled={ro} onChange={(e) => setHidden(e.target.checked)} /> {t('Hidden (not offered in builds)')}</label>
        {sure && <p className="hint bad">{t('Deleting removes the product from the price list. Builds and posts that already use it keep their copy.')}</p>}
      </div>
      {item && <WebSection cat={startCat} item={live(cats, startCat, item)} canEdit={canEdit} onName={setName} />}
      {item && canMkt && cats.find((c) => c.id === startCat) && <MarketPanel cat={cats.find((c) => c.id === startCat)!} item={live(cats, startCat, item)} />}
      {item && (onHistory || item.at) && (
        <section className="price-history">
          <h3>{t('History')}</h3>
          {item.at ? <p className="hint">{t('Last change')}: {new Date(item.at).toLocaleString(locale())}{item.byName ? ` · ${item.byName}` : ''}</p> : null}
          {onHistory && <button type="button" className="btn" onClick={() => onHistory({ cat: startCat, pid: item.id, name: item.name })}><Icon name="clock" size={18} />{t('See item history')}</button>}
        </section>
      )}
    </Sheet>
  )
}

/** The product as it is now in the live list (the sheet was opened with a copy). */
const live = (cats: PriceCategory[], cat: string, item: PriceItem) => cats.find((c) => c.id === cat)?.items.find((i) => i.id === item.id) ?? item

/**
 * The website product this one is linked to. A suggested link must be confirmed before anything is sent;
 * a confirmed one gets Online price, Online sale and stock sent to static-eg.com within a minute of a change.
 */
function WebSection({ cat, item, canEdit, onName }: { cat: string; item: PriceItem; canEdit: boolean; onName: (n: string) => void }) {
  const [picking, setPicking] = useState(false)
  const [busy, setBusy] = useState(false)
  const w = item.web
  // Confirming, picking, keeping and unlinking need 'Review website links' too.
  const canLink = canEdit && allowed('prices.weblink')
  const save = async (web: PriceItem['web'], notOnWeb = false) => {
    setBusy(true)
    try {
      // Firestore takes no undefined inside a map, so the link is copied without empty fields.
      // A product unlinked (or said not to be on the website) is no longer matched by the engine; linking it again lifts that.
      const patch: ItemPatch = { web: web && (JSON.parse(JSON.stringify(web)) as typeof web), webNo: notOnWeb || undefined }
      // Online prices still empty start from what the website has, so linking never wipes a website price or sale.
      if (web && (item.online === undefined || item.online === null) && web.price != null) patch.online = web.price
      if (web && (item.onlineSale === undefined || item.onlineSale === null) && web.sale != null) patch.onlineSale = web.sale
      await prices.save(cat, item.id, patch, item)
      setPicking(false)
    } catch (e) {
      fail(e)
    }
    setBusy(false)
  }
  const pick = (p: WebProduct, o?: WebOption) => save(o
    ? { id: p.id, name: p.name, ok: true, url: p.url, type: p.type, variation: o.id, option: o.name, price: o.price, sale: o.sale, stock: o.stock }
    : { id: p.id, name: p.name, ok: true, url: p.url, type: p.type, price: p.price, sale: p.sale, stock: p.stock })
  // A website product with options: its options, to show which one this is and to choose it.
  const [opts, setOpts] = useState<WebOption[] | null>(null)
  const wid = w?.type === 'variable' ? w.id : 0
  useEffect(() => {
    if (!wid) return
    let live = true
    loadWebProducts().then((l) => { if (live) setOpts(l.find((p) => p.id === wid)?.options ?? []) }, () => live && setOpts([]))
    return () => { live = false }
  }, [wid])
  const choose = (o: WebOption) => w && save({ ...w, variation: o.id, option: o.name, price: o.price, sale: o.sale, stock: o.stock, error: undefined })
  // Another close website product the engine found: picked with one tap (its details come from the website list).
  const pickAlt = async (a: WebAlt) => {
    setBusy(true)
    const list = await loadWebProducts().catch(() => [] as WebProduct[])
    setBusy(false)
    const p = list.find((x) => x.id === a.id)
    if (!p) return showToast(t('This website product is no longer on the website.'))
    const o = a.variation ? p.options?.find((x) => x.id === a.variation) : undefined
    return pick(p, o)
  }
  const review = webNeedsReview(item)
  const pending = webPending(item)
  // A combo (case + power supply): the power supply's name, after the "+".
  const comboPsu = (x: PriceItem) => (casePsu(x) && x.name.includes('+') ? x.name.slice(x.name.indexOf('+') + 1).trim() : undefined)
  // The page on static-eg.com this product is linked to (or the draft made for it): Fix website page.
  const fixId = (w?.ok ? w.id : undefined) ?? item.webPage?.draft
  // What confirming would change on the website (the app's prices and stock win).
  const onConfirm = w && !w.ok ? webPending({ ...item, online: item.online ?? w.price, onlineSale: item.onlineSale ?? w.sale }, true) : []
  const what = (x: string) => t(x === 'price' ? 'Price before' : x === 'sale' ? 'Price after' : x === 'name' ? 'Name' : x === 'onlyBuild' ? 'Only build' : 'Stock')
  return (
    <section className="web-link">
      <h3>{t('Website')}</h3>
      {!w ? <p className="muted">{item.webNo ? t('Marked as not on the website. It is not matched with the website until someone links it or looks for it again.') : t('Not linked to a website product. Nothing is sent to the website for it.')}</p> : (
        <div className="web-card">
          <div className="row-sub">
            {w.ok ? <Chip tone="good">{w.auto ? t('Linked automatically') : t('Linked')}</Chip> : <Chip tone="warn">{tn('Suggested by name (%n% sure)', { n: w.score ?? 0 })}</Chip>}
            {review && <Chip tone="warn">{t('Needs review')}</Chip>}
            {w.type === 'variable' && (w.option ? <Chip tone="info">{t('Option')}: {w.option}</Chip> : <Chip tone="warn">{t('Option not chosen')}</Chip>)}
            {item.onlyBuild && <Chip tone="bad">{t('Only build')}</Chip>}
          </div>
          <div dir="auto" className="web-name">{w.url ? <a href={w.url} target="_blank" rel="noreferrer">{w.name}</a> : w.name}</div>
          <div className="muted">
            {t('On the website')}: {seeWeb() && <>{money(w.price ?? null)}{w.sale != null ? ` · ${t('Sale')} ${money(w.sale)}` : ''} · </>}{w.stock ? t(webStockLabel(w.stock)) : '—'}
          </div>
          {w.ok && <OnlyBuildSwitch cat={cat} item={item} canEdit={canEdit} />}
          {w.ok && w.error && <p className="hint bad">{t('Last send failed')}: {w.error}</p>}
          {w.ok && !w.error && pending.length > 0 && <p className="hint">{t('Waiting to send to the website')}: {pending.map(what).join(', ')}</p>}
          {w.ok && w.sentAt && <p className="hint">{t('Last sent')}: {new Date(w.sentAt).toLocaleString(locale())}</p>}
          {review && w.check && <p className="hint bad">{w.ok ? t('This link looks wrong') : t('Why it was not linked on its own')}: <span dir="auto">{w.check}</span></p>}
          {!w.ok && <p className="hint">{t('Check that this is the same product. Nothing is sent to the website until you confirm.')}</p>}
          {!w.ok && w.alts && w.alts.length > 0 && (
            <div className="web-alts">
              <p className="hint">{t('Other close website products')}:</p>
              {w.alts.map((a) => (
                <button key={`${a.id}:${a.variation ?? 0}`} type="button" className="btn btn-ghost web-alt" disabled={!canLink || busy} onClick={() => pickAlt(a)}>
                  <Icon name="link" size={16} /><span dir="auto">{a.name}{a.option ? ` (${a.option})` : ''}</span>{a.score ? <small className="muted"> {a.score}%</small> : null}
                </button>
              ))}
            </div>
          )}
          {w.type === 'variable' && (
            <div className="web-options">
              <p className="hint">{w.option ? t('This website page has options. This product is the one marked:') : t('This website page has options. Choose the one this product is:')}</p>
              {opts === null ? <p className="muted">{t('Loading…')}</p> : opts.length === 0 ? <p className="muted">{t('The options of this page have not been read yet.')}</p> : (
                <OptionList options={opts} current={w.variation} disabled={!canLink || busy} onPick={choose} />
              )}
              {opts !== null && opts.length > 0 && !w.variation && <p className="hint">{t('If this product is not one of these options, it is not on the website yet: unlink it.')}</p>}
            </div>
          )}
          {!w.ok && onConfirm.length > 0 && <p className="hint bad">{t('Confirming will change on the website')}: {onConfirm.map(what).join(', ')}{onConfirm.includes('stock') ? ` (${t(STOCK_LABEL[stockOf(item)])})` : ''}</p>}
        </div>
      )}
      <WebPageBox cat={cat} item={item} canEdit={canEdit} />
      {w && <NameChoice cat={cat} item={item} canEdit={canEdit} onName={onName} />}
      {canLink && (
        <div className="web-actions">
          {w && !w.ok && <button className="btn btn-primary" disabled={busy} onClick={() => save({ ...w, ok: true, score: undefined, check: undefined, alts: undefined })}><Icon name="check" size={18} />{t('Confirm link')}</button>}
          {w && w.ok && review && <button className="btn btn-primary" disabled={busy} onClick={() => save({ ...w, keep: true, check: undefined })}><Icon name="check" size={18} />{t('Keep this link')}</button>}
          <button className="btn btn-ghost" disabled={busy} onClick={() => setPicking((x) => !x)}><Icon name="link" size={18} />{w ? t('Change') : t('Link to a website product')}</button>
          {w && <button className="btn btn-ghost" disabled={busy} onClick={() => save(undefined, true)}><Icon name="close" size={18} />{w.ok ? t('Unlink') : t('Not on the website')}</button>}
          {!w && !item.webNo && <button className="btn btn-ghost" disabled={busy} onClick={() => save(undefined, true)}><Icon name="close" size={18} />{t('Not on the website')}</button>}
          {!w && item.webNo && <button className="btn btn-ghost" disabled={busy} onClick={() => save(undefined)}><Icon name="search" size={18} />{t('Look for it on the website again')}</button>}
        </div>
      )}
      {picking && <WebPicker start={item.name} onPick={pick} />}
      {fixId ? <WebPageFix key={fixId} pageId={fixId} canEdit={canEdit} psu={comboPsu(item)} /> : null}
    </section>
  )
}

/**
 * Only build (perm 'prices.onlybuild'): on static-eg.com the product gets the red "Only Build" mark and can be bought only
 * inside a PC build. The engine sends it with the prices (product field _is_only_build) and brings back changes made on
 * the website. For a website page with options it is the whole page (every option).
 */
function OnlyBuildSwitch({ cat, item, canEdit }: { cat: string; item: PriceItem; canEdit: boolean }) {
  const [busy, setBusy] = useState(false)
  const on = item.onlyBuild === true
  const can = canEdit && allowed('prices.onlybuild')
  const flip = async (next: boolean) => {
    setBusy(true)
    await prices.save(cat, item.id, { onlyBuild: next || undefined }, item).catch(fail)
    setBusy(false)
  }
  return (
    <div className="web-only-build">
      <label className="bx-switch">
        <input type="checkbox" checked={on} disabled={!can || busy} onChange={(e) => flip(e.target.checked)} />
        <i aria-hidden="true" />
        <span>{t('Only build on the website')}</span>
      </label>
      <p className="hint">{item.web?.type === 'variable' ? t('Sold on static-eg.com only inside a PC build. This is for the whole website page, all its options.') : t('Sold on static-eg.com only inside a PC build.')}</p>
    </div>
  )
}

/**
 * The product's page on static-eg.com made by the engine (perm 'Make website pages'): where it is, a link to the draft
 * to check and publish, and Make a website page / Try again / Make the page anyway.
 */
function WebPageBox({ cat, item, canEdit }: { cat: string; item: PriceItem; canEdit: boolean }) {
  const [busy, setBusy] = useState(false)
  const page = item.webPage
  const can = canEdit && allowed('prices.webpage') && !item.kind
  const busyNow = webPageBusy(page)
  // Specs not found (or it failed, or a close product stopped it): paste the product's page to read them from (perm 'prices.webpage.link').
  const canLink = can && allowed('prices.webpage.link') && !busyNow && !item.web && !!page && (page.state === 'nospecs' || page.state === 'failed' || page.state === 'maybe')
  const [link, setLink] = useState('')
  // A draft made here: publish it on the website from Static OS (perm 'prices.webpage.publish').
  const canPublish = canEdit && allowed('prices.webpage.publish') && page?.state === 'done' && !!page.draft && !page.publish
  const publish = async () => {
    setBusy(true)
    try {
      await prices.publishWebPage(cat, item.id)
      showToast(t('Asked. The page is made public in the next few minutes.'))
    } catch (e) {
      fail(e)
    }
    setBusy(false)
  }
  // A linked product needs no page, unless its link is to the page made here (to show where the draft is).
  if (!page && (!can || item.web)) return null
  const ask = async (force?: boolean, from?: string) => {
    setBusy(true)
    try {
      await prices.askWebPage(cat, item.id, force, from)
      if (from) setLink('')
      showToast(t('Asked. The page is made in the next few minutes.'))
    } catch (e) {
      fail(e)
    }
    setBusy(false)
  }
  const when = page?.at ? new Date(page.at).toLocaleString(locale()) : ''
  const STATE: Record<WebPageState, [string, 'good' | 'warn' | 'info' | 'bad']> = {
    asked: ['Website page: waiting to start', 'info'],
    working: ['Website page: being made', 'info'],
    done: ['Website page: draft ready', 'good'],
    live: ['Website page: published', 'good'],
    failed: ['Website page: failed', 'bad'],
    nospecs: ['Website page: specs not found', 'warn'],
    onsite: ['Already on the website', 'good'],
    maybe: ['A close product is on the website', 'warn'],
  }
  return (
    <div className="web-page">
      {page && (
        <>
          <div className="row-sub"><Chip tone={STATE[page.state][1]}>{t(STATE[page.state][0])}</Chip>{when && <small className="muted">{when}{page.byName ? ` · ${page.byName}` : ''}</small>}</div>
          {page.state === 'asked' && <p className="hint">{t('Static OS looks for it on the website first. If it is not there, it writes the title, description and specs and picks the photos. This takes a few minutes.')}</p>}
          {page.state === 'working' && <p className="hint">{t('Writing the title, description and specs and preparing the photos. This takes a few minutes.')}</p>}
          {page.state === 'done' && <p className="hint">{page.vis === 'private' ? t('The page is private on the website: only the website\'s admins see it. Make it public so customers see it.') : t('A draft page was made and linked to this product. Customers do not see it until someone checks it and publishes it on the website.')}</p>}
          {page.state === 'done' && page.publish && <p className="hint">{t('Being made public on the website…')}</p>}
          {canPublish && <p><button className="btn btn-ghost" disabled={busy} onClick={publish}><Icon name="check" size={18} />{t('Make it public on the website')}</button></p>}
          {page.state === 'done' && page.draft ? <p><a className="btn btn-ghost" href={draftEditUrl(page.draft)} target="_blank" rel="noreferrer"><Icon name="link" size={18} />{t('Open the draft to check and publish')}</a></p> : null}
          {page.state === 'maybe' && <p className="hint">{t('If it is the same product, link it above. If it is not, make the page anyway.')}{page.near ? <> <span dir="auto">({page.near})</span></> : null}</p>}
          {page.note && page.state !== 'done' && page.state !== 'asked' && page.state !== 'working' && <p className={page.state === 'failed' ? 'hint bad' : 'hint'} dir="auto">{page.note}</p>}
          {page.link && <p className="hint" dir="auto">{t('From this page:')} <a href={page.link} target="_blank" rel="noreferrer">{page.link}</a></p>}
          {busyNow ? null : page.state !== 'done' && page.state !== 'onsite' && (page.state === 'asked' || page.state === 'working') && <p className="hint bad">{t('This has taken too long. Try again.')}</p>}
        </>
      )}
      {canLink && (
        <div className="web-link-ask">
          <p className="hint">{t('Have the product page? Paste its link (the maker\'s page, or a shop page) and the page is made from what it says and shows.')}</p>
          <div className="row-sub">
            <input type="url" inputMode="url" dir="ltr" value={link} placeholder="https://…" aria-label={t('Product page link')} onChange={(e) => setLink(e.target.value)} />
            <button className="btn btn-ghost" disabled={busy || !/^https?:\/\/\S+\.\S+/i.test(link.trim())} onClick={() => ask(true, link.trim())}><Icon name="link" size={18} />{t('Make the page from this link')}</button>
          </div>
        </div>
      )}
      {can && !busyNow && !item.web && (
        <div className="web-actions">
          {page?.state === 'maybe'
            ? <button className="btn btn-ghost" disabled={busy} onClick={() => ask(true)}><Icon name="plus" size={18} />{t('Make the page anyway')}</button>
            : <button className="btn btn-ghost" disabled={busy} onClick={() => ask()}><Icon name="plus" size={18} />{page && page.state !== 'onsite' ? t('Try again') : t('Make a website page')}</button>}
        </div>
      )}
    </div>
  )
}

/**
 * When the app and the website call a linked product by different names: keep the app's name (it is sent to the
 * website), take the website's name (only the app changes), or type a new one for both.
 */
function NameChoice({ cat, item, canEdit, onName }: { cat: string; item: PriceItem; canEdit: boolean; onName: (n: string) => void }) {
  const [typing, setTyping] = useState(false)
  const [name, setName] = useState('')
  const [busy, setBusy] = useState(false)
  const w = item.web
  if (!w) return null
  const options = w.type === 'variable'
  const there = options ? (w.rename && !sameNameLoose(w.rename, w.name) ? w.rename : null) : webNameDiff(item)
  // A product with options: the website name is shared by its options, so it is only changed on purpose, never matched to the app's name.
  if (!there && !(options && canEdit)) return null
  const save = async (patch: ItemPatch, done: string) => {
    setBusy(true)
    try {
      if (patch.web) patch.web = JSON.parse(JSON.stringify(patch.web)) as typeof patch.web
      await prices.save(cat, item.id, patch, item)
      // The sheet's Name box follows, so its Save does not put the old name back.
      if (patch.name) onName(patch.name)
      setTyping(false)
      showToast(done)
    } catch (e) {
      fail(e)
    }
    setBusy(false)
  }
  const forWeb = (n: string) => (sameNameLoose(n, w.name) ? { ...w, rename: undefined } : { ...w, rename: n })
  const typed = name.replace(/\s+/g, ' ').trim()
  const form = (
    <div className="form">
      <label><span>{options ? t('New name for the website product') : t('New name for both')}</span><input dir="auto" value={name} autoFocus onChange={(e) => setName(e.target.value)} /></label>
      <div className="web-actions">
        <button className="btn btn-primary" disabled={busy || !typed} onClick={() => save(options ? { web: forWeb(typed) } : { name: typed, web: forWeb(typed) }, t('Saved'))}>{t('Save')}</button>
        <button className="btn btn-ghost" disabled={busy} onClick={() => setTyping(false)}>{t('Cancel')}</button>
      </div>
    </div>
  )
  if (options) {
    return (
      <div className="web-actions">
        {there && <p className="hint">{t('Website name')}: <span dir="auto">{there}</span> ({t('waiting to send')})</p>}
        {canEdit && !typing && <button className="btn btn-ghost" disabled={busy} onClick={() => { setName(w.rename || w.name); setTyping(true) }}><Icon name="edit" size={18} />{t('Rename on the website')}</button>}
        {canEdit && typing && <><p className="hint">{t('This website product has options. A new name there is the name of all its options.')}</p>{form}</>}
      </div>
    )
  }
  return (
    <div className="web-card web-names">
      <strong>{t('The name is different on the website')}</strong>
      <div className="web-names-grid">
        <span className="muted">{t('Price list')}</span><span dir="auto">{item.name}</span>
        <span className="muted">{t('Website')}</span><span dir="auto">{there}{w.rename ? ` (${t('waiting to send')})` : ''}</span>
      </div>
      {!w.ok && <p className="hint">{t('A name for the website is sent once the link is confirmed.')}</p>}
      {canEdit && !typing && (
        <div className="web-actions">
          <button className="btn btn-ghost" disabled={busy} onClick={() => save({ web: forWeb(item.name) }, t('The website will get this name'))}>{t('Keep the price list name')}</button>
          <button className="btn btn-ghost" disabled={busy} onClick={() => save({ name: w.name, web: { ...w, rename: undefined } }, t('Saved'))}>{t('Use the website name')}</button>
          <button className="btn btn-ghost" disabled={busy} onClick={() => { setName(item.name); setTyping(true) }}><Icon name="edit" size={18} />{t('New name')}</button>
        </div>
      )}
      {canEdit && typing && form}
    </div>
  )
}

/** The options of a website page (Box, Tray, colours), each with its price and stock; the chosen one is marked. */
function OptionList({ options, current, disabled, onPick }: { options: WebOption[]; current?: number; disabled?: boolean; onPick: (o: WebOption) => void }) {
  return (
    <div className="web-option-list">
      {options.map((o) => (
        <button key={o.id} type="button" className={o.id === current ? 'on' : ''} aria-pressed={o.id === current} disabled={disabled} onClick={() => onPick(o)}>
          <strong dir="auto">{o.name || '—'}</strong>
          <span className="muted">{seeWeb() && <>{money(o.price)}{o.sale != null ? ` · ${t('Sale')} ${money(o.sale)}` : ''} · </>}{t(webStockLabel(o.stock))}</span>
        </button>
      ))}
    </div>
  )
}

/** Search the website's products and pick one (and, for a page with options, the option). */
function WebPicker({ start, onPick }: { start: string; onPick: (p: WebProduct, o?: WebOption) => void }) {
  const [open, setOpen] = useState<number | null>(null)
  const [list, setList] = useState<WebProduct[] | null>(null)
  const [q, setQ] = useState(start.split(' ').slice(0, 3).join(' '))
  useEffect(() => { loadWebProducts().then(setList, () => setList([])) }, [])
  const words = q.toLowerCase().split(/\s+/).filter(Boolean)
  const found = (list ?? []).filter((p) => words.every((w) => p.name.toLowerCase().includes(w))).slice(0, 30)
  return (
    <div className="web-picker">
      <SearchBox value={q} onChange={setQ} placeholder={t('Search the website products…')} />
      {list === null ? <p className="muted">{t('Loading…')}</p> : list.length === 0 ? <p className="muted">{t('The website product list has not been read yet.')}</p> : found.length === 0 ? <p className="muted">{t('Nothing matches.')}</p> : (
        <ul>
          {found.map((p) => (
            <li key={p.id}>
              <button onClick={() => (p.options?.length ? setOpen(open === p.id ? null : p.id) : onPick(p))}>
                <span dir="auto">{p.name}</span>
                <span className="muted">{p.options?.length ? tn('%n options: %o', { n: p.options.length, o: p.options.map((o) => o.name).join(', ') }) : <>{seeWeb() && <>{money(p.price)}{p.sale != null ? ` · ${t('Sale')} ${money(p.sale)}` : ''} · </>}{t(webStockLabel(p.stock))}</>}</span>
              </button>
              {open === p.id && p.options && <div className="web-picker-opts"><p className="hint">{t('Choose the option this product is:')}</p><OptionList options={p.options} onPick={(o) => onPick(p, o)} /></div>}
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

/**
 * A dropdown of the values the price list already uses (so "AM5" is never typed as "am 5"), with
 * "Add new…" to type one that is not there yet. It is in the list once a product is saved with it.
 */
/** The groups a category already uses (AIR, Liquid…), one spelling each, in list order. */
function groupsOf(c: PriceCategory | undefined): string[] {
  const seen = new Map<string, string>()
  for (const i of c?.items ?? []) { const k = groupKey(i.group); if (k && !seen.has(k)) seen.set(k, i.groupShown ?? i.group!) }
  return [...seen.values()]
}

function ChoiceField({ label, value, options, more = [], moreLabel, readOnly, onChange }: { label: string; value: string; options: string[]; more?: string[]; moreLabel?: string; readOnly?: boolean; onChange: (v: string) => void }) {
  const known = options.includes(value) || more.includes(value)
  const [typing, setTyping] = useState(false)
  const NEW = '\u0000new'
  if (typing || (value && !known)) {
    return (
      <label><span>{label}</span>
        <span className="choice-new">
          <input dir="auto" value={value} readOnly={readOnly} autoFocus={typing} placeholder={t('Add new…')} onChange={(e) => onChange(e.target.value)} />
          {!readOnly && (options.length > 0 || more.length > 0) && <button type="button" className="link" onClick={() => { setTyping(false); if (!known) onChange('') }}>{t('Back to the list')}</button>}
        </span>
      </label>
    )
  }
  return (
    <label><span>{label}</span>
      <select value={value} disabled={readOnly} onChange={(e) => (e.target.value === NEW ? (setTyping(true), onChange('')) : onChange(e.target.value))}>
        <option value="">—</option>
        {options.map((o) => <option key={o} value={o}>{o}</option>)}
        {more.length > 0 && <optgroup label={moreLabel}>{more.map((o) => <option key={o} value={o}>{o}</option>)}</optgroup>}
        {!readOnly && <option value={NEW}>{t('Add new…')}</option>}
      </select>
    </label>
  )
}

function ChangeList({ log, cats, onItem }: { log: PriceChange[]; cats?: PriceCategory[]; onItem?: (of: ItemRef) => void }) {
  // Cost lines only show the numbers while the cost eye is open.
  const costOn = useCostShown()
  const ACT: Record<string, string> = { add: 'Added', remove: 'Deleted', bulk: 'Changed all by %', 'bulk.edit': 'Changed together', 'bulk.remove': 'Deleted together', cost: 'Cost', 'cat.add': 'Category added', 'cat.rename': 'Category renamed', 'cat.remove': 'Category deleted', 'cat.order': 'Category moved' }
  // Without 'See website prices' the Price before / after changes are left out, and a line with nothing else goes.
  const web = seeWeb()
  const shown = web ? log : log.flatMap((l) => {
    const changes = l.changes.filter((c) => !WEB_FIELDS.includes(c.f))
    return changes.length || !l.changes.length || l.act === 'add' || l.act === 'remove' || l.act === 'bulk.remove' ? [{ ...l, changes }] : []
  })
  return (
    <ul className="changes">
      {shown.map((l) => (
        <li key={l.id}>
          <div className="row-sub">
            <b>{nameOf(l.by, l.byName) || t('Someone')}</b>
            <span className="muted">{new Date(l.at).toLocaleString(locale(), { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })}</span>
            {ACT[l.act] && <Chip>{t(ACT[l.act])}</Chip>}
            {cats && !l.act.startsWith('cat.') && <Chip>{cats.find((c) => c.id === l.cat)?.name ?? l.cat}</Chip>}
          </div>
          {cats && (onItem && l.pid
            ? <button type="button" className="link change-item" title={t('See item history')} onClick={() => onItem({ cat: l.cat, pid: l.pid, name: l.name })}><span dir="auto">{l.name}</span><Icon name="clock" size={14} /></button>
            : <div dir="auto">{l.name}</div>)}
          {l.act !== 'remove' && l.act !== 'add' && !(l.act === 'bulk.remove' && l.changes[0]?.f === 'name') && (
            <div className="muted">{l.changes.map((c) => { const v = (x: string) => (c.f === 'cost' && !costOn ? (x ? '•••••' : '—') : (c.f === 'out' ? t(x) : x) || '—'); return `${t(fieldLabel(c.f))}: ${v(c.from)} → ${v(c.to)}` }).join(' · ')}</div>
          )}
        </li>
      ))}
    </ul>
  )
}

/** The latest changes to the whole list, newest first. */
function ChangesSheet({ cats, withCost, onItem, onClose }: { cats: PriceCategory[]; withCost: boolean; onItem?: (of: ItemRef) => void; onClose: () => void }) {
  const [log, setLog] = useState<PriceChange[] | null>(null)
  const [max, setMax] = useState(40)
  useEffect(() => {
    // Cost changes come from their own log, for those who may see cost.
    Promise.all([prices.history(max), withCost ? costs.history(max).catch(() => []) : Promise.resolve([])])
      .then(([a, b]) => setLog([...a, ...b].sort((x, y) => y.at - x.at).slice(0, max)), () => setLog([]))
  }, [max, withCost])
  return (
    <Sheet title={t('Price changes')} onClose={onClose}>
      {log === null ? <p className="muted">{t('Loading…')}</p> : log.length === 0 ? <Empty icon="clock" text={t('No changes yet.')} /> : <ChangeList log={log} cats={cats} onItem={onItem} />}
      {log && log.length === max && <button className="btn" onClick={() => setMax(max + 40)}>{t('Show more')}</button>}
    </Sheet>
  )
}

/** Every product of one category up or down by a percent, rounded, with a preview first. */
function BulkSheet({ cat, onClose }: { cat: PriceCategory; onClose: () => void }) {
  const [percent, setPercent] = useState('')
  const [which, setWhich] = useState<'both' | 'in' | 'alone'>('both')
  const [step, setStep] = useState(50)
  const [busy, setBusy] = useState(false)
  const p = Number(percent.replace(',', '.'))
  const valid = percent.trim() !== '' && Number.isFinite(p) && p !== 0 && p > -90 && p < 300
  const list = valid ? bulkPatches(cat.items, p, which, step) : []
  const apply = async () => {
    setBusy(true)
    try {
      await prices.bulk(cat.id, list)
      showToast(t('Saved'))
      onClose()
    } catch (e) {
      fail(e)
      setBusy(false)
    }
  }
  return (
    <Sheet title={`${t('Change all by %')}: ${cat.name}`} onClose={onClose} footer={<button className="btn btn-primary" disabled={!list.length || busy} onClick={apply}>{tn('Change %n products', { n: list.length })}</button>}>
      <div className="form">
        <div className="form-row two">
          <label><span>{t('Percent (use - to lower)')}</span><input inputMode="decimal" value={percent} placeholder="3" onChange={(e) => setPercent(e.target.value)} /></label>
          <label><span>{t('Round to')}</span><select value={step} onChange={(e) => setStep(Number(e.target.value))}>{[1, 10, 50, 100].map((s) => <option key={s} value={s}>{s}</option>)}</select></label>
        </div>
        <label><span>{t('Prices')}</span>
          <select value={which} onChange={(e) => setWhich(e.target.value as typeof which)}>
            <option value="both">{t('In build and alone')}</option>
            <option value="in">{t('In build only')}</option>
            <option value="alone">{t('Alone only')}</option>
          </select>
        </label>
      </div>
      {list.length > 0 && (
        <ul className="changes">
          {list.slice(0, 8).map(({ item, patch }) => (
            <li key={item.id}>
              <div dir="auto">{item.name}</div>
              <div className="muted">
                {patch.in !== undefined && `${t('In build')}: ${money(item.in)} → ${money(patch.in)}`}
                {patch.in !== undefined && patch.alone !== undefined && ' · '}
                {patch.alone !== undefined && `${t('Alone')}: ${money(item.alone)} → ${money(patch.alone)}`}
              </div>
            </li>
          ))}
          {list.length > 8 && <li className="muted">{tn('and %n more', { n: list.length - 8 })}</li>}
        </ul>
      )}
    </Sheet>
  )
}
