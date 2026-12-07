import { useState } from 'react'
import { buildCaption, commonTitle, duplicatesOf, formatPrice, maxItems, stageOf, toNumber, whenOf } from '../data/logic'
import { allowed, backend, myName } from '../data/store'
import { autoHero, POSTER_SLOTS } from '../data/bundles'
import { slotOf } from '../data/builder'
import type { BuildHero, Data, NewPost, Post, PostBuild, PostItem, Product } from '../data/types'
import { t, tn } from '../i18n'
import { ProductSearch } from './ProductSearch'
import { Sheet } from './Sheet'
import { STORIES_ON, storyByDefault } from './StoryBox'
import { Icon, dayLabel, showToast } from './ui'
import { VersionPicker, type PickedVersion } from './VersionPicker'

/** Start a post: pick 1 to 3 products (or up to 4 versions of one product) by searching the product list, then price, style and time. */
// Text, photo and video posts are made in the Planner (NewCustomPostSheet), by the people who schedule.
// From Prices ("Send to Designer", perm 'prices.designer'): `start` holds the ticked products. With more than one, they
// become one offer each (each with its own prices) or, up to 3, one offer with all of them.
// A PC build ('Send PC builds to Designer') comes with `startBuild`: its parts go on the post, and the person picks
// which part stands in the middle of the poster.
// A bundle ('Send bundles to Designer') comes with `startBundle`: its products are the items, one offer with all of them,
// each with its own photo, name and place on the poster, like a design made by adding the products (up to 4).
export function NewPostSheet({ data, onClose, start, startPrices, startBuild, startBundle }: { data: Data; onClose: () => void; start?: Product[]; startPrices?: { before: string; after: string }; startBuild?: PostBuild; startBundle?: boolean }) {
  const [picked, setPicked] = useState<Product[]>(start ?? [])
  const fromPrices = Boolean(start)
  // One offer for each ticked product, or one offer with them all (only up to 3).
  const [each, setEach] = useState(!startBundle && (start?.length ?? 0) > 1)
  // Each offer's own prices in "one offer each", by product name. Price before starts as the list price.
  const [eachPrice, setEachPrice] = useState<Record<string, { before?: string; after?: string }>>({})
  // Versions of one product (colours, switches...): one name and one price on the poster, up to 4 items.
  const [variants, setVariants] = useState(false)
  const [title, setTitle] = useState('')
  // Versions tapped on the website photos of the first picked product. When there are any, they are the post's items.
  const [versions, setVersions] = useState<PickedVersion[]>([])
  // A bundle may fill all 4 places on the poster.
  const max = startBundle ? maxItems(true) : maxItems(variants)
  // A bundle sent from Prices starts with its Before (the parts alone) and After (its own price).
  const [priceAfter, setPriceAfter] = useState(startPrices?.after ?? '')
  const [priceBefore, setPriceBefore] = useState(startPrices?.before ?? '')
  const [style, setStyle] = useState(data.styles.includes('Static Dark') ? 'Static Dark' : (data.styles[0] ?? 'Static Dark'))
  const [captionStyle, setCaptionStyle] = useState('')
  const [details, setDetails] = useState('')
  const [postDate, setPostDate] = useState('')
  const [postTime, setPostTime] = useState('')
  const [story, setStory] = useState(() => allowed('schedule') && storyByDefault())
  const [error, setError] = useState('')
  const [hero, setHero] = useState<BuildHero>(startBuild?.hero ?? '')
  const build: PostBuild | undefined = startBuild ? { parts: startBuild.parts, hero } : undefined

  /** The list price follows the picked products until the person types their own. */
  // Versions: the poster shows one price, the highest of them (same rule as the engine).
  const fromPhotos = variants && versions.length > 0 && picked.length > 0
  const autoBefore = fromPhotos ? toNumber(picked[0].price) : variants ? Math.max(0, ...picked.map((p) => toNumber(p.price))) : picked.reduce((sum, p) => sum + toNumber(p.price), 0)
  const before = priceBefore || (autoBefore ? String(autoBefore) : '')
  function add(p: Product) {
    if (picked.length >= max) return
    setPicked([...picked, p])
    setError('')
  }
  // From photos: every version keeps the price list name (so the price check finds it), its own photo and its version name.
  const items: PostItem[] = fromPhotos
    ? versions.map((v) => ({ category: picked[0].category, name: picked[0].name, manualPhoto: v.src, nextPhoto: false, ...(v.label.trim() ? { label: v.label.trim() } : {}) }))
    : picked.map((p): PostItem => ({ category: p.category, name: p.name, manualPhoto: '', nextPhoto: false }))
  const draft: NewPost = {
    items,
    ...(variants ? { variants: true, title: title.trim() || (fromPhotos ? picked[0].name : commonTitle(picked.map((p) => p.name))) } : {}),
    company: [...new Set((fromPhotos ? picked.slice(0, 1) : picked).map((p) => p.company).filter(Boolean))].join(' + '),
    priceBefore: before, priceAfter, style, details, captionStyle, postDate, postTime,
    ...(build ? { build } : {}),
    ...(STORIES_ON && story ? { story: 'fb+ig' as const } : {}),
  }
  // Posts that already use these products, so the same offer is not made twice by accident.
  const dup = duplicatesOf(picked.map((p) => p.name), data.posts)
  const stateOf = (p: Post) => {
    const stage = stageOf(p)
    const when = whenOf(p)
    if (stage === 'posted') return `${t('Published')}${when ? ` ${dayLabel(when.date)}` : ''}`
    if (stage === 'scheduled') return when ? `${t('Scheduled')} ${dayLabel(when.date)}` : t('Approved')
    return t(stage === 'review' ? 'To review' : stage === 'fix' ? 'Needs fixing' : stage === 'skipped' ? 'Skipped' : 'Being built')
  }
  const eachOn = each && picked.length > 1
  const eachDraft = (p: Product): NewPost => ({
    items: [{ category: p.category, name: p.name, manualPhoto: '', nextPhoto: false }],
    company: p.company,
    priceBefore: eachPrice[p.name]?.before ?? (toNumber(p.price) ? String(toNumber(p.price)) : ''),
    priceAfter: eachPrice[p.name]?.after ?? '',
    style, details, captionStyle, postDate: '', postTime: '',
    ...(STORIES_ON && story ? { story: 'fb+ig' as const } : {}),
  })
  const setEachField = (name: string, field: 'before' | 'after', value: string) => setEachPrice({ ...eachPrice, [name]: { ...eachPrice[name], [field]: value } })
  const [busy, setBusy] = useState(false)
  // Someone who approves designs and sends from Prices skips the offer approval: their offer is approved at once and
  // goes straight to its design, which they approve and schedule (the database checks the same two permissions).
  const selfApprove = fromPrices && allowed('designs.approve') && (allowed('prices.designer') || allowed('prices.bundles.send') || allowed('prices.builds.send'))
  async function send(post: NewPost) {
    const id = await backend.addPost(post)
    if (selfApprove) await backend.updatePost(id, { offer: 'Approved', offerBy: myName(), offerNote: '' })
  }
  async function create() {
    if (!picked.length) return setError(t('Pick at least one product.'))
    if (eachOn) {
      setBusy(true)
      let made = 0
      try {
        // One after the other, so the engine gets them in the order they were ticked.
        for (const p of picked) { await send(eachDraft(p)); made++ }
        showToast(tn(selfApprove ? '%n offers sent to Designer. Their designs wait under Designs.' : '%n offers sent to Designer', { n: made }))
        onClose()
      } catch {
        showToast(made ? tn('%n offers sent to Designer', { n: made }) + ` · ${t('not done')}: ${picked.length - made}` : t('Could not save. Check the connection.'))
        setBusy(false)
      }
      return
    }
    if (variants && items.length < 2) return setError(t(picked.length === 1 ? 'Tap at least 2 versions on the website photos.' : 'Pick at least 2 versions.'))
    if (picked.length > max) return setError(t(startBundle ? 'Up to 4 products on one poster. Remove some.' : 'Up to 3 products. Tick "Versions of one product" for 4.'))
    await send(draft)
    showToast(t(selfApprove ? 'Offer sent to Designer. Its design waits under Designs.' : fromPrices ? 'Offer sent to Designer' : 'Post created'))
    onClose()
  }
  const createLabel = eachOn ? tn('Send %n offers', { n: picked.length }) : fromPrices ? t(dup.same.length ? 'Send anyway' : 'Send to Designer') : t(dup.same.length ? 'Create anyway' : 'Create offer')

  return (
    <Sheet title={t(fromPrices ? 'Send to Designer' : 'New design')} onClose={onClose} footer={<button className="btn btn-primary" disabled={busy} onClick={create}><Icon name={fromPrices ? 'designer' : 'plus'} size={18} />{createLabel}</button>}>
      <div className="form narrow">
        {fromPrices && !startBundle && picked.length > 1 && (
          <div className="send-mode">
            <div className="seg" role="group" aria-label={t('How to send them')}>
              <button className={each ? 'on' : ''} aria-pressed={each} onClick={() => { setEach(true); setError('') }}>{t('One offer for each')}</button>
              <button className={!each ? 'on' : ''} aria-pressed={!each} disabled={picked.length > maxItems(true)} title={picked.length > maxItems(true) ? t('Up to 4 products in one offer') : undefined} onClick={() => { setEach(false); setError('') }}>{t('One offer with all')}</button>
            </div>
            <p className="hint">{t(each ? 'Every product gets its own offer and design.' : 'All of them on one poster, with one price.')}</p>
          </div>
        )}
        {eachOn ? (
          <div className="each-list">
            {picked.map((p) => {
              const d = eachDraft(p)
              const had = duplicatesOf([p.name], data.posts).same.length > 0
              return (
                <div key={p.name} className="each-row">
                  <div className="each-name">
                    <span dir="auto">{p.name}</span>
                    {had && <span className="muted small"><Icon name="fix" size={14} /> {t('Already has a post')}</span>}
                    <button className="icon-btn" onClick={() => setPicked(picked.filter((x) => x !== p))} aria-label={t('Delete')}><Icon name="close" size={16} /></button>
                  </div>
                  <div className="two">
                    <label><span>{t('Price before')}</span><input inputMode="numeric" dir="ltr" value={d.priceBefore} onChange={(e) => setEachField(p.name, 'before', e.target.value)} /></label>
                    <label><span>{t('Offer price (optional)')}</span><input inputMode="numeric" dir="ltr" value={d.priceAfter} onChange={(e) => setEachField(p.name, 'after', e.target.value)} /></label>
                  </div>
                </div>
              )
            })}
          </div>
        ) : <>
        <label>
          <span>{t('Products')}</span>
          {picked.length > 0 && (
            <div className="picked">
              {picked.map((p) => (
                <span key={p.name} className="pick" dir="auto">
                  {p.name}
                  {!build && <button onClick={() => { setPicked(picked.filter((x) => x !== p)); if (p === picked[0]) setVersions([]) }} aria-label={t('Delete')}><Icon name="close" size={14} /></button>}
                </span>
              ))}
            </div>
          )}
          {picked.length < max && !fromPhotos && !build && <ProductSearch products={data.products} skip={picked.map((p) => p.name)} onPick={add} autoFocus />}
        </label>
        {build ? <BuildParts build={build} onHero={setHero} /> : <>
        <p className="hint">{error ? <b className="bad">{error}</b> : t(startBundle ? 'Every product of the bundle is its own item on the poster, with its own photo. Up to 4.' : variants ? 'Pick the product, then tap its versions on the website photos. Or add up to 4 products from the list.' : 'Add up to 3 products.')}</p>
        {!startBundle && <label className="check">
          <input type="checkbox" checked={variants} onChange={(e) => { setVariants(e.target.checked); setError('') }} />
          <span>{t('Versions of one product (colours, switches…): one name and one price, up to 4')}</span>
        </label>}
        </>}
        {variants && picked.length > 0 && (picked.length === 1 || fromPhotos) && (
          <VersionPicker product={picked[0].name} max={max} value={versions} onChange={(v) => { setVersions(v); setError('') }} />
        )}
        {variants && (
          <label><span>{t('Name on the poster')}</span><input dir="auto" value={title} placeholder={(fromPhotos ? picked[0].name : commonTitle(picked.map((p) => p.name))) || t('Product name')} onChange={(e) => setTitle(e.target.value)} /></label>
        )}
        {(dup.same.length > 0 || dup.partly.length > 0) && (
          <div className={dup.same.length ? 'alert' : 'alert alert-info'}>
            <b><Icon name="fix" size={18} />{t(dup.same.length ? (picked.length > 1 ? 'You already made this bundle.' : 'You already made a post for this item.') : 'Some of these items are already in other posts.')}</b>
            <ul className="dup-list">
              {[...dup.same, ...dup.partly].slice(0, 5).map((p) => (
                <li key={p.id} dir="auto">{p.items.map((i) => i.name).join(' + ')} <span className="muted">· {formatPrice(p.priceAfter || p.priceBefore)} EGP · {stateOf(p)}</span></li>
              ))}
            </ul>
          </div>
        )}
        <div className="two">
          <label><span>{t('Price before')}</span><input inputMode="numeric" dir="ltr" value={before} onChange={(e) => setPriceBefore(e.target.value)} /></label>
          <label><span>{t('Offer price (optional)')}</span><input inputMode="numeric" dir="ltr" value={priceAfter} onChange={(e) => setPriceAfter(e.target.value)} /></label>
        </div>
        </>}
        <div className="two">
          <label><span>{t('Style')}</span>
            <select value={style} onChange={(e) => setStyle(e.target.value)}>{data.styles.map((s) => <option key={s}>{s}</option>)}</select>
          </label>
          <label><span>{t('Caption style')}</span>
            <select value={captionStyle} onChange={(e) => setCaptionStyle(e.target.value)}>
              <option value="">Default</option>
              {data.templates.filter((x) => x.name.toLowerCase() !== 'default').map((x) => <option key={x.name}>{x.name}</option>)}
            </select>
          </label>
        </div>
        <label><span>{t('Details')}</span><input dir="auto" value={details} onChange={(e) => setDetails(e.target.value)} /></label>
        {!eachOn && <>
        <div className="two">
          <label><span>{t('Date')}</span><input type="date" value={postDate} onChange={(e) => setPostDate(e.target.value)} /></label>
          <label><span>{t('Time')}</span><input type="time" value={postTime} onChange={(e) => setPostTime(e.target.value)} /></label>
        </div>
        <p className="hint">{t('A post goes out only when it has a date and a time. You can also set them in the Planner.')}</p>
        </>}
        {STORIES_ON && allowed('schedule') && (
          <label className="check">
            <input type="checkbox" checked={story} onChange={(e) => setStory(e.target.checked)} />
            <span>{t('Also post as a story')} (Facebook + Instagram)</span>
          </label>
        )}
        {picked.length > 0 && (
          <label>
            <span>{t('Caption preview')}</span>
            <pre className="caption-preview" dir="auto">{buildCaption(eachOn ? eachDraft(picked[0]) : draft, data.templates)}</pre>
          </label>
        )}
      </div>
    </Sheet>
  )
}

/** A PC build's parts and the part that stands in the middle of its poster. Parts with a photo are marked. */
function BuildParts({ build, onHero }: { build: PostBuild; onHero: (h: BuildHero) => void }) {
  const has = (k: string) => build.parts.some((p) => p.slot === k)
  const auto = autoHero(build.parts)
  const label = (k: string) => t(slotOf(k).label)
  return (
    <>
      <div className="build-parts">
        <span className="muted small">{t('On the poster')}</span>
        <ul>
          {build.parts.map((p, i) => (
            <li key={i} dir="auto">
              <Icon name={(POSTER_SLOTS as readonly string[]).includes(p.slot) ? 'image' : 'text'} size={14} />
              <b>{label(p.slot)}</b> {p.qty > 1 ? `${p.qty}x ` : ''}{p.name}
            </li>
          ))}
        </ul>
        <p className="hint">{t('Parts with a photo stand around the part in the middle. All parts are in the spec list on the poster.')}</p>
      </div>
      <label><span>{t('In the middle of the poster')}</span>
        <select value={build.hero} onChange={(e) => onHero(e.target.value as BuildHero)}>
          <option value="">{auto ? `${t('Automatic')} (${label(auto)})` : t('Automatic')}</option>
          {(['case', 'mb', 'gpu'] as const).filter(has).map((k) => <option key={k} value={k}>{label(k)}</option>)}
        </select>
      </label>
    </>
  )
}
