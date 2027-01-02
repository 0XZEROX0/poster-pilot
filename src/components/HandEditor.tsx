import { useCallback, useEffect, useMemo, useRef, useState, type KeyboardEvent as KEvent, type PointerEvent as PEvent } from 'react'
import { HAND_LIMITS, cleanGifts, cleanLines, cleanOrder, cleanPart, cleanParts, cleanTexts, cutOf, cutPhoto, handCss, handEditing, handFields, loadPage, photoFields, posterProducts, restack, withFrameScript, type HandBox, type HandMore } from '../data/hand'
import { autoPosterName, cleanPosterNames, setPosterName } from '../data/posterNames'
import { choicesFor, itemName, photoInUse, photoLine } from '../data/logic'
import { allowed, backend, myId, myName } from '../data/store'
import type { HandGift, HandPart, HandText, Post } from '../data/types'
import { t } from '../i18n'
import { Sheet } from './Sheet'
import { NamePhotoPicker, PhotoPicker } from './PhotoPicker'
import { onFacebook } from './SendTo'
import { Icon, showToast } from './ui'

/** "Edit designs by hand": a design with a poster, not a text, photo or video post, not on Facebook yet. */
export const mayHand = (p: Post) => !p.kind && allowed('designs.hand') && !onFacebook(p) && !!p.posterUrl && handEditing()

const PAGE = 1000
const ZERO: HandPart = { x: 0, y: 0, s: 1, r: 0 }
const STEP = 5
const SIZE_STEP = 0.04
const TURN_STEP = 2

/** What is picked on the poster: a product (its index), the name or the price. */
type Pick = number | HandText
const keyOf = (i: Pick) => (typeof i === 'number' ? String(i + 1) : i)
type Drag = { kind: 'move' | 'size' | 'turn'; i: Pick; px: number; py: number; cx: number; cy: number; q: HandPart }

/** Where a product shows now: its box as the poster made it, moved, sized and turned around its own turning point. */
function shown(b: HandBox, q: HandPart) {
  const a = (q.r * Math.PI) / 180
  const cx0 = b.left + b.width / 2 - b.ox
  const cy0 = b.top + b.height / 2 - b.oy
  const cx = b.ox + q.s * (cx0 * Math.cos(a) - cy0 * Math.sin(a)) + q.x
  const cy = b.oy + q.s * (cx0 * Math.sin(a) + cy0 * Math.cos(a)) + q.y
  return { cx, cy, w: b.width * q.s, h: b.height * q.s, r: q.r }
}

/** A text made bigger or smaller stays around its own middle (the page sizes it around the middle of its layout box). */
function around(b: HandBox, was: HandPart, q: HandPart): HandPart {
  const a = shown(b, was), c = shown(b, q)
  return { ...q, x: q.x + a.cx - c.cx, y: q.y + a.cy - c.cy }
}

/** Whether two products touch as they show now (upright boxes around them, with a little room). */
function touch(a: ReturnType<typeof shown>, b: ReturnType<typeof shown>) {
  const half = (s: typeof a) => {
    const r = (s.r * Math.PI) / 180, c = Math.abs(Math.cos(r)), n = Math.abs(Math.sin(r))
    return { x: (s.w * c + s.h * n) / 2, y: (s.w * n + s.h * c) / 2 }
  }
  const p = half(a), q = half(b)
  return Math.abs(a.cx - b.cx) < p.x + q.x && Math.abs(a.cy - b.cy) < p.y + q.y
}

/** The button that opens the editor, and the editor while it is open. */
export function HandButton({ post, className = 'btn' }: { post: Post; className?: string }) {
  const [open, setOpen] = useState(false)
  if (!mayHand(post)) return null
  return (
    <>
      <button className={className} onClick={() => setOpen(true)}><Icon name="move" size={18} />{t('Edit by hand')}</button>
      {open && <HandEditor post={post} onClose={() => setOpen(false)} />}
    </>
  )
}

/** Names for the product picker: the items of the post when they match the poster, otherwise numbers. */
function namesOf(p: Post, n: number): string[] {
  const names = posterProducts(p).map((x) => x.name).filter(Boolean)
  return Array.from({ length: n }, (_, i) => `${i + 1}. ${names.length === n ? names[i] : `${t(p.build ? 'Part' : 'Product')} ${i + 1}`}`)
}

/** `load` gets the saved poster page and `cut` a photo without its background (the engine's webhooks; tests give their own). */
export function HandEditor({ post, onClose, load = loadPage, cut = cutPhoto }: { post: Post; onClose: () => void; load?: (id: string) => Promise<string>; cut?: typeof cutPhoto }) {
  const [html, setHtml] = useState<string | null>(null)
  const [error, setError] = useState('')
  const [boxes, setBoxes] = useState<HandBox[] | null>(null)
  const [fix, setFix] = useState('')
  const [parts, setParts] = useState<Record<string, HandPart>>({})
  const [gifts, setGifts] = useState<Record<string, HandGift>>({})
  const [order, setOrder] = useState<number[]>([])
  const [texts, setTexts] = useState<Partial<Record<HandText, HandBox | null>>>({})
  const [lines, setLines] = useState<string[]>([])
  // Names typed here, by their line on the poster. '' = back to the automatic name.
  const [typed, setTyped] = useState<Record<number, string>>({})
  // Other photos chosen here, by the product's place, and the ones still being cut out.
  const [photos, setPhotos] = useState<Record<string, string>>({})
  const [cutting, setCutting] = useState<Record<string, string>>({})
  const turn = useRef<Record<string, number>>({})
  const asks = useRef(0)
  const [sel, setSel] = useState<Pick>(0)
  const [busy, setBusy] = useState(false)
  const [width, setWidth] = useState(560)
  const frame = useRef<HTMLIFrameElement>(null)
  const wrap = useRef<HTMLDivElement>(null)
  const drag = useRef<Drag | null>(null)
  const started = useRef(false)
  const mayGift = allowed('designs.gift')
  const mayArrange = allowed('designs.editor')
  const mayNames = allowed('posters.names')
  const n = boxes?.length ?? 0
  const scale = width / PAGE

  useEffect(() => {
    let live = true
    load(post.id).then((h) => live && setHtml(withFrameScript(h)), (e: Error) => live && setError(e.message || 'error'))
    return () => { live = false }
  }, [post.id, load])

  // The poster fills the width it is given (up to 640 px), and follows the window.
  useEffect(() => {
    const el = wrap.current
    if (!el) return
    const fit = () => setWidth(Math.max(240, Math.min(640, el.clientWidth)))
    fit()
    const ro = new ResizeObserver(fit)
    ro.observe(el)
    return () => ro.disconnect()
  }, [html])

  const send = useCallback((msg: object) => frame.current?.contentWindow?.postMessage(msg, '*'), [])

  // The page lays its products out for a few seconds after it opens (and after a new photo); their boxes are asked for until then.
  useEffect(() => {
    if (!html) return
    asks.current = 0
    const onMsg = (e: MessageEvent) => {
      if (e.source !== frame.current?.contentWindow) return
      const d = (e.data || {}) as { type?: string; boxes?: HandBox[]; fix?: string; n?: number; texts?: Partial<Record<HandText, HandBox | null>>; lines?: string[] }
      if (d.type === 'hello') send({ type: 'boxes' })
      if (d.type === 'boxes' && Array.isArray(d.boxes) && d.boxes.length) {
        setBoxes(d.boxes)
        setFix(String(d.fix || ''))
        setTexts(d.texts ?? {})
        setLines((was) => (JSON.stringify(was) === JSON.stringify(d.lines ?? []) ? was : d.lines ?? []))
        if (!started.current) {
          started.current = true
          // What was saved before, when the poster still has the same number of products.
          const h = post.hand
          if (h && h.n === d.boxes.length) {
            setParts({ ...cleanParts(h.parts || {}), ...cleanTexts(h.texts) })
            setOrder(cleanOrder(h.order, h.n))
            setGifts(cleanGifts(h.gifts))
          }
        }
      }
    }
    window.addEventListener('message', onMsg)
    const tick = setInterval(() => { if (++asks.current <= 20) send({ type: 'boxes' }) }, 400)
    return () => { window.removeEventListener('message', onMsg); clearInterval(tick) }
  }, [html, send, post.hand])

  // The person's changes show in the page at once.
  const css = useMemo(() => handCss(parts, Math.max(1, n), order, parts), [parts, n, order])
  useEffect(() => { if (boxes) send({ type: 'css', css }) }, [css, boxes, send])
  useEffect(() => { if (boxes) send({ type: 'gifts', gifts }) }, [gifts, boxes, send])

  // Names: a poster with a line per product has the products' own names (post.posterNames). The spec list of a PC build and the
  // shared name of versions have none, so their lines are kept with the hand edit.
  const perItem = !post.build && !(post.variants && post.title) && lines.length === post.items.length
  const old = post.hand && post.hand.n === n ? post.hand : null
  const same = (a: string, b: string) => a.replace(/\s+/g, ' ').trim().toLowerCase() === b.replace(/\s+/g, ' ').trim().toLowerCase()
  const savedName = (i: number) => (perItem
    ? post.posterNames?.find((x) => same(x.for, itemName(post.items[i])))?.name
    : old?.lines?.find((x) => same(x.for, lines[i]))?.name) ?? ''
  const autoName = (i: number) => (perItem && savedName(i) ? autoPosterName(post.items, i) : lines[i])
  const nameOf = (i: number) => (typed[i] ?? savedName(i)) || autoName(i)
  const show = lines.map((l, i) => ({ for: l, name: nameOf(i) }))
  const showKey = JSON.stringify(show)
  useEffect(() => { if (showKey !== '[]') send({ type: 'lines', lines: JSON.parse(showKey) }) }, [showKey, send])

  const boxOf = (i: Pick) => (typeof i === 'number' ? boxes?.[i] : texts[i]) ?? null
  const partOf = (i: Pick): HandPart => parts[keyOf(i)] ?? ZERO
  const setPart = (i: Pick, q: HandPart) => {
    const c = cleanPart(typeof i === 'number' ? q : { ...q, r: 0 })
    setParts((was) => {
      const next = { ...was }
      if (c) next[keyOf(i)] = c
      else delete next[keyOf(i)]
      return next
    })
  }
  // Another photo of a product: cut out by the engine as for the poster, then put in the page at once.
  const products = posterProducts(post)
  const mayPhoto = allowed('designs.photos') && products.length === n
  const ownPhoto = (i: number) => { const slot = products[i]?.slot; return slot ? post.partPhotos?.[slot] || photoLine(post, i) : photoInUse(post, i) }
  const showPhoto = (i: number, src: string) => { send({ type: 'photo', i, src }); asks.current = 0 }
  const without = (was: Record<string, string>, k: string) => { const next = { ...was }; delete next[k]; return next }
  const choosePhoto = (i: number, url: string) => {
    const k = keyOf(i), mine = (turn.current[k] = (turn.current[k] ?? 0) + 1)
    if (!url || url === ownPhoto(i)) {
      setCutting((was) => without(was, k))
      if (photos[k]) { setPhotos((was) => without(was, k)); showPhoto(i, '') }
      return
    }
    setCutting((was) => ({ ...was, [k]: url }))
    cut(url, products[i].name, cutOf(post, i)).then((src) => {
      if (turn.current[k] !== mine) return
      setPhotos((was) => ({ ...was, [k]: url }))
      showPhoto(i, src)
    }, () => { if (turn.current[k] === mine) showToast(t('Could not cut out this photo. Try again or choose another one.')) })
      .finally(() => { if (turn.current[k] === mine) setCutting((was) => without(was, k)) })
  }
  // The website's photos are looked up while the person is still looking at the poster, so the list is there when it is opened.
  const lookedUp = useRef(false)
  useEffect(() => {
    if (!mayPhoto || post.build || lookedUp.current) return
    lookedUp.current = true
    if (post.items.every((_, i) => choicesFor(post, i)) || (post.photoAsk && Date.now() - post.photoAsk < 120000)) return
    backend.updatePost(post.id, { photoAsk: Date.now() }).catch(() => { /* the list asks again when it is opened */ })
  }, [mayPhoto, post])

  const setGift = (i: number, g: string) => setGifts((was) => cleanGifts({ ...was, [String(i + 1)]: g }))
  /** The new size of something that was q: a product grows as the page does it, a text around its own middle. */
  const sized = (i: Pick, q: HandPart, s: number): HandPart => {
    const to = { ...q, s: Math.min(HAND_LIMITS.sMax, Math.max(HAND_LIMITS.sMin, s)) }
    const b = boxOf(i)
    return typeof i === 'number' || !b ? to : around(b, q, to)
  }
  const change = (f: (q: HandPart) => HandPart) => boxes && setPart(sel, f(partOf(sel)))
  const resize = (by: number) => change((q) => sized(sel, q, q.s + by))

  // Depth: the poster's own (by its layers, then the place) until the person changes it.
  const depth = useMemo(() => {
    const own = (boxes ?? []).map((_, i) => i + 1).sort((a, b) => boxes![a - 1].z - boxes![b - 1].z || a - b)
    return order.length === own.length ? order : own
  }, [boxes, order])
  const step = (dir: 1 | -1) => {
    if (!boxes || typeof sel !== 'number') return null
    const me = shown(boxes[sel], partOf(sel))
    return restack(depth, sel, dir, (j) => touch(me, shown(boxes[j], partOf(j))))
  }
  const ahead = step(1), back = step(-1)

  const pagePoint = (e: PEvent) => {
    const r = wrap.current!.getBoundingClientRect()
    return { x: (e.clientX - r.left) / scale, y: (e.clientY - r.top) / scale }
  }
  const down = (kind: Drag['kind'], i: Pick) => (e: PEvent) => {
    const b = boxOf(i)
    if (!b) return
    e.preventDefault()
    e.stopPropagation()
    ;(e.currentTarget as Element).setPointerCapture?.(e.pointerId)
    setSel(i)
    const p = pagePoint(e)
    const q = partOf(i)
    const s = shown(b, q)
    drag.current = { kind, i, px: p.x, py: p.y, cx: s.cx, cy: s.cy, q }
  }
  const move = (e: PEvent) => {
    const d = drag.current
    if (!d) return
    const p = pagePoint(e)
    if (d.kind === 'move') setPart(d.i, { ...d.q, x: d.q.x + p.x - d.px, y: d.q.y + p.y - d.py })
    else if (d.kind === 'size') {
      const from = Math.hypot(d.px - d.cx, d.py - d.cy) || 1
      setPart(d.i, sized(d.i, d.q, d.q.s * (Math.hypot(p.x - d.cx, p.y - d.cy) / from)))
    } else {
      const deg = (Math.atan2(p.y - d.cy, p.x - d.cx) - Math.atan2(d.py - d.cy, d.px - d.cx)) * (180 / Math.PI)
      let r = d.q.r + deg
      while (r > 180) r -= 360
      while (r < -180) r += 360
      // Close to straight snaps to straight.
      setPart(d.i, { ...d.q, r: Math.abs(r) < 1.5 ? 0 : r })
    }
  }
  const up = () => { drag.current = null }

  const onKey = (e: KEvent) => {
    const k = e.key
    const step = e.shiftKey ? STEP * 4 : 1
    if (k === 'ArrowLeft') change((q) => ({ ...q, x: q.x - step }))
    else if (k === 'ArrowRight') change((q) => ({ ...q, x: q.x + step }))
    else if (k === 'ArrowUp') change((q) => ({ ...q, y: q.y - step }))
    else if (k === 'ArrowDown') change((q) => ({ ...q, y: q.y + step }))
    else return
    e.preventDefault()
  }

  const more = {
    gifts, order, texts: parts,
    lines: perItem || !lines.length ? old?.lines ?? [] : lines.map((l, i) => ({ for: l, name: typed[i] ?? savedName(i) })),
  }
  const posterNames = !perItem ? post.posterNames ?? [] : cleanPosterNames({
    items: post.items,
    posterNames: Object.entries(typed).reduce((l, [i, v]) => setPosterName({ items: post.items, posterNames: l }, Number(i), v.trim() ? v : null), post.posterNames ?? []),
  })
  const namesNew = perItem && JSON.stringify(posterNames) !== JSON.stringify(cleanPosterNames(post))
  const state = (p: Record<string, HandPart>, m: HandMore) => JSON.stringify([cleanParts(p), cleanGifts(m.gifts), cleanOrder(m.order, n), cleanTexts(m.texts), cleanLines(m.lines)])
  const dirty = !!boxes && (namesNew || Object.keys(photos).length > 0 || state(parts, more) !== state(old?.parts ?? {}, old ?? {}))
  const save = () => {
    if (!boxes) return
    setBusy(true)
    const hand = handFields(parts, n, fix, myId(), myName(), more)
    backend.updatePost(post.id, { hand, ...(namesNew ? { posterNames: posterNames } : {}), ...photoFields(post, photos), feedback: 'Redo', ...(post.offer === 'Rejected' ? { offer: '' as const } : {}) })
      .then(() => { showToast(t('Making the design again with your changes')); onClose() }, (e: { code?: string }) => showToast(e?.code === 'permission-denied'
        ? t('The database refused this save. The newest rules file may not be published in Firebase yet.')
        : t('Could not save. Try again.')))
      .finally(() => setBusy(false))
  }

  const names = namesOf(post, n)
  const q = partOf(sel)
  const product = typeof sel === 'number'
  const picks: Pick[] = [...(boxes ?? []).map((_, i) => i), ...(mayArrange ? (['name', 'price'] as const).filter((k) => texts[k]) : [])]
  const touched = (i: Pick) => !!parts[keyOf(i)] || !!photos[keyOf(i)] || (mayGift && !!gifts[keyOf(i)])
  // Without a permission its part stays as it was saved.
  const putAllBack = () => {
    setParts((was) => (mayArrange ? {} : { ...cleanTexts(was) }))
    if (mayArrange) setOrder([])
    if (mayGift) setGifts({})
    products.forEach((_, i) => choosePhoto(i, ''))
    if (mayNames) setTyped(Object.fromEntries(lines.map((_, i) => [i, ''])))
  }
  const footer = (
    <>
      <button className="btn btn-primary" disabled={!dirty || busy || Object.keys(cutting).length > 0} onClick={save}><Icon name="check" size={18} />{t('Save and make the design')}</button>
      <button className="btn btn-ghost" onClick={onClose}>{t('Cancel')}</button>
    </>
  )
  return (
    <Sheet title={t('Edit by hand')} onClose={onClose} footer={footer} wide>
      <div className="hand-edit">
        <div className="hand-stage" ref={wrap} style={{ height: width }} tabIndex={0} onKeyDown={onKey} aria-label={t('Design')}>
          {!html && !error && <p className="muted hand-wait">{t('Opening the design…')}</p>}
          {error && (
            <p className="alert hand-wait">
              {error === 'missing'
                ? t('This design was made before hand editing. Press Redo once; after that it can be edited by hand.')
                : `${t('Could not open the design')}: ${error}`}
            </p>
          )}
          {html && (
            <div className="hand-frame" style={{ width: PAGE, height: PAGE, transform: `scale(${scale})` }}>
              <iframe ref={frame} title={t('Design')} srcDoc={html} sandbox="allow-scripts" width={PAGE} height={PAGE} />
            </div>
          )}
          {html && !boxes && <p className="muted hand-wait">{t('Opening the design…')}</p>}
          {boxes && (
            <div className="hand-over" onPointerMove={move} onPointerUp={up} onPointerCancel={up}>
              {picks.map((i) => {
                const b = boxOf(i)
                if (!b) return null
                const s = shown(b, partOf(i))
                const on = i === sel
                const text = typeof i !== 'number'
                return (
                  <div key={i} className={`hand-box${on ? ' on' : ''}${text ? ' text' : ''}${cutting[keyOf(i)] ? ' cutting' : ''}`} onPointerDown={down('move', i)}
                    style={{ left: (s.cx - s.w / 2) * scale, top: (s.cy - s.h / 2) * scale, width: s.w * scale, height: s.h * scale, transform: `rotate(${s.r}deg)`, zIndex: on ? 20 : text ? 19 : 1 + depth.indexOf(i + 1) }}>
                    {cutting[keyOf(i)] && <b>{t('Cutting out the photo…')}</b>}
                    {on && <>
                      <span className="hand-size" onPointerDown={down('size', i)} aria-label={t('Bigger or smaller')} />
                      {!text && <span className="hand-turn" onPointerDown={down('turn', i)} aria-label={t('Turn')} />}
                    </>}
                  </div>
                )
              })}
            </div>
          )}
        </div>
        <div className="hand-tools form">
          <p className="hint">{t('Drag anything on the poster to move it and pull its corner to make it bigger or smaller. The round handle turns a product. Arrow keys move it a little.')}</p>
          {picks.length > 1 && (
            <label><span>{t('Selected')}</span>
              <select value={sel} onChange={(e) => setSel(/^\d+$/.test(e.target.value) ? Number(e.target.value) : e.target.value as HandText)}>
                {names.map((nm, i) => <option key={i} value={i}>{nm}</option>)}
                {picks.includes('name') && <option value="name">{t('Name text')}</option>}
                {picks.includes('price') && <option value="price">{t('Price')}</option>}
              </select>
            </label>
          )}
          {mayPhoto && product && (products[sel].slot
            ? <NamePhotoPicker key={sel} name={products[sel].name} current={ownPhoto(sel)} chosen={cutting[keyOf(sel)] ?? photos[keyOf(sel)] ?? ''} onPick={(src) => choosePhoto(sel, src)} />
            : <PhotoPicker key={sel} post={post} index={sel} current={ownPhoto(sel)} chosen={cutting[keyOf(sel)] ?? photos[keyOf(sel)] ?? ''} onPick={(src) => choosePhoto(sel, src)} />)}
          {mayArrange && n > 1 && product && (
            <div className="actions">
              <button className="btn" disabled={!ahead} onClick={() => ahead && setOrder(ahead)}><Icon name="up" size={18} />{t('Bring forward')}</button>
              <button className="btn" disabled={!back} onClick={() => back && setOrder(back)}><Icon name="down" size={18} />{t('Send backward')}</button>
            </div>
          )}
          {mayGift && product && (
            <label><span>{t('Show as a gift')}</span>
              <select value={gifts[keyOf(sel)] ?? ''} disabled={!boxes} onChange={(e) => setGift(sel as number, e.target.value)}>
                <option value="">{t('None')}</option>
                <option value="ribbon">{t('Red ribbon (big products)')}</option>
                <option value="box">{t('In a gift box (small products)')}</option>
              </select>
            </label>
          )}
          <div className="hand-pad" role="group" aria-label={t('Move')}>
            <button className="icon-btn" disabled={!boxes} onClick={() => change((v) => ({ ...v, y: v.y - STEP }))} aria-label={t('Move up')}><Icon name="up" /></button>
            <button className="icon-btn" disabled={!boxes} onClick={() => change((v) => ({ ...v, x: v.x - STEP }))} aria-label={t('Move left')}><Icon name="left" /></button>
            <button className="icon-btn" disabled={!boxes} onClick={() => change((v) => ({ ...v, x: v.x + STEP }))} aria-label={t('Move right')}><Icon name="right" /></button>
            <button className="icon-btn" disabled={!boxes} onClick={() => change((v) => ({ ...v, y: v.y + STEP }))} aria-label={t('Move down')}><Icon name="down" /></button>
          </div>
          <div className="actions">
            <button className="btn" disabled={!boxes} onClick={() => resize(-SIZE_STEP)}><Icon name="minus" size={18} />{t('Smaller')}</button>
            <button className="btn" disabled={!boxes} onClick={() => resize(SIZE_STEP)}><Icon name="plus" size={18} />{t('Bigger')}</button>
          </div>
          {product && <div className="actions">
            <button className="btn" disabled={!boxes} onClick={() => change((v) => ({ ...v, r: v.r - TURN_STEP }))}><Icon name="turnl" size={18} />{t('Turn left')}</button>
            <button className="btn" disabled={!boxes} onClick={() => change((v) => ({ ...v, r: v.r + TURN_STEP }))}><Icon name="redo" size={18} />{t('Turn right')}</button>
          </div>}
          {boxes && <p className="muted small" dir="ltr">{Math.round(q.s * 100)}% · {q.r}° · {Math.round(q.x)}, {Math.round(q.y)}</p>}
          {mayNames && lines.length > 0 && boxes && (
            <div className="hand-names">
              <span className="hand-head">{t(post.build || (lines.length > 1 && !perItem) ? 'Lines on the poster' : lines.length > 1 ? 'Names on the poster' : 'Name on the poster')}</span>
              {lines.map((l, i) => (
                <div key={i} className="hand-name">
                  <input dir="auto" maxLength={perItem ? 100 : 200} aria-label={`${t('Name on the poster')} ${i + 1}`} value={typed[i] ?? nameOf(i)} placeholder={autoName(i)}
                    onChange={(e) => setTyped((was) => ({ ...was, [i]: e.target.value }))} />
                  {nameOf(i) !== autoName(i) && (
                    <button type="button" className="icon-btn" title={t('Use the automatic name')} aria-label={`${t('Use the automatic name')}: ${l}`} onClick={() => setTyped((was) => ({ ...was, [i]: '' }))}><Icon name="redo" size={16} /></button>
                  )}
                </div>
              ))}
            </div>
          )}
          <div className="actions">
            <button className="btn btn-ghost" disabled={!boxes || !touched(sel)} onClick={() => { setPart(sel, ZERO); if (product) choosePhoto(sel, ''); if (mayGift && typeof sel === 'number') setGift(sel, '') }}>{t('Put this one back')}</button>
            <button className="btn btn-ghost" disabled={!boxes} onClick={putAllBack}>{t('Put all back')}</button>
          </div>
          <p className="hint">{t('Make all your changes first, then save once: the poster is made again with all of them. They stay for later redos too.')}</p>
        </div>
      </div>
    </Sheet>
  )
}
