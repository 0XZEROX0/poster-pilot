import { BulkBar, BulkToggle, Pick, useBulk, type BulkAction } from './Bulk'
import { nameOf, useProfiles } from '../data/profiles'
import { CardSize } from './CardSize'
import { useMemo, useState } from 'react'
import { brandIndex, brandsOf, formatPrice, hasOffer, finishPatch, isBusy, isCurrentOffer, isFinishedOffer, isOverUnposted, isRedo, marketOf, matchesOffer, offerOf, offerPosterDone, putBackPatch, POST_STATES, postStateOf, priceIssues, priceOf, priceQuery, stageOf, titleOf, toNumber, webOn } from '../data/logic'
import { allowed, backend, designer, isOwner, myId, myName, ownOffer, seesOffers } from '../data/store'
import { findItem, offerCalc, offerLinesOf, offerTypeLabel, OFFER_TYPES, verdictOf } from '../data/offers'
import { usePrices } from '../data/prices'
import { ReviewCard, useCardTools, saveMode, savedMode, SkippedCard, SwipeDeck } from './Designs'
import type { Data, MarketHit, Post, Product } from '../data/types'
import { t, tn } from '../i18n'
import { MissingPrices } from './PriceCheck'
import { Poster } from './Poster'
import { StageChip } from './PostRow'
import { CategoryPick, categoryOn, Chip, Empty, FilterBar, FilterPick, Icon, SearchBox, showToast, categoryTest } from './ui'
import { useKept } from '../data/kept'
import { maySendBack, mayChoose, onFacebook, sendToMaker, useSendTo } from './SendTo'
import { mayNote, RedoNoteResult, useRedo } from './RedoNote'
import { HandButton } from './HandEditor'
import { ApproveOfferSheet, approvedToast } from './ApproveOfferSheet'
import { keepPicks, pickAny, picked } from '../data/picks'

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
/**
 * Approves an offer: it goes to Designer, where its poster waits under Designs once it is made (the poster maker starts
 * on it when the offer is added, so it is often ready already), and stays in Offers under Current offers.
 */
function approveOffer(p: Post) {
  return backend.updatePost(p.id, { offer: 'Approved', offerBy: myName(), offerNote: '' })
    .then(() => showToast(approvedToast(p)))
}
/** Takes an accepted offer off the current ones, with its post off the schedule when it is not out yet and its website page out of stock (see finishPatch), or puts it back. A post put back waits in the Planner for a new time. */
const finishOffer = (p: Post) => backend.updatePost(p.id, finishPatch(p, myName()))
const runOffer = (p: Post) => backend.updatePost(p.id, putBackPatch(p))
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
  const tools = useCardTools(p, onOpen)
  return (
    <article className="card">
      <button className="card-poster" onClick={() => onOpen(p.id)} aria-label={t('Edit')}><Poster post={p} zoom /></button>
      <div className="card-body">
        <h3 dir="auto">{titleOf(p)}</h3>
        <p className="price offer-price"><span dir="ltr"><b>{formatPrice(priceOf(p))} EGP</b></span> <span className="muted">· {p.style}</span></p>
        <p className="post-state"><StageChip post={p} /></p>
        {p.createdByName && <p className="muted small">{t('Made by')} {nameOf(p.createdBy, p.createdByName)}</p>}
        <RedoNoteResult post={p} />
        {back.form || tools.form || <div className="actions">{back.button}{tools.buttons}</div>}
        {tools.hint}
      </div>
    </article>
  )
}

/**
 * The offer added up: each product's list price, their total, the offer price and what the customer saves. The
 * competitor side is in MarketBox below (checked for this offer by the engine).
 */
function OfferMath({ post: p, products }: { post: Post; products: Product[] }) {
  const { cats } = usePrices()
  const byName = new Map(products.map((x) => [x.name, x]))
  // Every part of a PC build, not only the first products the poster uses; a part taken twice counts twice.
  const lines = offerLinesOf(p)
  const calc = offerCalc(lines.map((it) => {
    const one = toNumber(byName.get(it.name)?.price ?? '') || findItem(it.name, cats)?.alone || 0
    return { name: it.name, price: one ? String(one * it.qty) : '' }
  }), cats)
  const offer = toNumber(priceOf(p))
  const v = verdictOf(offer, calc)
  if (!lines.length) return null
  return (
    <div className="offer-math">
      <ul>
        {calc.lines.map((l, i) => <li key={i}><span dir="auto">{lines[i].qty > 1 && <b dir="ltr">{lines[i].qty}× </b>}{l.name}</span><b dir="ltr">{l.ours ? egp(l.ours) : '—'}</b></li>)}
        {calc.lines.length > 1 && <li className="offer-math-total"><span>{t('Items added up')}</span><b dir="ltr">{calc.total ? egp(calc.total) : '—'}</b></li>}
        <li className="offer-math-total"><span>{t('Offer price')}</span><b dir="ltr">{offer ? egp(offer) : '—'}</b></li>
      </ul>
      {p.offerType === 'gift' && p.giftMin ? <p className="small">{tn('Free with any order above %n EGP', { n: p.giftMin.toLocaleString('en-US') })}</p> : null}
      {v.saving !== null && v.saving !== 0 && <p className={`small ${v.saving > 0 ? 'good' : 'bad'}`}>{v.saving > 0 ? t('The customer saves') : t('More than the items cost on their own by')} <b dir="ltr">{egp(Math.abs(v.saving))} ({Math.abs(v.savingPct ?? 0)}%)</b></p>}
    </div>
  )
}

/** What an offer is called: a PC build's title would name only the first products the poster uses. */
function offerTitle(p: Post) {
  const lines = offerLinesOf(p)
  return lines.length > p.items.length ? tn('PC build with %n parts', { n: lines.reduce((s, l) => s + l.qty, 0) }) : titleOf(p)
}

/**
 * An accepted offer. It stays here for everyone to look up until someone finishes it: what is in it, its price, where
 * its poster is, and the poster itself once its design is approved. `album`: the post it went out in with other designs.
 */
function CurrentOfferCard({ post: p, album, onOpen, products }: { post: Post; album?: Post; onOpen: (id: string) => void; products: Product[] }) {
  useProfiles()
  const ended = isFinishedOffer(p)
  return (
    <article className="card offer">
      {offerPosterDone(p) && <button className="card-poster" onClick={() => onOpen(p.id)} aria-label={t('View')}><Poster post={p} zoom /></button>}
      <div className="card-body">
        <p>{ended && <><Chip>{t('Finished')}</Chip> </>}<Chip tone="info">{t(offerTypeLabel(p.offerType))}</Chip></p>
        <h3 dir="auto">{offerTitle(p)}</h3>
        <p className="price offer-price"><span dir="ltr"><b>{formatPrice(priceOf(p))} EGP</b>{hasOffer(p) && <> <s>{formatPrice(p.priceBefore)}</s></>}</span></p>
        {p.details && <p className="muted small" dir="auto">{p.details}</p>}
        <OfferMath post={p} products={products} />
        <p className="post-state"><span className="muted small">{t('Poster')}</span> <StageChip post={album ?? p} offers /></p>
        <p className="muted small">{p.createdByName && `${t('Made by')} ${nameOf(p.createdBy, p.createdByName)}`}{p.offerBy && ` · ${t('Approved by')} ${p.offerBy}`}</p>
        {ended && <p className="muted small">{t('Finished')} {ago(p.offerEnded!)}{p.offerEndedBy && ` · ${p.offerEndedBy}`}</p>}
        {ended && p.offerWeb === 'yes' && <p className="muted small">{t(p.webAdd === 'failed' ? 'Not changed on the website' : p.webAdd === 'removed' ? 'Hidden on the website' : p.webAdd === 'soldout' ? 'Out of stock on the website' : 'Being updated on the website')}{p.webAdd === 'failed' && p.webNote ? ` · ${p.webNote}` : ''}</p>}
        {ended && album && stageOf(album) !== 'posted' && <p className="hint">{t('Its design is also in a post together with other designs, and that post still goes out. Cancel that one in the Planner if it should not.')}</p>}
        <div className="actions">
          {allowed('offers.finish') && (ended
            ? <button className="btn" onClick={() => runOffer(p).then(() => showToast(t('Back with the current offers')))}><Icon name="redo" size={18} />{t('Put back')}</button>
            : <button className="btn" onClick={() => finishOffer(p).then(() => showToast(t(isOverUnposted({ ...p, offerEnded: 1 }) && !album && stageOf(p) === 'scheduled' ? 'Offer finished. Its post was not published, so it is off the schedule and out of the Planner.' : 'Offer finished. Find it under Show, Finished.') + (webOn(p) ? ` ${t(p.webAdd === 'live' ? 'It is being marked out of stock on the website.' : 'It is being taken off the website too.')}` : '')))}><Icon name="check" size={18} />{t('Finish offer')}</button>)}
          <button className="btn btn-ghost" onClick={() => onOpen(p.id)}><Icon name={mayEditOffer() ? 'edit' : 'expand'} size={18} />{t(mayEditOffer() ? 'Edit' : 'View')}</button>
        </div>
      </div>
    </article>
  )
}

/** One offer waiting for a decision: its kind, what is in it added up, the competitor prices, who made it, and the decision buttons. */
function OfferCard({ post: p, onOpen, noBefore, products, onApprove }: { post: Post; onOpen: (id: string) => void; noBefore: boolean; products: Product[]; onApprove: (p: Post) => void }) {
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
  // A waiting offer's poster is not shown here (it is for Designer once approved), so only a sent-back one offers Redo.
  const showRedo = rejected && (mayNote(p) || plainBack)
  const redoBox = useRedo(p, (extra = {}) => backend.updatePost(p.id, { ...(rejected ? { offer: '' as const } : {}), feedback: 'Redo', ...extra })
    .then(() => showToast(t(extra.redoAsk ? 'Making the design again with your note' : 'Making the design again'))), { label: 'Redo design', className: 'btn btn-ghost', plainOk: rejected ? plainBack : mayEdit })
  const remove = () => backend.removePost(p.id).then(() => showToast(t('Deleted')))
  // With 'Choose the design when approving offers', Approve asks for the design style and caption layout first.
  const approve = () => (allowed('offers.style') ? onApprove(p) : approveOffer(p))
  const again = () => backend.updatePost(p.id, { offer: '' }).then(() => showToast(t('Sent for approval again')))
  return (
    <article className={`card offer${rejected ? ' card-problem' : ''}`}>
      {/* Offers are decided on their products and price; the poster is for Designer once approved. A design that was
          sent back from Designer shows here with its poster, so its maker sees what to change. */}
      {rejected && Boolean(p.posterUrl) && <div className="card-poster"><Poster post={p} zoom /></div>}
      <div className="card-body">
        {p.offerType && <p><Chip tone="info">{t(offerTypeLabel(p.offerType))}</Chip></p>}
        <h3 dir="auto">{offerTitle(p)}</h3>
        <p className="price offer-price">
          <span dir="ltr"><b>{formatPrice(priceOf(p))} EGP</b>{hasOffer(p) && <> <s>{formatPrice(p.priceBefore)}</s></>}</span> <span className="muted">· {p.style}</span>
        </p>
        {noBefore && <p><Chip tone="bad">{t('No Price before')}</Chip></p>}
        {p.details && <p className="muted small" dir="auto">{p.details}</p>}
        {approved && <p className="post-state"><StageChip post={p} /></p>}
        <OfferMath post={p} products={products} />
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
            {rejected && <HandButton post={p} className="btn btn-ghost" />}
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

type Show = '' | 'offers' | 'current' | 'finished' | 'designs' | 'building' | 'back' | 'skipped'
const SHOWS: { id: Exclude<Show, ''>; label: string; part: Part }[] = [
  { id: 'offers', label: 'Waiting for approval', part: 'offers' }, { id: 'current', label: 'Current offers', part: 'offers' },
  { id: 'back', label: 'Sent back', part: 'offers' }, { id: 'finished', label: 'Finished', part: 'offers' },
  { id: 'designs', label: 'Designs', part: 'designs' }, { id: 'building', label: 'Being built', part: 'designs' }, { id: 'skipped', label: 'Skipped', part: 'designs' },
]
/** Which app this is: Offers (in Shop) or Designer. */
export type Part = 'offers' | 'designs'

/**
 * Two apps on one screen. Offers (in Shop, perm 'offers.page'): offers waiting for a decision, added up and compared
 * with the competitors, offers that were sent back, and every accepted offer until it is finished. Designer: approved offers' posters waiting for approval, posters
 * being built, and skipped ones. Once a design is approved, the post leaves Designer for the Planner.
 */
export function OffersView({ data, onOpen, part = 'designs' }: { data: Data; onOpen: (id: string) => void; part?: Part }) {
  // Each app keeps its own search and filters.
  const k = part === 'offers' ? 'deals' : 'offers'
  const [query, setQuery] = useKept(`${k}.search`, '')
  const [category, setCategory] = useKept(`${k}.category`, '')
  const [show, setShow] = useKept<Show>(`${k}.show`, '')
  const [brand, setBrand] = useKept(`${k}.brand`, '')
  const [type, setType] = useKept<string>('deals.type', '')
  const [state, setState] = useKept('deals.state', '')
  // The offers being approved in the window that asks for their design style and caption layout.
  const [approving, setApproving] = useState<Post[] | null>(null)
  const [mode, setModeState] = useState(savedMode)
  const setMode = (m: 'cards' | 'swipe') => { setModeState(m); saveMode(m) }
  const sees = designer()
  const seesDesigns = part === 'designs' && sees.designs
  const pending = part === 'offers' && seesOffers() ? data.posts.filter((p) => stageOf(p) === 'offer') : []
  // Accepted offers stay listed until someone finishes them, wherever their posters are. Finished ones show only
  // when picked under Show, like skipped posters.
  const currentAll = part === 'offers' && seesOffers() ? data.posts.filter(isCurrentOffer) : []
  const finishedAll = part === 'offers' && seesOffers() ? data.posts.filter(isFinishedOffer) : []
  const designsAll = seesDesigns ? data.posts.filter((p) => stageOf(p) === 'review') : []
  // Skipped posters that do have a poster: the ones worth a second look.
  const skippedAll = seesDesigns ? data.posts.filter((p) => stageOf(p) === 'skipped' && (p.posterUrl || p.kind)) : []
  // Posters still being made (an offer sent to Designer and approved at once, or a design being made again): shown with
  // their 'being built' tile so they do not vanish from Designer until the poster is ready (perm 'designs.building').
  const buildingAll = part === 'designs' && sees.building ? data.posts.filter((p) => !p.kind && stageOf(p) === 'building') : []
  const all = [...pending, ...currentAll, ...designsAll, ...buildingAll, ...skippedAll, ...finishedAll]
  // Shown only when picked under Show.
  const aside = (p: Post) => skippedAll.includes(p) || finishedAll.includes(p)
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
  // Brand and Kind of offer can each hold several choices (data/picks.ts): a post passes when it matches any of them.
  const brandLive = keepPicks(brand, (b) => all.some((p) => brandMap.get(p.id)!.includes(b)))
  const brandOn = brandLive !== ''
  const okBrand = (p: Post) => pickAny(brandLive, (b) => brandMap.get(p.id)!.includes(b))
  const okCategory = categoryTest(all, category)
  // The kind of offer (Offers only): one product, hardware bundle, accessories bundle, full build, gift, other.
  const types = OFFER_TYPES.filter((x) => all.some((p) => p.offerType === x.id))
  const typeLive = part === 'offers' ? keepPicks(type, (k) => types.some((x) => x.id === k)) : ''
  const typeOn = typeLive !== ''
  const okType = (p: Post) => picked(typeLive, p.offerType ?? '')
  // Where each offer's post stands (Offers only, perm 'offers.state'). A design that goes out in a post with others
  // follows that post, like the label on its card.
  const albumOf = (p: Post) => (p.album ? data.posts.find((x) => x.id === p.album) : undefined)
  const mayState = part === 'offers' && allowed('offers.state')
  const stateMap = new Map(mayState ? all.map((p) => [p.id, postStateOf(albumOf(p) ?? p)]) : [])
  const states = POST_STATES.filter((x) => [...stateMap.values()].includes(x.id))
  const stateLive = keepPicks(state, (v) => states.some((x) => x.id === v))
  const okState = (p: Post) => picked(stateLive, stateMap.get(p.id) ?? '')
  const found = all.filter((p) => okCategory(p) && okBrand(p) && okType(p) && okState(p) && matchesOffer(p, query))
  // A price search in the list order shows the closest price first.
  const want = priceQuery(query)
  const sorted = want !== null && order === 'list'
    ? found.slice().sort((a, b) => Math.abs(toNumber(priceOf(a)) - want) - Math.abs(toNumber(priceOf(b)) - want))
    : sortOffers(found, order)
  const inGroup: Record<Exclude<Show, ''>, (p: Post) => boolean> = {
    offers: (p) => stageOf(p) === 'offer' && offerOf(p) === 'waiting',
    current: (p) => currentAll.includes(p),
    finished: (p) => finishedAll.includes(p),
    designs: (p) => designsAll.includes(p),
    building: (p) => buildingAll.includes(p),
    back: (p) => stageOf(p) === 'offer' && offerOf(p) === 'rejected',
    skipped: (p) => skippedAll.includes(p),
  }
  const lists = Object.fromEntries(Object.entries(inGroup).map(([k, f]) => [k, sorted.filter(f)])) as Record<Exclude<Show, ''>, Post[]>
  const totals: Record<Exclude<Show, ''>, number> = {
    offers: pending.filter((p) => offerOf(p) === 'waiting').length, designs: designsAll.length, building: buildingAll.length,
    back: pending.filter((p) => offerOf(p) === 'rejected').length, skipped: skippedAll.length,
    current: currentAll.length, finished: finishedAll.length,
  }
  // A group that just emptied falls back to everything. Skipped posters and finished offers show only under their own chip.
  const active: Show = show && totals[show] ? show : ''
  const listed = active ? lists[active] : sorted.filter((p) => !aside(p))
  const swipe = active === 'designs' && mode === 'swipe'
  // Category numbers follow the Show choice and the search, so they count what picking them would list.
  const inShow = (p: Post) => matchesOffer(p, query) && (active ? inGroup[active](p) : !aside(p))
  const forCategory = all.filter((p) => inShow(p) && okBrand(p) && okType(p) && okState(p))
  const forBrand = all.filter((p) => inShow(p) && okCategory(p) && okType(p) && okState(p))
  const forType = all.filter((p) => inShow(p) && okCategory(p) && okBrand(p) && okState(p))
  const forState = all.filter((p) => inShow(p) && okCategory(p) && okBrand(p) && okType(p))
  // Every brand any of these posts has, A to Z with Other last; each counts what picking it would show.
  const brandNames = [...new Set(all.flatMap((p) => brandMap.get(p.id)!))].sort((a, b) => (a === 'Other' ? 1 : b === 'Other' ? -1 : a.localeCompare(b)))
  const bulk = useBulk(swipe ? [] : listed.map((p) => p.id))
  if (!all.length) return <Empty icon={part === 'offers' ? 'offer' : 'designer'} text={t(part === 'offers' ? 'No offers yet. Press New offer to put one together: it shows here, added up and compared with the competitors. Once approved it stays here as a current offer until it is finished.' : 'Nothing is waiting. Approved offers show up here with their designs.')} />
  const post = (id: string) => listed.find((p) => p.id === id)
  // Only a waiting offer that someone else made can be decided, the same as on its card.
  const open = (id: string) => { const p = post(id); return p && stageOf(p) === 'offer' && offerOf(p) === 'waiting' && !ownOffer(p) ? p : null }
  const design = (id: string) => { const p = post(id); return p && designsAll.includes(p) ? p : null }
  const actions: BulkAction[] = [
    ...((part === 'offers' && allowed('offers.approve')) || seesDesigns ? [
      // Offers: a waiting offer is approved and goes to Designer. Designer: a finished design is approved.
      ...(part === 'offers' && allowed('offers.approve') && allowed('offers.style') ? [
        { label: 'Approve', icon: 'check', tone: 'primary' as const, group: (ids: string[]) => { const ps = ids.map(open).filter((p): p is Post => Boolean(p)); if (ps.length) setApproving(ps); else showToast(t('None of these can be approved here.')) } },
      ] : [{ label: 'Approve', icon: 'check', tone: 'primary' as const, run: (id: string) => { const p = open(id); if (p && allowed('offers.approve')) return approveOffer(p); return design(id) ? backend.updatePost(id, { feedback: 'Done' }) : false } }]),
    ] : []),
    ...(allowed('offers.approve') ? [
      { label: mayChoose() ? 'Send to maker' : 'Send back', run: (id: string) => { const p = post(id); return p && maySendBack(p) && (part === 'designs' || stageOf(p) === 'offer') ? sendToMaker(p) : false } },
    ] : []),
    // Makes a finished design again (Designer only).
    ...(part === 'designs' && mayEditOffer() ? [{ label: 'Redo design', icon: 'redo', run: (id: string) => { const p = post(id); if (p && mayRedo(p)) return askRedo(id); const d = design(id); return d && !d.kind ? askRedo(id) : false } }] : []),
    ...(seesDesigns ? [
      { label: 'Skip', icon: 'skip', run: (id: string) => (design(id) ? backend.updatePost(id, { feedback: 'ignore' }) : false) },
      // Skipped posters show only under their own chip, so this is offered there only.
      ...(active === 'skipped' ? [{ label: 'Back to Designs', icon: 'redo', run: (id: string) => { const p = post(id); return p && skippedAll.includes(p) ? backend.updatePost(id, { feedback: '' }) : false } }] : []),
    ] : []),
    // Asks the engine for fresh competitor prices, like Check again on each card. Sent-back offers have no prices.
    ...(part === 'offers' ? [{ label: 'Check prices again', icon: 'redo', run: (id: string) => { const p = post(id); return p && stageOf(p) === 'offer' && offerOf(p) === 'waiting' ? backend.updatePost(id, { marketAsk: Date.now() }) : false } }] : []),
    ...(part === 'offers' && allowed('offers.finish') && currentAll.length > 0 ? [{ label: 'Finish offer', icon: 'check', run: (id: string) => { const p = post(id); return p && currentAll.includes(p) ? finishOffer(p) : false } }] : []),
    // A current offer is finished, not deleted: deleting would take its poster and post away too.
    // A post on the Facebook schedule is skipped: the engine would refuse to delete it until its schedule is cancelled.
    ...(mayDelete() ? [{ label: 'Delete', icon: 'trash', tone: 'danger' as const, confirm: true, run: (id: string) => { const p = post(id); return p && !onSchedule(p) && !currentAll.includes(p) && !finishedAll.includes(p) ? backend.removePost(id) : false } }] : []),
  ]
  const card = (p: Post) => designsAll.includes(p) ? <ReviewCard post={p} onOpen={onOpen} />
    : buildingAll.includes(p) ? <BuildingCard post={p} onOpen={onOpen} />
    : skippedAll.includes(p) ? <SkippedCard post={p} onOpen={onOpen} />
    : currentAll.includes(p) || finishedAll.includes(p) ? <CurrentOfferCard post={p} album={albumOf(p)} onOpen={onOpen} products={data.products} />
    : <OfferCard post={p} onOpen={onOpen} noBefore={priceIssues(p, data.products).missing} products={data.products} onApprove={(x) => setApproving([x])} />
  const cards = (list: Post[]) => <div className="cards">{list.map((p) => <Pick key={p.id} bulk={bulk} id={p.id} show={actions.length > 0}>{card(p)}</Pick>)}</div>
  const group = (id: Exclude<Show, ''>, title: string) => lists[id].length > 0 && (
    <section>
      <h2 className="group">{t(title)} <span className="group-count">{lists[id].length}</span></h2>
      {cards(lists[id])}
    </section>
  )
  const chips = SHOWS.filter((x) => x.part === part && totals[x.id] > 0)
  // The search and filters are kept between visits, so say plainly when they hide part of the list (the menu number
  // counts everything), with one button that shows it all again.
  const scopeTotal = active ? totals[active] : all.filter((p) => !aside(p)).length
  const narrowed = Boolean(query.trim()) || categoryOn(all, category) || brandOn || typeOn || stateLive !== ''
  const hiddenNote = narrowed && listed.length < scopeTotal && (
    <p className="filter-note" role="status">
      <span>{query.trim() ? tn('Showing %shown of %total: the search "%q" and filters hide the rest.', { shown: listed.length, total: scopeTotal, q: query.trim() }) : tn('Showing %shown of %total: the filters hide the rest.', { shown: listed.length, total: scopeTotal })}</span>
      <button className="link" onClick={() => { setQuery(''); setCategory(''); setBrand(''); setType(''); setState('') }}>{t('Show all')}</button>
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
        {(chips.length > 1 || finishedAll.length > 0) && (
          <FilterPick label={t('Show')} value={active || ''} onChange={(v) => setShow(v as Show)}
            options={[{ value: '', label: t('All'), count: sorted.filter((p) => !aside(p)).length }, ...chips.map((x) => ({ value: x.id, label: t(x.label), count: lists[x.id].length }))]} />
        )}
        {part === 'offers' && types.length > 0 && (
          <FilterPick multi label={t('Kind of offer')} value={typeLive} onChange={setType}
            options={[{ value: '', label: t('All kinds'), count: forType.length }, ...types.map((x) => ({ value: x.id, label: t(x.label), count: forType.filter((p) => p.offerType === x.id).length }))]} />
        )}
        {states.length > 0 && (
          <FilterPick multi label={t('Post state')} value={stateLive} onChange={setState}
            options={[{ value: '', label: t('All states'), count: forState.length }, ...states.map((x) => ({ value: x.id, label: t(x.label), count: forState.filter((p) => stateMap.get(p.id) === x.id).length }))]} />
        )}
        <CategoryPick posts={forCategory} from={all} value={category} onChange={setCategory} />
        {brandNames.length > 1 && (
          <FilterPick multi label={t('Brand')} value={brandLive} onChange={setBrand}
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
          {group('current', 'Current offers')}
          {group('designs', 'Designs to approve')}
          {group('building', 'Being built')}
          {group('back', 'Sent back')}
          {listed.length === 0 && <Empty icon="search" text={t('Nothing matches.')} />}
        </>
      )}
      {!swipe && <BulkBar bulk={bulk} actions={actions} />}
      {approving && <ApproveOfferSheet posts={approving} data={data} onClose={() => setApproving(null)} />}
    </div>
  )
}
