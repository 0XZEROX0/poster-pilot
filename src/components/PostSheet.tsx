import { lazy, Suspense, useState } from 'react'
import { commentUndecided } from '../data/commentLink'
import { buildCaption, cairoNow, canCancelSchedule, commentLinkOk, commentPatch, formatPrice, itemName, listPriceOf, maxItems, mayHaveButton, nextFreeSlot, isBusy, isCurrentOffer, isFinishedOffer, isOverUnposted, placesOf, postsFromApp, priceIssues, stageOf, titleOf, waitsInApp, webOn, whenOf } from '../data/logic'
import { autoPosterName, cleanPosterNames, isMonitor, posterNameOf, setPosterName } from '../data/posterNames'
import { changesPoster, followPost, same } from '../data/postEdits'
import { allowed, backend, isOwner, myId, myName, ownOffer } from '../data/store'
import type { Data, ItemLayer, Post, PostBuildPart, PostItem, PostPlaces, Product } from '../data/types'
import { t, tn } from '../i18n'
import { customProblem, MediaPicker, PlacesPicker } from './CustomPost'
import { problemText } from './FixView'
import { PostHistory } from './History'
import { ResultsBox } from './Results'
import { NamePhotoPicker, PhotoPicker } from './PhotoPicker'
import { POSTER_SLOTS, posterParts } from '../data/bundles'
import { slotOf } from '../data/builder'
import { Poster } from './Poster'
import { ProductSearch } from './ProductSearch'
import { ignorePrice, mayIgnorePrice, unignorePrice } from './PriceCheck'
import { StageChip } from './PostRow'
import { STORIES_ON, StoryBox } from './StoryBox'
import { Sheet } from './Sheet'
import { WebsiteBox } from './WebsiteBox'
import { photosOf } from '../data/together'
import { FirstCommentBox, PhotoCommentsBox } from './FirstCommentBox'
import { WhatsAppBox } from './WhatsAppBox'
import { Icon, showToast } from './ui'
import { mayNote, RedoNoteResult, useRedo } from './RedoNote'
import { HandButton } from './HandEditor'

// The story editor (and its drawing library) loads only when it is opened.
const StoryEditor = lazy(() => import('./StoryEditor'))

/** One post in full: its poster, every field that can be changed, and the actions for its stage. */
export function PostSheet({ post, data, onClose }: { post: Post; data: Data; onClose: () => void }) {
  const [draft, setDraft] = useState(post)
  // The post as the draft last saw it. When it changes while this window is open, the fields not touched here follow it.
  const [base, setBase] = useState(post)
  if (post !== base) {
    setBase(post)
    setDraft((d) => followPost(d, base, post))
  }
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [confirmPost, setConfirmPost] = useState(false)
  const [confirmTakeDown, setConfirmTakeDown] = useState(false)
  const [typed, setTyped] = useState('')
  const [busy, setBusy] = useState(false)
  const [designing, setDesigning] = useState(false)
  // The offer editor: which item is being swapped for another product (-1: none), and whether a product is being added.
  const [swapping, setSwapping] = useState(-1)
  const [adding, setAdding] = useState(false)
  // A PC build in the editor: which part is being swapped ('' none), and which empty part kind a product is being added to.
  const [swappingPart, setSwappingPart] = useState('')
  const [addingPart, setAddingPart] = useState('')
  // Price before follows the products until the person types their own.
  const [ownBefore, setOwnBefore] = useState(false)
  const stage = stageOf(post)
  // A text, photo or video post: no poster, no prices; its caption, files and places are edited here.
  const custom = post.kind
  const posted = stage === 'posted'
  const problem = problemText(post)
  // Only a post that Facebook does not hold yet can be deleted from here.
  const onFacebook = /^scheduled/i.test(post.fbStatus) || post.fbPostId !== ''
  const locked = !posted && (/^scheduled/i.test(post.fbStatus) || post.fbPostId !== '')
  const set = (patch: Partial<Post>) => setDraft((d) => ({ ...d, ...patch }))
  const setItem = (i: number, patch: Partial<Post['items'][number]>) => set({ items: draft.items.map((it, k) => (k === i ? { ...it, ...patch } : it)) })
  /**
   * A new list of products for the offer. Each item gets its place again (1, 2, 3...), so the poster shows them in this
   * order, and Price before is worked out from the price list the same way the engine does (unless the person typed one).
   */
  function setItems(items: PostItem[], keepPrice = false) {
    const next = items.map((it, i) => ({ ...it, slot: i + 1 }))
    const unchanged = same(next.map(({ category, name }) => [category, name]), post.items.map(({ category, name }) => [category, name]))
    const auto = unchanged ? post.priceBefore : listPriceOf(next, data.products, post.variants).priceBefore
    setDraft((d) => ({ ...d, items: unchanged ? post.items : next, ...(ownBefore || keepPrice ? {} : { priceBefore: auto }) }))
    setSwapping(-1)
    setAdding(false)
  }
  // A product from the list in place of item i: its photo choices start again; a version name is kept only for the same product.
  const fresh = (p: Product, old?: PostItem): PostItem => ({ category: p.category, name: p.name, manualPhoto: '', nextPhoto: false, ...(old?.label !== undefined && old.name === p.name ? { label: old.label } : {}) })
  // The same product under its price list name (it was renamed in the list): photo, version name, place and a price already there are kept.
  const relink = (i: number, p: Product) => setItems(draft.items.map((it, k) => {
    if (k !== i) return it
    const { photoMissing: _gone, ...rest } = it
    return { ...rest, category: p.category, name: p.name }
  }), /[1-9]/.test(draft.priceBefore))
  const swapItem = (i: number, p: Product) => setItems(draft.items.map((it, k) => (k === i ? fresh(p, it) : it)))
  const removeItem = (i: number) => setItems(draft.items.filter((_, k) => k !== i))
  const addItem = (p: Product) => setItems([...draft.items, fresh(p)])

  /** Only the fields the person changed, so nothing else is touched. */
  function changes(): Partial<Post> {
    const out: Partial<Post> = {}
    for (const key of ['priceBefore', 'priceAfter', 'style', 'details', 'postDate', 'postTime', 'caption', 'captionStyle'] as const) if (draft[key] !== post[key]) out[key] = draft[key]
    if (!same(draft.items, post.items)) out.items = draft.items
    // A new date or time replaces a "Post now" the engine has not carried out yet.
    if (post.postNow && ('postDate' in out || 'postTime' in out)) out.postNow = ''
    if (post.variants && (draft.title ?? '') !== (post.title ?? '')) out.title = draft.title ?? ''
    // PC build: the photo links chosen by hand for its parts (empty ones are left out).
    // PC build: its parts, changed in Fix (or by someone who approves).
    if (post.build && draft.build && !same(draft.build, post.build)) out.build = draft.build
    if (post.build && JSON.stringify(cleanPartPhotos(draft.partPhotos)) !== JSON.stringify(cleanPartPhotos(post.partPhotos))) out.partPhotos = cleanPartPhotos(draft.partPhotos)
    // Names typed for the poster: only those that differ from the automatic name, for products still in the post.
    if (!same(cleanPosterNames(draft), cleanPosterNames(post))) out.posterNames = cleanPosterNames(draft)
    if (custom && !same(draft.media ?? [], post.media ?? [])) out.media = draft.media ?? []
    if (custom && (draft.places ?? 'fb+ig') !== (post.places ?? 'fb+ig')) out.places = draft.places ?? 'fb+ig'
    // The story choice: where it goes and how long after the post.
    if ((draft.story ?? '') !== (post.story ?? '')) out.story = draft.story ?? ''
    if ((draft.storyDelay ?? '') !== (post.storyDelay ?? '')) out.storyDelay = draft.storyDelay ?? ''
    // "Also add to the website" turned on or off.
    if (webOn(draft) !== webOn(post)) out.webAdd = draft.webAdd ?? ''
    // The name of a PC build or bundle there.
    if (webOn(draft) && (draft.webName ?? '').trim() !== (post.webName ?? '')) out.webName = (draft.webName ?? '').trim()
    // The website categories chosen by hand.
    if (webOn(draft) && !same(draft.webCats ?? [], post.webCats ?? [])) out.webCats = draft.webCats ?? []
    // The WhatsApp button on Facebook turned on or off.
    if ((draft.waButton ?? '') !== (post.waButton ?? '')) out.waButton = draft.waButton ?? ''
    // "Website link in the first comment" set, changed or taken away.
    // Turned off before anyone set it: '' keeps the default comment from being added.
    if (draft.firstComment === '' && post.firstComment === undefined) out.firstComment = ''
    Object.assign(out, commentPatch(post, draft.firstComment ?? '', !!draft.commentIg, draft.commentBefore ?? '', draft.commentAfter ?? '', mayPhotoComments ? draft.photoComments ?? [] : undefined))
    return out
  }
  async function save(extra: Partial<Post>, message: string) {
    const patch = { ...changes(), ...extra }
    if (custom) {
      const missing = customProblem(custom, draft.caption, draft.media ?? [])
      if (missing) return showToast(t(missing))
    }
    if (patch.firstComment && !commentLinkOk(patch.firstComment)) return showToast(t('Paste a full web link that starts with https://'))
    if (patch.photoComments?.some((c) => !commentLinkOk(c.link))) return showToast(t('Paste a full web link that starts with https://'))
    // A new price or style means a new poster, as in the sheet; a new caption never does. A waiting offer gets its design made again too, once
    // it has one (or one is being made); before that, the first design is made with the new details anyway.
    const hasDesign = stage !== 'offer' || Boolean(post.posterUrl) || isBusy(post)
    if (!extra.feedback && !posted && hasDesign && changesPoster(patch)) patch.feedback = 'Redo'
    if (Object.keys(patch).length) await backend.updatePost(post.id, patch)
    showToast(t(message))
    onClose()
  }
  /**
   * "Post now": after the person confirms, the engine publishes the post on Facebook and Instagram at once instead of
   * scheduling it. The time sent is the moment of the press; the engine replaces it with the minute it really went out.
   * Only unsaved-free, approved posts that Facebook does not hold yet can be posted this way (the button is hidden otherwise).
   */
  async function postNow() {
    setBusy(true)
    try {
      const now = cairoNow()
      await backend.updatePost(post.id, { postNow: 'yes', postDate: now.date, postTime: now.time })
      showToast(t('Posting now on Facebook and Instagram'))
      onClose()
    } catch {
      showToast(t('Could not ask for Post now. Try again.'))
      setBusy(false)
    }
  }
  /**
   * "Delete from Facebook and Instagram": after the person types the confirm word, the engine deletes the published
   * Page post and the Instagram post. The post itself stays in the app, marked as removed.
   */
  async function takeDown() {
    setBusy(true)
    try {
      await backend.updatePost(post.id, { takeDown: 'asked', takeDownAt: Date.now(), takeDownBy: myName() })
      showToast(t('Being removed from Facebook and Instagram'))
      setConfirmTakeDown(false)
      setTyped('')
    } catch {
      showToast(t('Could not ask for the delete. Try again.'))
    } finally {
      setBusy(false)
    }
  }
  /** A story that failed: the same choice is sent again, and the engine tries the places that did not get it. */
  async function retryStory() {
    await backend.updatePost(post.id, { story: post.story ?? '', storyDelay: post.storyDelay ?? '' })
    showToast(t('The story will be tried again'))
  }
  /** The website product could not be made: ask again (the engine tries once more). */
  async function retryWeb() {
    await backend.updatePost(post.id, { webAdd: 'asked' })
    showToast(t('It will be tried again'))
  }
  /** The first comment could not be posted: ask again (the engine tries once more). */
  async function retryComment() {
    await backend.updatePost(post.id, { commentState: 'asked', commentDue: 0 })
    showToast(t('It will be tried again'))
  }
  async function remove() {
    await backend.removePost(post.id)
    showToast(t('Deleted'))
    onClose()
  }
  /**
   * The website photo marked in the picker becomes the item's photo link in the editor ('' puts the saved choice back).
   * Nothing is sent yet: photos are chosen item by item, and Save makes the poster again once with all of them.
   */
  function choosePhoto(i: number, src: string) {
    const saved = post.items[i]
    setItem(i, src ? { manualPhoto: src, nextPhoto: false } : { manualPhoto: saved?.manualPhoto ?? '', nextPhoto: saved?.nextPhoto ?? false })
  }
  const setPartPhoto = (slot: string, link: string) => set({ partPhotos: { ...(draft.partPhotos ?? {}), [slot]: link } })
  // PC build: the parts that get a photo on its poster. The build itself is the only item and gets no photo.
  // A part that was changed in the editor shows its new product; the poster keeps the saved ones until Save.
  const isBuild = posterParts(post.build).length > 0
  const parts = isBuild ? posterParts(draft.build) : []
  const savedPart = (p: PostBuildPart) => post.build?.parts.some((x) => x.slot === p.slot && x.name === p.name) ?? false
  const setParts = (next: PostBuildPart[]) => { set({ build: { hero: draft.build?.hero ?? '', parts: next } }); setSwappingPart(''); setAddingPart('') }
  // Another product for a part kind: a photo picked by hand for the old product no longer fits, so it is cleared.
  const swapPart = (slot: string, p: Product) => {
    setParts((draft.build?.parts ?? []).map((x) => (x.slot === slot ? { slot, name: p.name, qty: x.qty || 1 } : x)))
    if (mayPartPhotos && draft.partPhotos?.[slot]) setPartPhoto(slot, '')
  }
  const removePart = (slot: string) => {
    setParts((draft.build?.parts ?? []).filter((x) => x.slot !== slot))
    if (mayPartPhotos && draft.partPhotos?.[slot]) setPartPhoto(slot, '')
  }
  const addPart = (slot: string, p: Product) => setParts([...(draft.build?.parts ?? []), { slot, name: p.name, qty: 1 }])
  // Part kinds the poster can show that this build does not have yet.
  const freeSlots = POSTER_SLOTS.filter((k) => !parts.some((x) => x.slot === k))
  const mayPartPhotos = allowed('builds.photos')
  const mayNames = allowed('posters.names')
  // Photos are chosen part by part first; the poster is made again only once, with all of them, when Save is pressed.
  const partsChanged = JSON.stringify(cleanPartPhotos(draft.partPhotos)) !== JSON.stringify(cleanPartPhotos(post.partPhotos))
  // The same for the products of an offer: a photo link that is not the saved one of that product.
  const newPhoto = (i: number) => {
    const it = draft.items[i], was = post.items[i]
    return it.manualPhoto && !(was?.name === it.name && was.category === it.category && was.manualPhoto === it.manualPhoto) ? it.manualPhoto : ''
  }
  const photosChanged = !isBuild && draft.items.some((_, i) => newPhoto(i) !== '')
  const newPartPhoto = (slot: string) => { const link = draft.partPhotos?.[slot] ?? ''; return link !== (post.partPhotos?.[slot] ?? '') ? link : '' }
  // Photos wait for Save: approving now would approve the old poster, so Save takes the place of Approve.
  const photosWait = partsChanged || photosChanged
  const useNextSlot = () => {
    const slot = nextFreeSlot(data.posts.filter((p) => p.id !== post.id))
    set({ postDate: slot.date, postTime: slot.time })
  }
  const when = whenOf(post)
  const mayReview = allowed('designs.approve')
  // The post of an offer finished before it went out is not planned: the offer is put back first.
  const over = isOverUnposted(post)
  const mayPlan = allowed('schedule') && !over
  // "Website link in the first comment": its own permission, with Schedule. Only for a post that goes to Facebook.
  const mayComment = mayPlan && allowed('schedule.comment')
  // An album (designs posted together): a comment on each photo of the Facebook album, its own permission.
  const isAlbum = (post.albumOf?.length ?? 0) > 1
  const mayPhotoComments = isAlbum && mayComment && allowed('comment.photos')
  const toFacebook = !custom || placesOf(post).includes('fb')
  // Management ('Manage all offers') may edit and delete any offer at any stage before it is posted.
  const mayManage = allowed('offers.manage')
  const mayEdit = allowed('offers.create') || allowed('fix') || mayReview || mayManage || (!!custom && mayPlan)
  const dirty = Object.keys(changes()).length > 0
  // Redo, with an optional note for Claude (Redo with instructions). On a sent-back offer it also sends it in again;
  // without a note that is only for its maker or the owner, the same as Send again.
  const sentBack = post.offer === 'Rejected'
  const redo = useRedo(post, (extra = {}) => save({ ...(sentBack ? { offer: '' as const } : {}), feedback: 'Redo', ...extra }, extra.redoAsk ? 'Making the design again with your note' : 'Sent for redo'),
    { plainOk: !sentBack || isOwner() || post.createdBy === myId() })
  // Changing which products are in the offer: the maker (or anyone who may make offers) while it waits for approval;
  // after approval only someone who may approve offers or posters, or management, so an approved offer is not changed behind their back.
  // On the Fix page it is its own permission ('Change products in Fix'), so a role that fixes problems can be given it alone.
  const mayChangeItems = !posted && !custom && (stage === 'offer' ? mayEdit : stage === 'fix' ? allowed('fix.items') : allowed('offers.approve') || mayReview || mayManage)
  const buildChanged = isBuild && !same(draft.build, post.build)
  const itemsChanged = buildChanged || JSON.stringify(draft.items.map((it) => [it.category, it.name])) !== JSON.stringify(post.items.map((it) => [it.category, it.name]))
  const layersChanged = JSON.stringify(draft.items.map((it) => it.layer ?? '')) !== JSON.stringify(post.items.map((it) => it.layer ?? ''))
  const priceChanged = draft.priceBefore !== post.priceBefore || draft.priceAfter !== post.priceAfter
  // Items the price list cannot price, worked out on the unsaved changes so the warning goes away once fixed.
  const prices = priceIssues({ ...post, items: draft.items, priceBefore: draft.priceBefore }, data.products)
  const listBefore = listPriceOf(draft.items, data.products, post.variants).priceBefore
  // Post now: an approved post with its poster, not on Facebook yet, no unsaved changes, not already asked for.
  const mayPostNow = mayPlan && stage === 'scheduled' && post.feedback === 'Done' && !onFacebook && post.postNow !== 'yes' && (custom ? !/^posting/i.test(post.igStatus) : !!post.posterUrl) && !dirty
  const where = custom ? placesOf(draft).map((w) => (w === 'fb' ? 'Facebook' : 'Instagram')).join(t(' and ')) : t('Facebook and Instagram')
  // Delete from Facebook and Instagram: a published post, not asked for already (a failed try can be asked again).
  const removing = post.takeDown === 'asked' || post.takeDown === 'working'
  const removed = post.takeDown === 'done'
  // The engine finds the post by its Facebook post; a post that went to Instagram only is not taken down from here.
  const mayTakeDown = posted && allowed('social.delete') && !removing && !removed && post.fbStatus.trim() === 'Published'
  const confirmWord = /^(delete|حذف)$/i.test(typed.trim())
  // Back with the approved posts after a delete, but Instagram could not remove its post.
  const stillOnIg = /still on Instagram/i.test(post.takeDownNote ?? '') && /^(published|posted)/i.test(post.igStatus.trim())

  const mayCancel = allowed('schedule') && canCancelSchedule(post)
  const cancelButton = <button className="btn" onClick={() => save({ feedback: 'Cancel' }, 'Schedule cancelled. The post stays approved.')}>{t('Cancel schedule')}</button>

  const footer = redo.form ? redo.form : posted ? (
    <>
      {dirty && <button className="btn btn-primary" onClick={() => save({}, 'Saved')}>{t('Save')}</button>}
      {post.fbPostId && !removed && <a className={dirty ? 'btn' : 'btn btn-primary'} href={`https://www.facebook.com/${post.fbPostId}`} target="_blank" rel="noreferrer"><Icon name="link" size={18} />{t('Open on Facebook')}</a>}
    </>
  ) : (
    <>
      {stage === 'offer' ? (
        <>
          {mayEdit && <button className="btn btn-primary" disabled={!dirty} onClick={() => save({}, 'Saved')}>{t('Save')}</button>}
          {post.offer !== 'Rejected' && allowed('offers.approve') && !ownOffer(post) && (
            <button className="btn" onClick={() => save({ offer: 'Approved', offerBy: myName(), offerNote: '' }, 'Offer approved. The poster is being made.')}><Icon name="check" size={18} />{t('Approve offer')}</button>
          )}
          {post.offer === 'Rejected' && (isOwner() || post.createdBy === myId()) && (
            <button className="btn" onClick={() => save({ offer: '' }, 'Sent for approval again')}><Icon name="redo" size={18} />{t('Send again')}</button>
          )}
          {sentBack && !custom && mayNote(post) && redo.button}
          {sentBack && !custom && <HandButton post={post} />}
          {mayCancel && onFacebook && cancelButton}
        </>
      ) : stage === 'fix' || stage === 'building' ? (
        <>
          {mayEdit && !custom && <button className="btn btn-primary" onClick={() => save({ feedback: 'Redo' }, 'Sent for redo')}><Icon name="redo" size={18} />{t('Retry')}</button>}
          {/* The engine clears the error when the post is approved again, and tries once more. */}
          {custom && (mayReview || mayPlan) && <button className="btn btn-primary" onClick={() => save({ feedback: 'Done' }, 'It will be tried again')}><Icon name="redo" size={18} />{t('Try again')}</button>}
          {dirty && <button className="btn" onClick={() => save({}, 'Saved')}>{t('Save')}</button>}
          {mayCancel && cancelButton}
        </>
      ) : stage === 'scheduled' && confirmPost ? (
        <div className="confirm-post" role="alertdialog" aria-labelledby="confirm-post-q">
          <p id="confirm-post-q"><b>{custom ? `${t('Publish now on')} ${where}?` : t('Publish to Facebook and Instagram now?')}</b><br /><span className="muted small">{t('It goes out within a minute and cannot be taken back from here.')}{STORIES_ON && post.story ? ` ${t('Its story goes out too.')}` : ''}</span></p>
          <div className="confirm-post-actions">
            <button className="btn btn-primary" disabled={busy} onClick={postNow}><Icon name="send" size={18} />{t('Yes, post now')}</button>
            <button className="btn btn-ghost" disabled={busy} onClick={() => setConfirmPost(false)}>{t('Cancel')}</button>
          </div>
        </div>
      ) : stage === 'scheduled' ? (
        <>
          <button className="btn btn-primary" disabled={!dirty} onClick={() => save({}, 'Saved')}>{t('Save')}</button>
          {mayPostNow && <button className="btn" onClick={() => setConfirmPost(true)}><Icon name="send" size={18} />{t('Post now')}</button>}
          {/* The engine takes the post off Facebook, empties its date and time and leaves it approved. */}
          {mayCancel && cancelButton}
          {mayReview && post.feedback !== 'Cancel' && !onFacebook && (
            <button className="btn btn-ghost" onClick={() => save({ feedback: '' }, 'Saved')}>{t('Back to review')}</button>
          )}
        </>
      ) : (
        <>
          {photosWait && <button className="btn btn-primary" onClick={() => save({}, 'The poster is being made again with the chosen photos')}>{t('Save')}</button>}
          {mayReview && !photosWait && <button className="btn btn-primary" onClick={() => save({ feedback: 'Done' }, over || (draft.postDate && draft.postTime) ? 'Approved' : 'Approved. Give it a time in the Planner.')}><Icon name="check" size={18} />{t('Approve')}</button>}
          {mayEdit && !custom && redo.button}
          {!custom && <HandButton post={post} />}
          {mayCancel && cancelButton}
          {photosWait ? null : dirty ? <button className="btn btn-ghost" onClick={() => save({}, 'Saved')}>{t('Save')}</button> : mayReview && <button className="btn btn-ghost" onClick={() => save({ feedback: 'ignore' }, 'Skipped')}>{t('Skip')}</button>}
        </>
      )}
    </>
  )

  return (
    <Sheet title={titleOf(post)} onClose={onClose} footer={footer}>
      <div className="post-grid">
        <div>
          <Poster post={post} zoom />
          <p className="post-state"><StageChip post={post} />{when && posted && <span className="muted small">{when.date} · {when.time}</span>}</p>
        </div>
        <div className="form">
          {posted && <ResultsBox postId={post.id} results={data.results} />}
          <RedoNoteResult post={post} />
          {post.offer === 'Rejected' && <div className="alert"><b><Icon name="fix" size={18} />{t('Offer sent back')}{post.offerBy ? ` · ${post.offerBy}` : ''}</b>{post.offerNote && <p dir="auto">{post.offerNote}</p>}</div>}
          {problem && (
            <div className="alert">
              <b><Icon name="fix" size={18} />{problem.title}</b>
              <p>{problem.advice}</p>
            </div>
          )}
          {prices.ignored && !itemsChanged && (
            <p className="hint">
              {t('No Price before, ignored.')}{' '}
              {mayIgnorePrice() && <button type="button" className="link" onClick={() => unignorePrice(post)}>{t('Show the warning again')}</button>}
            </p>
          )}
          {prices.missing && (
            <div className="alert" role="status">
              <b><Icon name="fix" size={18} />{t('Price before is missing')}</b>
              {prices.items.length > 0 ? (
                <>
                  <p>{t('The price list has no product with this exact name, so the old price cannot show on the poster.')}</p>
                  <ul className="price-fixes">
                    {prices.items.map(({ index, item, reason, suggestion }) => (
                      <li key={index}>
                        <span dir="auto"><b>{itemName(item)}</b> · {t(reason === 'no-price' ? 'in the price list without a price' : 'not in the price list')}</span>
                        {mayChangeItems && suggestion && (
                          <button type="button" className="btn btn-small" onClick={() => relink(index, suggestion)}>
                            <Icon name="check" size={16} /><span dir="auto">{t('Use')} {suggestion.name} · {formatPrice(suggestion.price)} EGP</span>
                          </button>
                        )}
                        {mayChangeItems && <button type="button" className="link" onClick={() => { setSwapping(index); setAdding(false) }}>{t(suggestion ? 'Pick another product' : 'Pick the product from the list')}</button>}
                      </li>
                    ))}
                  </ul>
                  {!mayChangeItems && <p className="muted small">{t('Ask someone who approves offers to fix the product name.')}</p>}
                </>
              ) : (
                <p>
                  {t('Type the Price before below.')}{' '}
                  {/[1-9]/.test(listBefore) && <button type="button" className="link" onClick={() => set({ priceBefore: listBefore })}>{t('Use the list price')} {formatPrice(listBefore)} EGP</button>}
                </p>
              )}
              {mayIgnorePrice() && !itemsChanged && <button type="button" className="link price-ignore" onClick={() => ignorePrice(post)}><Icon name="close" size={16} />{t('Ignore: this post is fine without a Price before')}</button>}
            </div>
          )}
          {!posted && post.variants && (
            <label><span>{t('Name on the poster')}</span><input dir="auto" value={draft.title ?? ''} onChange={(e) => set({ title: e.target.value })} /></label>
          )}
          {!posted && parts.length > 0 && (
            <fieldset className="item-box">
              <legend>{t('Photos of the parts')}</legend>
              <p className="hint">{t('Paste a photo link or choose a website photo for any part. Parts left empty get the photo the poster builder finds.')}</p>
              {parts.map((p) => (
                <div key={p.slot} className="part-photo">
                  <p dir="auto"><b>{t(slotOf(p.slot).label)}</b> · {p.name}{!savedPart(p) && <span className="muted small"> · {t('Changed, not saved yet')}</span>}</p>
                  {mayChangeItems && (
                    <div className="item-tools">
                      <button type="button" className="link" onClick={() => { setSwappingPart(swappingPart === p.slot ? '' : p.slot); setAddingPart('') }}><Icon name="redo" size={16} />{t(swappingPart === p.slot ? 'Keep this part' : 'Change part')}</button>
                      {parts.length > 2 && <button type="button" className="link link-danger" onClick={() => removePart(p.slot)}><Icon name="close" size={16} />{t('Remove from the build')}</button>}
                    </div>
                  )}
                  {swappingPart === p.slot && <ProductSearch products={data.products} skip={parts.filter((x) => x.slot !== p.slot).map((x) => x.name)} onPick={(pr) => swapPart(p.slot, pr)} autoFocus placeholder={t('Search the product to put in its place…')} />}
                  <label>
                    <span>{t('Photo link')}</span>
                    <input type="url" inputMode="url" dir="ltr" disabled={!mayPartPhotos} placeholder={t('Paste a photo link for this part')} value={draft.partPhotos?.[p.slot] ?? ''} onChange={(e) => setPartPhoto(p.slot, e.target.value.trim())} />
                  </label>
                  {draft.partPhotos?.[p.slot] && (
                    <div className="part-chosen">
                      <img src={draft.partPhotos[p.slot]} alt="" referrerPolicy="no-referrer" />
                      <span className="small">{t(draft.partPhotos[p.slot] === post.partPhotos?.[p.slot] ? 'On the poster' : 'Chosen, not saved yet')}</span>
                      {mayPartPhotos && <button type="button" className="link link-danger" onClick={() => setPartPhoto(p.slot, '')}><Icon name="close" size={16} />{t('Clear')}</button>}
                    </div>
                  )}
                  {mayPartPhotos && <NamePhotoPicker name={p.name} current={(savedPart(p) && post.partPhotos?.[p.slot]) || (savedPart(p) ? photoLine(post, posterParts(post.build).findIndex((x) => x.slot === p.slot)) : '')} chosen={newPartPhoto(p.slot)} onPick={(src) => setPartPhoto(p.slot, src || (savedPart(p) ? post.partPhotos?.[p.slot] ?? '' : ''))} />}
                </div>
              ))}
              {mayChangeItems && freeSlots.length > 0 && (
                addingPart ? (
                  <div className="form-group">
                    <label><span>{t('Part')}</span>
                      <select value={addingPart} onChange={(e) => setAddingPart(e.target.value)}>
                        {freeSlots.map((k) => <option key={k} value={k}>{t(slotOf(k).label)}</option>)}
                      </select>
                    </label>
                    <ProductSearch products={data.products} skip={parts.map((x) => x.name)} onPick={(pr) => addPart(addingPart, pr)} autoFocus />
                    <button type="button" className="link" onClick={() => setAddingPart('')}>{t('Cancel')}</button>
                  </div>
                ) : (
                  <button type="button" className="btn btn-ghost add-item" onClick={() => { setAddingPart(freeSlots[0]); setSwappingPart('') }}><Icon name="plus" size={18} />{t('Add a part')}</button>
                )
              )}
              {partsChanged && <p className="hint">{t('Press Save to make the poster again once, with all the chosen photos.')}</p>}
            </fieldset>
          )}
          {!posted && !isBuild && draft.items.map((it, i) => (
            <fieldset key={i} className={`item-box${it.photoMissing && problem ? ' item-missing' : ''}`}>
              <legend dir="auto">{itemName(it)}</legend>
              {mayChangeItems && (
                <div className="item-tools">
                  <button type="button" className="link" onClick={() => { setSwapping(swapping === i ? -1 : i); setAdding(false) }}><Icon name="redo" size={16} />{t(swapping === i ? 'Keep this product' : 'Change product')}</button>
                  {draft.items.length > 1 && <button type="button" className="link link-danger" onClick={() => removeItem(i)}><Icon name="close" size={16} />{t('Remove from the offer')}</button>}
                </div>
              )}
              {swapping === i && <ProductSearch products={data.products} skip={draft.items.filter((_, k) => k !== i).map((x) => x.name)} onPick={(p) => swapItem(i, p)} autoFocus placeholder={t('Search the product to put in its place…')} />}
              {post.variants && it.label !== undefined && (
                <label><span>{t('Version name')}</span><input dir="auto" value={it.label} placeholder={t('Colour or name, e.g. Jungle Panda')} onChange={(e) => setItem(i, { label: e.target.value })} /></label>
              )}
              {/* Versions of one product share one name, typed above. */}
              {!post.variants && (
                <div className="name-box">
                  <label>
                    <span>{t('Name on the poster')}</span>
                    <input dir="auto" maxLength={100} disabled={!mayNames} value={posterNameOf(draft, i)} onChange={(e) => set({ posterNames: setPosterName(draft, i, e.target.value) })} />
                  </label>
                  {mayNames && posterNameOf(draft, i) !== autoPosterName(draft.items, i) && (
                    <button type="button" className="link" onClick={() => set({ posterNames: setPosterName(draft, i, null) })}><Icon name="redo" size={16} />{t('Use the automatic name')}</button>
                  )}
                  {isMonitor(it) && (
                    <p className="hint">{t('On the poster the model is on top and the size, resolution, panel, Hz and ms are in a line under it.')}</p>
                  )}
                </div>
              )}
              {draft.items.length > 1 && (
                <div className="item-layer">
                  <span>{t('Place on the poster')}</span>
                  <LayerPicker count={draft.items.length} value={it.layer ?? ''} onChange={(layer) => setItem(i, { layer })} />
                </div>
              )}
              {it.photoMissing && problem && <p className="problem-title"><Icon name="fix" size={16} />{t('No photo was found for this item.')}</p>}
              <label>
                <span>{t('Photo link')}</span>
                <input type="url" inputMode="url" dir="ltr" placeholder={t('Paste a photo link for this product')} value={it.manualPhoto} onChange={(e) => setItem(i, { manualPhoto: e.target.value.trim() })} />
              </label>
              {newPhoto(i) && (
                <div className="part-chosen">
                  <img src={it.manualPhoto} alt="" referrerPolicy="no-referrer" />
                  <span className="small">{t('Chosen, not saved yet')}</span>
                  <button type="button" className="link link-danger" onClick={() => choosePhoto(i, '')}><Icon name="close" size={16} />{t('Undo')}</button>
                </div>
              )}
              <label className="check">
                <input type="checkbox" checked={it.nextPhoto} onChange={(e) => setItem(i, { nextPhoto: e.target.checked })} />
                <span>{t('Try the next photo')}</span>
              </label>
              {/* The website photos are looked up for the saved product, so a product just swapped in waits for Save. */}
              {mayEdit && post.items[i]?.name === it.name && post.items[i]?.category === it.category && <PhotoPicker post={post} index={i} current={photoInUse(post, i)} chosen={newPhoto(i)} onPick={(src) => choosePhoto(i, src)} />}
            </fieldset>
          ))}
          {!posted && photosChanged && <p className="hint">{t(stage === 'offer' && !post.posterUrl && !isBusy(post) ? 'Press Save to keep the chosen photos.' : 'Press Save to make the poster again once, with all the chosen photos.')}</p>}
          {mayChangeItems && !isBuild && draft.items.length < maxItems(post.variants) && (
            adding ? (
              <div className="form-group">
                <ProductSearch products={data.products} skip={draft.items.map((x) => x.name)} onPick={addItem} autoFocus />
                <button type="button" className="link" onClick={() => setAdding(false)}>{t('Cancel')}</button>
              </div>
            ) : (
              <button type="button" className="btn btn-ghost add-item" onClick={() => { setAdding(true); setSwapping(-1) }}><Icon name="plus" size={18} />{t('Add a product')}</button>
            )
          )}
          {!posted && !custom && draft.items.length > 1 && layersChanged && stage !== 'offer' && !itemsChanged && !priceChanged && (
            <p className="hint">{t('Saving makes the poster again with the products in this order. It comes back to Review; its date and time stay.')}</p>
          )}
          {mayChangeItems && stage !== 'offer' && (itemsChanged || priceChanged) && (
            <p className="hint">{t(onFacebook ? 'Saving makes a new poster. It comes back to Review, and its old version is taken off the Facebook schedule. Approve it again to keep its time.' : 'Saving makes a new poster. It comes back to Review; its date and time stay.')}</p>
          )}
          {!posted && custom && (
            <>
              {(post.albumOf?.length ?? 0) > 1 && <p className="hint">{tn('Made from %n designs posted together (an album on Facebook, a carousel on Instagram). Deleting this post brings them back to the Planner.', { n: post.albumOf!.length })}</p>}
              {custom !== 'text' && <MediaPicker kind={custom} toInstagram={placesOf(draft).includes('ig')} value={draft.media ?? []} disabled={!mayEdit} onChange={(media) => set({ media })} />}
              <PlacesPicker kind={custom} value={draft.places ?? 'fb+ig'} disabled={!mayEdit} onChange={(places: PostPlaces) => set({ places })} />
              {locked && <p className="hint">{t('A change here takes the post off the Facebook schedule and schedules it again with the change.')}</p>}
            </>
          )}
          {!posted && (
            <>
              {!custom && <>
              <div className="two">
                <label><span>{t('Price before')}</span><input inputMode="numeric" dir="ltr" value={draft.priceBefore} onChange={(e) => { setOwnBefore(true); set({ priceBefore: e.target.value }) }} /></label>
                <label><span>{t('Price after')}</span><input inputMode="numeric" dir="ltr" value={draft.priceAfter} onChange={(e) => set({ priceAfter: e.target.value })} /></label>
              </div>
              <div className="two">
                <label><span>{t('Style')}</span>
                  <select value={draft.style} onChange={(e) => set({ style: e.target.value })}>
                    {[...new Set([draft.style, ...data.styles])].filter(Boolean).map((s) => <option key={s}>{s}</option>)}
                  </select>
                </label>
                <label><span>{t('Caption style')}</span>
                  <select value={draft.captionStyle} onChange={(e) => set({ captionStyle: e.target.value })}>
                    <option value="">Default</option>
                    {data.templates.filter((x) => x.name.toLowerCase() !== 'default').map((x) => <option key={x.name}>{x.name}</option>)}
                  </select>
                </label>
              </div>
              </>}
              <div className="two">
                <label><span>{t('Date')}</span><input type="date" disabled={!mayPlan} value={draft.postDate} onChange={(e) => set({ postDate: e.target.value })} /></label>
                <label><span>{t('Time')}</span><input type="time" disabled={!mayPlan} value={draft.postTime} onChange={(e) => set({ postTime: e.target.value })} /></label>
              </div>
              <p className="hint">
                {t(over ? 'This offer is finished, so its post is not scheduled. Put the offer back on the Offers page to plan it again.' : 'A post goes out only when it has a date and a time. You can also set them in the Planner.')} {mayPlan && <button className="link" onClick={useNextSlot}>{t('Next free slot')}</button>}
              </p>
              {!posted && draft.waButton !== 'yes' && (waitsInApp(post) || postsFromApp(draft.postDate, draft.postTime)) && (
                <p className="hint">{t("Less than 30 minutes away: Facebook won't hold it on its schedule, so the app posts it on Facebook and Instagram at that minute.")}</p>
              )}
            </>
          )}
          {STORIES_ON && !custom && stage !== 'offer' && (mayPlan || post.story) && <StoryBox post={post} draft={draft} canEdit={mayPlan} onChange={set} onRetry={retryStory} onDesign={() => setDesigning(true)} />}
          {!custom && stage !== 'offer' && !removed && (mayPlan || post.webAdd) && <WebsiteBox post={post} draft={draft} canEdit={mayPlan && !isFinishedOffer(post)} canName={mayPlan && allowed('schedule.webname')} canCats={mayPlan && allowed('web.cats')} onChange={set} onRetry={retryWeb} />}
          {toFacebook && mayHaveButton(custom ? { ...post, media: draft.media } : post) && stage !== 'offer' && !removed && ((mayPlan && allowed('schedule.whatsapp') && !posted) || post.waButton) && (
            <WhatsAppBox post={post} draft={draft} canEdit={mayPlan && allowed('schedule.whatsapp') && !posted} onChange={set} />
          )}
          {toFacebook && stage !== 'offer' && !removed && (mayComment || post.firstComment) && (
            <FirstCommentBox post={post} draft={draft} canEdit={mayComment} onInstagram={!custom || placesOf(post).includes('ig')} byDefault={mayComment && !posted && commentUndecided(post)} fillNow={stage === 'scheduled' && !!when} templates={data.commentTemplates ?? []} onChange={set} onRetry={retryComment} />
          )}
          {isAlbum && toFacebook && !removed && (mayPhotoComments || !!post.photoComments?.length) && (
            <PhotoCommentsBox post={post} draft={draft} canEdit={mayPhotoComments} templates={data.commentTemplates ?? []} onChange={set}
              designOf={(id) => data.posts.find((p) => post.albumOf!.includes(p.id) && photosOf(p).some((m) => m.id === id))} />
          )}
          {designing && <Suspense fallback={null}><StoryEditor post={post} onClose={() => setDesigning(false)} /></Suspense>}
          <label>
            <span>{t(custom === 'text' ? 'Text' : 'Caption')}</span>
            <textarea dir="auto" rows={9} readOnly={posted} value={draft.caption} onChange={(e) => set({ caption: e.target.value })} />
          </label>
          {!posted && !custom && <button className="link" onClick={() => set({ caption: buildCaption(draft, data.templates) })}>{t('Rebuild from template')}</button>}
          {posted && (removing || removed || post.takeDown === 'failed') && (
            <div className={post.takeDown === 'failed' ? 'alert' : 'note-box'} role="status">
              <b><Icon name={removed ? 'check' : post.takeDown === 'failed' ? 'fix' : 'send'} size={18} />{t(removed ? 'Removed from Facebook and Instagram' : post.takeDown === 'failed' ? 'Not fully removed from Facebook and Instagram' : 'Being removed from Facebook and Instagram')}</b>
              {post.takeDownNote && <p className="small" dir="ltr">{post.takeDownNote}</p>}
              {post.takeDownBy && <p className="muted small">{t('Asked by')} {post.takeDownBy}</p>}
            </div>
          )}
          {!posted && !post.takeDown && post.takeDownNote && (
            // Taken off Facebook (and Instagram) and back with the approved posts; the note says what happened.
            <div className={stillOnIg ? 'alert' : 'note-box'} role="status">
              <b><Icon name={stillOnIg ? 'fix' : 'check'} size={18} />{t(stillOnIg ? 'Taken off Facebook, still on Instagram' : 'Taken off Facebook and Instagram')}</b>
              <p className="small" dir="ltr">{post.takeDownNote}</p>
              {stillOnIg && <p className="small">{t('Delete it in the Instagram app. It will not be posted on Instagram again from here.')}</p>}
            </div>
          )}
          <PostHistory postId={post.id} />
          {mayTakeDown && (
            <div className="danger danger-social">
              {confirmTakeDown ? (
                <div className="confirm-takedown" role="alertdialog" aria-labelledby="confirm-takedown-q">
                  <p id="confirm-takedown-q"><b>{t('Delete this post from Facebook and Instagram?')}</b></p>
                  <p className="small">{t('It is removed from the Facebook Page and from Instagram for good, with its likes and comments. This cannot be undone. The post stays here in the app and goes back to the approved posts, so it can get a new time or be deleted.')}</p>
                  <label>
                    <span>{t('Type DELETE to confirm')}</span>
                    <input dir="ltr" autoComplete="off" autoCapitalize="characters" value={typed} onChange={(e) => setTyped(e.target.value)} placeholder="DELETE" />
                  </label>
                  <div className="confirm-post-actions">
                    <button className="btn btn-danger" disabled={busy || !confirmWord || dirty} onClick={takeDown}><Icon name="trash" size={18} />{t('Delete from Facebook and Instagram')}</button>
                    <button className="btn btn-ghost" disabled={busy} onClick={() => { setConfirmTakeDown(false); setTyped('') }}>{t('Cancel')}</button>
                  </div>
                  {dirty && <p className="muted small">{t('Save or undo your changes first.')}</p>}
                </div>
              ) : (
                <button className="link link-danger" onClick={() => setConfirmTakeDown(true)}><Icon name="trash" size={16} />{t(post.takeDown === 'failed' ? 'Try deleting from Facebook and Instagram again' : 'Delete from Facebook and Instagram')}</button>
              )}
            </div>
          )}
          {(allowed('delete') || mayManage) && (
            <div className="danger">
              {locked ? (
                <span className="muted">{post.feedback === 'Cancel' ? t('It is being taken off the Facebook schedule. It can be deleted in a minute or two.') : <>{t('This post is already on the schedule, so it cannot be deleted here.')}{mayPlan ? ` ${t('Cancel its schedule first, then delete it.')}` : ''}</>}</span>
              ) : confirmDelete ? (
                <>
                  <span>{t('Delete this post?')}{posted && !removed ? ` ${t('It stays on Facebook and Instagram.')}` : ''}{isCurrentOffer(post) ? ` ${t('It also leaves the current offers on the Offers page.')}` : ''}</span>
                  <button className="btn btn-danger" onClick={remove}>{t('Delete')}</button>
                  <button className="btn btn-ghost" onClick={() => setConfirmDelete(false)}>{t('Cancel')}</button>
                </>
              ) : (
                <button className="link link-danger" onClick={() => setConfirmDelete(true)}><Icon name="trash" size={16} />{t('Delete')}</button>
              )}
            </div>
          )}
        </div>
      </div>
    </Sheet>
  )
}

/** PC build: the photo links chosen by hand, without the empty ones and in a fixed order (so two can be compared). */
function cleanPartPhotos(v: Post['partPhotos']): Record<string, string> {
  const out: Record<string, string> = {}
  for (const k of Object.keys(v ?? {}).sort()) { const link = String(v?.[k] ?? '').trim(); if (link) out[k] = link.slice(0, 1500) }
  return out
}

/** Line `i` of the photo links the poster builder wrote (one per photo on the poster). */
function photoLine(post: Post, i: number) {
  return (String((post as Post & { ex?: { productImage?: string } }).ex?.productImage ?? '').split('\n')[i] ?? '').trim()
}

/** The photo link the poster used for item `i`: the person's own link, else the one the engine wrote (one line per item). */
function photoInUse(post: Post, i: number) {
  const own = post.items[i]?.manualPhoto
  if (own) return own
  const lines = String((post as Post & { ex?: { productImage?: string } }).ex?.productImage ?? '').split('\n')
  return (lines[i] ?? '').trim()
}

const LAYERS: { value: ItemLayer; label: string }[] = [
  { value: '', label: 'Auto' },
  { value: 'back', label: 'At the back' },
  { value: 'middle', label: 'In the middle' },
  { value: 'front', label: 'In front' },
]
/**
 * Where a product stands on a poster with more than one product. Auto lets the poster builder decide (biggest at the
 * back). Middle is offered only when there are 3 or more products.
 */
function LayerPicker({ count, value, onChange }: { count: number; value: ItemLayer; onChange: (v: ItemLayer) => void }) {
  return (
    <div className="seg layer-seg" role="group" aria-label={t('Place on the poster')}>
      {LAYERS.filter((l) => count > 2 || l.value !== 'middle').map((l) => (
        <button key={l.value || 'auto'} type="button" className={value === l.value ? 'on' : ''} aria-pressed={value === l.value} onClick={() => onChange(l.value)}>{t(l.label)}</button>
      ))}
    </div>
  )
}
