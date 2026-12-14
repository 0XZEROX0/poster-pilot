import { BulkBar, BulkToggle, Pick, useBulk, type BulkAction } from './Bulk'
import { nameOf, useProfiles } from '../data/profiles'
import { CardSize } from './CardSize'
import { useMemo, useState } from 'react'
import { brandIndex, brandsOf, categoryOf, formatPrice, hasOffer, isBusy, isRedo, marketOf, matchesOffer, offerOf, priceIssues, priceOf, priceQuery, stageOf, titleOf, toNumber } from '../data/logic'
import { allowed, backend, designer, isOwner, myId, myName, ownOffer } from '../data/store'
import { approvedText, ReviewCard, saveMode, savedMode, SkippedCard, SwipeDeck } from './Designs'
import type { Data, MarketHit, Post } from '../data/types'
import { t, tn } from '../i18n'
import { MissingPrices } from './PriceCheck'
import { Poster } from './Poster'
import { StageChip } from './PostRow'
import { CategoryPick, categoryOn, Chip, Empty, FilterBar, FilterPick, Icon, SearchBox, showToast } from './ui'
import { useKept } from '../data/kept'
import { maySendBack, mayChoose, onFacebook, sendToMaker, useSendTo } from './SendTo'
import { mayNote, RedoNoteResult, useRedo } from './RedoNote'

const egp = (n: number) => `${n.toLocaleString('en-US')} EGP`
const stockOf = (h: MarketHit) => (h.inStock === false ? t('out of stock') : h.inStock === null ? t('stock unknown') : '')
/** On the Facebook schedule (or already on Facebook): the engine will not delete it until its schedule is cancelled. */
const onSchedule = onFacebook
/** Who may ask for a waiting offer's design to be made again: the same people who may edit the offer. */
const mayEditOffer = () => allowed('offers.create') || allowed('fix') || allowed('designs.approve') || allowed('offers.manage')
/** A waiting offer whose design is made (or failed) and is not being made right now: it can be made again. */
const mayRedo = (p: Post) => stageOf(p) === 'offer' && offerOf(p) === 'waiting' && (Boolean(p.posterUrl) || Boolean(p.photoStatus.trim())) && !isBusy(p) && !isRedo(p)
const askRedo = (id: string) => backend.updatePost(id, { feedback: 'Redo' })
/** Management, or anyone who may delete posts, can delete an offer from its card. */
const mayDelete = () => allowed('delete') || allowed('offers.manage')
/** The design is made as soon as the offer is added, so it is often ready (and not being made again) before anyone decides. */
const designReady = (p: Post) => Boolean(p.posterUrl) && p.photoStatus.trim() === 'OK' && !isBusy(p) && !isRedo(p)
/**
 * Approves an offer. When its design is ready and the person may approve designs, the design is approved with it,
 * so the post goes straight to the Planner; otherwise the design waits under Designs once it is made.
 */
function approveOffer(p: Post) {
  const both = designReady(p) && allowed('designs.approve')
  return backend.updatePost(p.id, { offer: 'Approved', offerBy: myName(), offerNote: '', ...(both ? { feedback: 'Done' as const } : {}) })
    .then(() => showToast(t(both ? approvedText(p) : designReady(p) ? 'Offer approved. Its design waits under Designs.' : 'Offer approved. Its design shows under Designs when it is made.')))
}
const ago = (ms: number) => new Date(ms).toLocaleString(undefined, { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })

/** Competitor prices for an offer: the cheapest same product at each item, their total, and how this offer compares. */
function MarketBox({ post: p }: { post: Post }) {
  const [open, setOpen] = useState(false)
  const view = marketOf(p)
  const again = () => backend.updatePost(p.id, { marketAsk: Date.now() }).then(() => showToast(t('Checking competitor prices again')))
  if (view.state === 'checking') return <div className="market"><p className="muted small">{t('Checking competitor prices…')}</p></div>
  const m = p.market!
  const diff = view.state === 'done' ? view.ours - view.total : 0
  const pct = view.state === 'done' && view.total ? Math.round((Math.abs(diff) / view.total) * 1000) / 10 : 0
  return (
    <div className={`market market-${view.state === 'done' ? view.tone : 'partial'}`}>
      <div className="market-head">
        <b>{t('Competitor prices')}</b>
        <button className="btn btn-ghost btn-small" onClick={again}><Icon name="redo" size={16} />{t('Check again')}</button>
      </div>
      {view.state === 'error' && <p className="small">{t('The check did not work this time.')} <span className="muted" dir="auto">{view.error}</span></p>}
      {view.state === 'done' && view.tone !== 'partial' && (
        <p className="market-verdict" dir="auto">
          <span>{t('Competitors')}: <b dir="ltr">{egp(view.total)}</b> · {t('Yours')}: <b dir="ltr">{egp(view.ours)}</b></span>
          <span>{diff <= 0 ? t('You are cheaper by') : t('You are more expensive by')} <b dir="ltr">{egp(Math.abs(diff))} ({pct}%)</b></span>
          {view.tone === 'high' && <span className="market-warn"><Icon name="fix" size={16} />{t('Check this price before approving.')}</span>}
        </p>
      )}
      {view.state === 'done' && view.tone === 'partial' && <p className="small">{t('{n} of {m} items have an in-stock price, so there is no total.').replace('{n}', String(view.found)).replace('{m}', String(view.count))}</p>}
      <ul className="market-items">
        {m.items.map((it, i) => (
          <li key={i}>
            <span dir="auto" className="market-name">{it.name}</span>
            {it.best ? (
              <span><a href={it.best.url} target="_blank" rel="noreferrer" dir="ltr">{egp(it.best.price)}</a> {it.best.shop}{stockOf(it.best) && <span className="muted"> · {stockOf(it.best)}</span>}{it.best.inStock === false && <span className="muted"> · {t('not counted')}</span>}{it.best.note && <span className="muted" dir="auto"> · {it.best.note}</span>}</span>
            ) : <span className="muted">{t('Not found at the shops')}</span>}
            {open && [...it.others.map((h) => ({ h, similar: false })), ...it.similar.map((h) => ({ h, similar: true }))].map(({ h, similar }, j) => (
              <span key={j} className="market-other small"><a href={h.url} target="_blank" rel="noreferrer" dir="ltr">{egp(h.price)}</a> {h.shop}{stockOf(h) && ` · ${stockOf(h)}`}{similar && ` · ${t('similar, not counted')}`} <span className="muted" dir="auto">{h.title}</span></span>
            ))}
          </li>
        ))}
      </ul>
      <p className="muted small market-foot">
        <span>{t('Checked')} {ago(m.checkedAt)} · {m.shops.join(', ')}</span>
        {m.items.some((it) => it.others.length || it.similar.length) && <button className="link" onClick={() => setOpen(!open)}>{open ? t('Less') : t('All shops')}</button>}
      </p>
    </div>
  )
}

/** A poster that is still being made: its 'being built' tile, what it is, and who sent it. Tap to open it. */
function BuildingCard({ post: p, onOpen }: { post: Post; onOpen: (id: string) => void }) {
  useProfiles()
  const back = useSendTo(p)
  return (
    <article className="card">
      <button className="card-poster" onClick={() => onOpen(p.id)} aria-label={t('Edit')}><Poster post={p} zoom /></button>
      <div className="card-body">
        <h3 dir="auto">{titleOf(p)}</h3>
        <p className="price offer-price"><span dir="ltr"><b>{formatPrice(priceOf(p))} EGP</b></span> <span className="muted">· {p.style}</span></p>
        <p className="post-state"><StageChip post={p} /></p>
        {p.createdByName && <p className="muted small">{t('Made by')} {nameOf(p.createdBy, p.createdByName)}</p>}
        <RedoNoteResult post={p} />
        {back.form || (back.button && <div className="actions">{back.button}</div>)}
      </div>
    </article>
  )
}

/** One offer waiting for a decision: its design (made automatically), what is in it, who made it, and the decision buttons. */
function OfferCard({ post: p, onOpen, noBefore }: { post: Post; onOpen: (id: string) => void; noBefore: boolean }) {
  useProfiles()
  const back = useSendTo(p)
  const [deleting, setDeleting] = useState(false)
  const mine = ownOffer(p)
  // An offer that was already approved (shown to management only): it has a poster or is getting one.
  const approved = stageOf(p) !== 'offer'
  const rejected = offerOf(p) === 'rejected'
  const mayDecide = !approved && allowed('offers.approve') && !mine
  const mayEdit = mayEditOffer()
  // Redo (with an optional note). A sent-back offer goes back to waiting with it; without a note that is only for
  // its maker or the owner (the same people as Send again).
  const plainBack = p.createdBy === myId() || isOwner()
  const showRedo = rejected ? mayNote(p) || plainBack : mayRedo(p) && (mayEdit || mayNote(p))
  const redoBox = useRedo(p, (extra = {}) => backend.updatePost(p.id, { ...(rejected ? { offer: '' as const } : {}), feedback: 'Redo', ...extra })
    .then(() => showToast(t(extra.redoAsk ? 'Making the design again with your note' : 'Making the design again'))), { label: 'Redo design', className: 'btn btn-ghost', plainOk: rejected ? plainBack : mayEdit })
  const remove = () => backend.removePost(p.id).then(() => showToast(t('Deleted')))
  const approve = () => approveOffer(p)
  const again = () => backend.updatePost(p.id, { offer: '' }).then(() => showToast(t('Sent for approval again')))
  return (
    <article className={`card offer${rejected ? ' card-problem' : ''}`}>
      {/* The design, made automatically when the offer was added. A sent-back offer only shows one it already has. */}
      {(approved ? Boolean(p.posterUrl) : (!rejected || Boolean(p.posterUrl))) && <div className="card-poster"><Poster post={p} zoom /></div>}
      <div className="card-body">
        <h3 dir="auto">{titleOf(p)}</h3>
        {p.items.length > 1 && <ul className="offer-items">{p.items.map((it, i) => <li key={i} dir="auto">{it.name}</li>)}</ul>}
        <p className="price offer-price">
          <span dir="ltr"><b>{formatPrice(priceOf(p))} EGP</b>{hasOffer(p) && <> <s>{formatPrice(p.priceBefore)}</s></>}</span> <span className="muted">· {p.style}</span>
        </p>
        {noBefore && <p><Chip tone="bad">{t('No Price before')}</Chip></p>}
        {p.details && <p className="muted small" dir="auto">{p.details}</p>}
        {approved && <p className="post-state"><StageChip post={p} /></p>}
        {!rejected && !approved && <MarketBox post={p} />}
        <p className="muted small">{p.createdByName ? `${t('Made by')} ${nameOf(p.createdBy, p.createdByName)}` : t('Added in the sheet')}</p>
        {!approved && <RedoNoteResult post={p} />}
        {rejected && <p className="alert"><b><Icon name="fix" size={18} />{t('Offer sent back')}{p.offerBy ? ` · ${p.offerBy}` : ''}</b>{p.offerNote && <span dir="auto">{p.offerNote}</span>}</p>}
        {deleting ? (
          <div className="actions" role="alertdialog" aria-label={t('Delete this offer?')}>
            <span>{t('Delete this offer?')}</span>
            <button className="btn btn-danger" onClick={remove}><Icon name="trash" size={18} />{t('Delete')}</button>
            <button className="btn btn-ghost" onClick={() => setDeleting(false)}>{t('Cancel')}</button>
          </div>
        ) : back.form ? back.form : redoBox.form ? redoBox.form : (
          <div className="actions">
            {!rejected && mayDecide && <button className="btn btn-primary" onClick={approve}><Icon name="check" size={18} />{t('Approve offer')}</button>}
            {back.button}
            {rejected && (p.createdBy === myId() || isOwner()) && <button className="btn btn-primary" onClick={again}><Icon name="redo" size={18} />{t('Send again')}</button>}
            {showRedo && redoBox.button}
            <button className="btn btn-ghost" onClick={() => onOpen(p.id)}><Icon name={mayEdit ? 'edit' : 'expand'} size={18} />{t(mayEdit ? 'Edit' : 'View')}</button>
            {mayDelete() && !onSchedule(p) && <button className="btn btn-ghost link-danger" onClick={() => setDeleting(true)}><Icon name="trash" size={18} />{t('Delete')}</button>}
          </div>
        )}
        {approved && onSchedule(p) && mayDelete() && <p className="hint">{t('On the Facebook schedule: cancel its schedule first, then it can be deleted.')}</p>}
        {!approved && !rejected && mine && <p className="hint">{t('Someone else has to approve your offer.')}</p>}
      </div>
    </article>
  )
}

type Order = 'list' | 'new' | 'old' | 'high' | 'low'
const ORDERS: { id: Order; label: string }[] = [
  { id: 'list', label: 'List order' }, { id: 'new', label: 'Newest first' }, { id: 'old', label: 'Oldest first' },
  { id: 'high', label: 'Price: high to low' }, { id: 'low', label: 'Price: low to high' },
]
const ORDER_KEY = 'posterpilot.offerOrder'
function savedOrder(): Order {
  try {
    const v = localStorage.getItem(ORDER_KEY)
    if (ORDERS.some((o) => o.id === v)) return v as Order
  } catch {
    // No storage: the default order.
  }
  return 'list'
}
// Newest: offers made in the app by when they were made, then sheet rows by row (a row further down was added later).
const age = (p: Post) => p.createdAt || 0
function sortOffers(list: Post[], order: Order) {
  const price = (p: Post) => toNumber(priceOf(p))
  const by: Record<Order, ((a: Post, b: Post) => number) | null> = {
    list: null,
    new: (a, b) => age(b) - age(a) || b.order - a.order,
    old: (a, b) => age(a) - age(b) || a.order - b.order,
    high: (a, b) => price(b) - price(a),
    low: (a, b) => price(a) - price(b),
  }
  const cmp = by[order]
  return cmp ? list.slice().sort(cmp) : list
}

type Show = '' | 'offers' | 'designs' | 'building' | 'back' | 'skipped'
const SHOWS: { id: Exclude<Show, ''>; label: string }[] = [
  { id: 'offers', label: 'Offers' }, { id: 'designs', label: 'Designs' }, { id: 'building', label: 'Being built' }, { id: 'back', label: 'Sent back' },
  { id: 'skipped', label: 'Skipped' },
]

/**
 * Offers and their designs in one place (Offers and Review were two apps before the design was made on the offer):
 * offers waiting for approval, finished designs waiting for theirs, sent-back offers and skipped posters. Once approved, a post leaves Designer for the Planner (where it gets its date and time).
 */
export function OffersView({ data, onOpen }: { data: Data; onOpen: (id: string) => void }) {
  const [query, setQuery] = useKept('offers.search', '')
  const [category, setCategory] = useKept('offers.category', '')
  const [show, setShow] = useKept<Show>('offers.show', '')
  const [brand, setBrand] = useKept('offers.brand', '')
  const [mode, setModeState] = useState(savedMode)
  const setMode = (m: 'cards' | 'swipe') => { setModeState(m); saveMode(m) }
  // What a role sees here is what it saw on the two pages before: Offers, and Review (designs).
  const sees = designer()
  const seesOffers = sees.offers
  const seesDesigns = sees.designs
  const pending = seesOffers ? data.posts.filter((p) => stageOf(p) === 'offer') : []
  const designsAll = seesDesigns ? data.posts.filter((p) => stageOf(p) === 'review') : []
  // Skipped posters that do have a poster: the ones worth a second look.
  const skippedAll = seesDesigns ? data.posts.filter((p) => stageOf(p) === 'skipped' && (p.posterUrl || p.kind)) : []
  // Posters still being made (an offer sent to Designer and approved at once, or a design being made again): shown with
  // their 'being built' tile so they do not vanish from Designer until the poster is ready (perm 'designs.building').
  const buildingAll = sees.building ? data.posts.filter((p) => !p.kind && stageOf(p) === 'building') : []
  const all = [...pending, ...designsAll, ...buildingAll, ...skippedAll]
  // Search by item name (also category, brand and style), like the other pages, or by price (500 EGP either way).
  const [order, setOrderState] = useState<Order>(savedOrder)
  const setOrder = (o: Order) => {
    setOrderState(o)
    try {
      localStorage.setItem(ORDER_KEY, o)
    } catch {
      // The choice then lasts until the page is closed.
    }
  }
  // Category chips (Monitors, CPUs, Bundle...) from the items' price list categories, like the Planner.
  // Brands come from the price list's Company column, so a brand added there shows up here by itself.
  const brands = useMemo(() => brandIndex(data.products), [data.products])
  const brandMap = new Map(all.map((p) => [p.id, brandsOf(p, brands)]))
  const brandOn = brand !== '' && all.some((p) => brandMap.get(p.id)!.includes(brand))
  const okBrand = (p: Post) => !brandOn || brandMap.get(p.id)!.includes(brand)
  const okCategory = (p: Post) => !categoryOn(all, category) || categoryOf(p) === category
  const found = all.filter((p) => okCategory(p) && okBrand(p) && matchesOffer(p, query))
  // A price search in the list order shows the closest price first.
  const want = priceQuery(query)
  const sorted = want !== null && order === 'list'
    ? found.slice().sort((a, b) => Math.abs(toNumber(priceOf(a)) - want) - Math.abs(toNumber(priceOf(b)) - want))
    : sortOffers(found, order)
  const inGroup: Record<Exclude<Show, ''>, (p: Post) => boolean> = {
    offers: (p) => stageOf(p) === 'offer' && offerOf(p) === 'waiting',
    designs: (p) => designsAll.includes(p),
    building: (p) => buildingAll.includes(p),
    back: (p) => stageOf(p) === 'offer' && offerOf(p) === 'rejected',
    skipped: (p) => skippedAll.includes(p),
  }
  const lists = Object.fromEntries(Object.entries(inGroup).map(([k, f]) => [k, sorted.filter(f)])) as Record<Exclude<Show, ''>, Post[]>
  const totals: Record<Exclude<Show, ''>, number> = {
    offers: pending.filter((p) => offerOf(p) === 'waiting').length, designs: designsAll.length, building: buildingAll.length,
    back: pending.filter((p) => offerOf(p) === 'rejected').length, skipped: skippedAll.length,
  }
  // A group that just emptied falls back to everything. Skipped posters show only under their own chip.
  const active: Show = show && totals[show] ? show : ''
  const listed = active ? lists[active] : sorted.filter((p) => !skippedAll.includes(p))
  const swipe = active === 'designs' && mode === 'swipe'
  // Category numbers follow the Show choice and the search, so they count what picking them would list.
  const inShow = (p: Post) => matchesOffer(p, query) && (active ? inGroup[active](p) : !skippedAll.includes(p))
  const forCategory = all.filter((p) => inShow(p) && okBrand(p))
  const forBrand = all.filter((p) => inShow(p) && okCategory(p))
  // Every brand any of these posts has, A to Z with Other last; each counts what picking it would show.
  const brandNames = [...new Set(all.flatMap((p) => brandMap.get(p.id)!))].sort((a, b) => (a === 'Other' ? 1 : b === 'Other' ? -1 : a.localeCompare(b)))
  const bulk = useBulk(swipe ? [] : listed.map((p) => p.id))
  if (!all.length) return <Empty icon="offer" text={t('Nothing is waiting. A new offer shows up here with its design until it is approved.')} />
  const post = (id: string) => listed.find((p) => p.id === id)
  // Only a waiting offer that someone else made can be decided, the same as on its card.
  const open = (id: string) => { const p = post(id); return p && stageOf(p) === 'offer' && offerOf(p) === 'waiting' && !ownOffer(p) ? p : null }
  const design = (id: string) => { const p = post(id); return p && designsAll.includes(p) ? p : null }
  const actions: BulkAction[] = [
    ...(allowed('offers.approve') || seesDesigns ? [
      // A waiting offer is approved (with its design when that is ready); a finished design is approved.
      { label: 'Approve', icon: 'check', tone: 'primary' as const, run: (id: string) => { const p = open(id); if (p && allowed('offers.approve')) return approveOffer(p); return design(id) ? backend.updatePost(id, { feedback: 'Done' }) : false } },
    ] : []),
    ...(allowed('offers.approve') ? [
      { label: mayChoose() ? 'Send to maker' : 'Send back', run: (id: string) => { const p = post(id); return p && maySendBack(p) ? sendToMaker(p) : false } },
    ] : []),
    // Makes the design again: a waiting offer's (one that is being made already is skipped), or a finished one.
    ...(mayEditOffer() ? [{ label: 'Redo design', icon: 'redo', run: (id: string) => { const p = post(id); if (p && mayRedo(p)) return askRedo(id); const d = design(id); return d && !d.kind ? askRedo(id) : false } }] : []),
    ...(seesDesigns ? [
      { label: 'Skip', icon: 'skip', run: (id: string) => (design(id) ? backend.updatePost(id, { feedback: 'ignore' }) : false) },
      // Skipped posters show only under their own chip, so this is offered there only.
      ...(active === 'skipped' ? [{ label: 'Back to Designs', icon: 'redo', run: (id: string) => { const p = post(id); return p && skippedAll.includes(p) ? backend.updatePost(id, { feedback: '' }) : false } }] : []),
    ] : []),
    // Asks the engine for fresh competitor prices, like Check again on each card. Sent-back offers have no prices.
    { label: 'Check prices again', icon: 'redo', run: (id: string) => { const p = post(id); return p && stageOf(p) === 'offer' && offerOf(p) === 'waiting' ? backend.updatePost(id, { marketAsk: Date.now() }) : false } },
    // A post on the Facebook schedule is skipped: the engine would refuse to delete it until its schedule is cancelled.
    ...(mayDelete() ? [{ label: 'Delete', icon: 'trash', tone: 'danger' as const, confirm: true, run: (id: string) => { const p = post(id); return p && !onSchedule(p) ? backend.removePost(id) : false } }] : []),
  ]
  const card = (p: Post) => designsAll.includes(p) ? <ReviewCard post={p} onOpen={onOpen} />
    : buildingAll.includes(p) ? <BuildingCard post={p} onOpen={onOpen} />
    : skippedAll.includes(p) ? <SkippedCard post={p} onOpen={onOpen} />
    : <OfferCard post={p} onOpen={onOpen} noBefore={priceIssues(p, data.products).missing} />
  const cards = (list: Post[]) => <div className="cards">{list.map((p) => <Pick key={p.id} bulk={bulk} id={p.id} show={actions.length > 0}>{card(p)}</Pick>)}</div>
  const group = (id: Exclude<Show, ''>, title: string) => lists[id].length > 0 && (
    <section>
      <h2 className="group">{t(title)} <span className="group-count">{lists[id].length}</span></h2>
      {cards(lists[id])}
    </section>
  )
  const chips = SHOWS.filter((x) => totals[x.id] > 0)
  // The search and filters are kept between visits, so say plainly when they hide part of the list (the menu number
  // counts everything), with one button that shows it all again.
  const scopeTotal = active ? totals[active] : all.filter((p) => !skippedAll.includes(p)).length
  const narrowed = Boolean(query.trim()) || categoryOn(all, category) || brandOn
  const hiddenNote = narrowed && listed.length < scopeTotal && (
    <p className="filter-note" role="status">
      <span>{query.trim() ? tn('Showing %shown of %total: the search "%q" and filters hide the rest.', { shown: listed.length, total: scopeTotal, q: query.trim() }) : tn('Showing %shown of %total: the filters hide the rest.', { shown: listed.length, total: scopeTotal })}</span>
      <button className="link" onClick={() => { setQuery(''); setCategory(''); setBrand('') }}>{t('Show all')}</button>
    </p>
  )
  return (
    <div className="view">
      <div className="review-bar tools">
        <SearchBox value={query} onChange={setQuery} placeholder={t('Search by item or price…')} />
        {active === 'designs' && (
          <div className="seg">
            <button className={mode === 'cards' ? 'on' : ''} onClick={() => setMode('cards')}>{t('Cards')}</button>
            <button className={mode === 'swipe' ? 'on' : ''} onClick={() => setMode('swipe')}>{t('Swipe')}</button>
          </div>
        )}
        {!swipe && actions.length > 0 && <BulkToggle bulk={bulk} />}
        <CardSize />
      </div>
      <FilterBar>
        {chips.length > 1 && (
          <FilterPick label={t('Show')} value={active || ''} onChange={(v) => setShow(v as Show)}
            options={[{ value: '', label: t('All'), count: sorted.filter((p) => !skippedAll.includes(p)).length }, ...chips.map((x) => ({ value: x.id, label: t(x.label), count: lists[x.id].length }))]} />
        )}
        <CategoryPick posts={forCategory} from={all} value={category} onChange={setCategory} />
        {brandNames.length > 1 && (
          <FilterPick label={t('Brand')} value={brandOn ? brand : ''} onChange={setBrand}
            options={[{ value: '', label: t('All brands'), count: forBrand.length }, ...brandNames.map((b) => ({ value: b, label: b === 'Other' ? t('Other') : b, count: forBrand.filter((p) => brandMap.get(p.id)!.includes(b)).length }))]} />
        )}
        <FilterPick label={t('Sort')} value={order} onChange={(v) => setOrder(v as Order)} options={ORDERS.map((o) => ({ value: o.id, label: t(o.label) }))} />
      </FilterBar>
      {hiddenNote}
      {(!active || active === 'offers') && <MissingPrices data={{ ...data, posts: pending }} onOpen={onOpen} open />}
      {swipe ? (
        lists.designs.length ? <SwipeDeck posts={lists.designs} onOpen={onOpen} /> : <Empty icon="search" text={t('Nothing matches.')} />
      ) : active ? (
        listed.length ? cards(listed) : <Empty icon="search" text={t('Nothing matches.')} />
      ) : (
        <>
          {group('offers', 'Waiting for approval')}
          {group('designs', 'Designs to approve')}
          {group('building', 'Being built')}
          {group('back', 'Sent back')}
          {listed.length === 0 && <Empty icon="search" text={t('Nothing matches.')} />}
        </>
      )}
      {!swipe && <BulkBar bulk={bulk} actions={actions} />}
    </div>
  )
}
