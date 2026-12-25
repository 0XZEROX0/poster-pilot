import { useCallback, useEffect, useMemo, useRef, useState, type KeyboardEvent as KEvent, type PointerEvent as PEvent } from 'react'
import { cleanGifts, cleanPart, cleanParts, handCss, handEditing, handFields, loadPage, withFrameScript, type HandBox } from '../data/hand'
import { allowed, backend, myId, myName } from '../data/store'
import type { HandGift, HandPart, Post } from '../data/types'
import { t } from '../i18n'
import { Sheet } from './Sheet'
import { onFacebook } from './SendTo'
import { Icon, showToast } from './ui'

/** "Edit designs by hand": a design with a poster, not a text, photo or video post, not on Facebook yet. */
export const mayHand = (p: Post) => !p.kind && allowed('designs.hand') && !onFacebook(p) && !!p.posterUrl && handEditing()

const PAGE = 1000
const ZERO: HandPart = { x: 0, y: 0, s: 1, r: 0 }
const STEP = 5
const SIZE_STEP = 0.04
const TURN_STEP = 2

type Drag = { kind: 'move' | 'size' | 'turn'; i: number; px: number; py: number; cx: number; cy: number; q: HandPart }

/** Where a product shows now: its box as the poster made it, moved, sized and turned around its own turning point. */
function shown(b: HandBox, q: HandPart) {
  const a = (q.r * Math.PI) / 180
  const cx0 = b.left + b.width / 2 - b.ox
  const cy0 = b.top + b.height / 2 - b.oy
  const cx = b.ox + q.s * (cx0 * Math.cos(a) - cy0 * Math.sin(a)) + q.x
  const cy = b.oy + q.s * (cx0 * Math.sin(a) + cy0 * Math.cos(a)) + q.y
  return { cx, cy, w: b.width * q.s, h: b.height * q.s, r: q.r }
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
  const names = p.build ? [] : p.items.map((it) => it.name).filter(Boolean)
  return Array.from({ length: n }, (_, i) => `${i + 1}. ${names.length === n ? names[i] : `${t(p.build ? 'Part' : 'Product')} ${i + 1}`}`)
}

/** `load` gets the saved poster page (the engine's webhook; tests give their own). */
export function HandEditor({ post, onClose, load = loadPage }: { post: Post; onClose: () => void; load?: (id: string) => Promise<string> }) {
  const [html, setHtml] = useState<string | null>(null)
  const [error, setError] = useState('')
  const [boxes, setBoxes] = useState<HandBox[] | null>(null)
  const [fix, setFix] = useState('')
  const [parts, setParts] = useState<Record<string, HandPart>>({})
  const [gifts, setGifts] = useState<Record<string, HandGift>>({})
  const [sel, setSel] = useState(0)
  const [busy, setBusy] = useState(false)
  const [width, setWidth] = useState(560)
  const frame = useRef<HTMLIFrameElement>(null)
  const wrap = useRef<HTMLDivElement>(null)
  const drag = useRef<Drag | null>(null)
  const started = useRef(false)
  const mayGift = allowed('designs.gift')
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

  // The page lays its products out for a few seconds after it opens; their boxes are asked for until then.
  useEffect(() => {
    if (!html) return
    let asks = 0
    const onMsg = (e: MessageEvent) => {
      if (e.source !== frame.current?.contentWindow) return
      const d = (e.data || {}) as { type?: string; boxes?: HandBox[]; fix?: string; n?: number }
      if (d.type === 'hello') send({ type: 'boxes' })
      if (d.type === 'boxes' && Array.isArray(d.boxes) && d.boxes.length) {
        setBoxes(d.boxes)
        setFix(String(d.fix || ''))
        if (!started.current) {
          started.current = true
          // What was saved before, when the poster still has the same number of products.
          const h = post.hand
          if (h && h.n === d.boxes.length) {
            setParts(cleanParts(h.parts || {}))
            setGifts(cleanGifts(h.gifts))
          }
        }
      }
    }
    window.addEventListener('message', onMsg)
    const tick = setInterval(() => { if (++asks > 20) clearInterval(tick); else send({ type: 'boxes' }) }, 400)
    return () => { window.removeEventListener('message', onMsg); clearInterval(tick) }
  }, [html, send, post.hand])

  // The person's changes show in the page at once.
  const css = useMemo(() => handCss(parts, Math.max(1, n)), [parts, n])
  useEffect(() => { if (boxes) send({ type: 'css', css }) }, [css, boxes, send])
  useEffect(() => { if (boxes) send({ type: 'gifts', gifts }) }, [gifts, boxes, send])

  const partOf = (i: number): HandPart => parts[String(i + 1)] ?? ZERO
  const setPart = (i: number, q: HandPart) => setParts((was) => {
    const next = { ...was }
    const c = cleanPart(q)
    if (c) next[String(i + 1)] = c
    else delete next[String(i + 1)]
    return next
  })
  const setGift = (i: number, g: string) => setGifts((was) => cleanGifts({ ...was, [String(i + 1)]: g }))
  const change = (f: (q: HandPart) => HandPart) => boxes && setPart(sel, f(partOf(sel)))

  const pagePoint = (e: PEvent) => {
    const r = wrap.current!.getBoundingClientRect()
    return { x: (e.clientX - r.left) / scale, y: (e.clientY - r.top) / scale }
  }
  const down = (kind: Drag['kind'], i: number) => (e: PEvent) => {
    if (!boxes) return
    e.preventDefault()
    e.stopPropagation()
    ;(e.currentTarget as Element).setPointerCapture?.(e.pointerId)
    setSel(i)
    const p = pagePoint(e)
    const q = partOf(i)
    const s = shown(boxes[i], q)
    drag.current = { kind, i, px: p.x, py: p.y, cx: s.cx, cy: s.cy, q }
  }
  const move = (e: PEvent) => {
    const d = drag.current
    if (!d) return
    const p = pagePoint(e)
    if (d.kind === 'move') setPart(d.i, { ...d.q, x: d.q.x + p.x - d.px, y: d.q.y + p.y - d.py })
    else if (d.kind === 'size') {
      const from = Math.hypot(d.px - d.cx, d.py - d.cy) || 1
      setPart(d.i, { ...d.q, s: d.q.s * (Math.hypot(p.x - d.cx, p.y - d.cy) / from) })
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

  const old = post.hand && post.hand.n === n ? post.hand : null
  const dirty = !!boxes && JSON.stringify([cleanParts(parts), cleanGifts(gifts)]) !== JSON.stringify([cleanParts(old?.parts || {}), cleanGifts(old?.gifts)])
  const save = () => {
    if (!boxes) return
    setBusy(true)
    const hand = handFields(parts, n, fix, myId(), myName(), gifts)
    backend.updatePost(post.id, { hand, feedback: 'Redo', ...(post.offer === 'Rejected' ? { offer: '' as const } : {}) })
      .then(() => { showToast(t('Making the design again with your changes')); onClose() }, () => showToast(t('Could not save. Try again.')))
      .finally(() => setBusy(false))
  }

  const names = namesOf(post, n)
  const q = partOf(sel)
  const footer = (
    <>
      <button className="btn btn-primary" disabled={!dirty || busy} onClick={save}><Icon name="check" size={18} />{t('Save and make the design')}</button>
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
              {boxes.map((b, i) => {
                const s = shown(b, partOf(i))
                const on = i === sel
                return (
                  <div key={i} className={`hand-box${on ? ' on' : ''}`} onPointerDown={down('move', i)}
                    style={{ left: (s.cx - s.w / 2) * scale, top: (s.cy - s.h / 2) * scale, width: s.w * scale, height: s.h * scale, transform: `rotate(${s.r}deg)`, zIndex: on ? 20 : 10 + b.z / 100 }}>
                    {on && <>
                      <span className="hand-size" onPointerDown={down('size', i)} aria-label={t('Bigger or smaller')} />
                      <span className="hand-turn" onPointerDown={down('turn', i)} aria-label={t('Turn')} />
                    </>}
                  </div>
                )
              })}
            </div>
          )}
        </div>
        <div className="hand-tools form">
          <p className="hint">{t('Drag a product to move it, pull its corner to make it bigger or smaller, and the round handle to turn it. Arrow keys move it a little.')}</p>
          {n > 1 && (
            <label><span>{t('Product')}</span>
              <select value={sel} onChange={(e) => setSel(Number(e.target.value))}>
                {names.map((nm, i) => <option key={i} value={i}>{nm}</option>)}
              </select>
            </label>
          )}
          {mayGift && (
            <label><span>{t('Show as a gift')}</span>
              <select value={gifts[String(sel + 1)] ?? ''} disabled={!boxes} onChange={(e) => setGift(sel, e.target.value)}>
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
            <button className="btn" disabled={!boxes} onClick={() => change((v) => ({ ...v, s: v.s - SIZE_STEP }))}><Icon name="minus" size={18} />{t('Smaller')}</button>
            <button className="btn" disabled={!boxes} onClick={() => change((v) => ({ ...v, s: v.s + SIZE_STEP }))}><Icon name="plus" size={18} />{t('Bigger')}</button>
          </div>
          <div className="actions">
            <button className="btn" disabled={!boxes} onClick={() => change((v) => ({ ...v, r: v.r - TURN_STEP }))}><Icon name="turnl" size={18} />{t('Turn left')}</button>
            <button className="btn" disabled={!boxes} onClick={() => change((v) => ({ ...v, r: v.r + TURN_STEP }))}><Icon name="redo" size={18} />{t('Turn right')}</button>
          </div>
          {boxes && <p className="muted small" dir="ltr">{Math.round(q.s * 100)}% · {q.r}° · {Math.round(q.x)}, {Math.round(q.y)}</p>}
          <div className="actions">
            <button className="btn btn-ghost" disabled={!boxes || (!parts[String(sel + 1)] && !(mayGift && gifts[String(sel + 1)]))} onClick={() => { setPart(sel, ZERO); if (mayGift) setGift(sel, '') }}>{t('Put this one back')}</button>
            <button className="btn btn-ghost" disabled={!boxes || (!Object.keys(parts).length && !(mayGift && Object.keys(gifts).length))} onClick={() => { setParts({}); if (mayGift) setGifts({}) }}>{t('Put all back')}</button>
          </div>
          <p className="hint">{t('Save makes the poster again with these changes. They stay for later redos too.')}</p>
        </div>
      </div>
    </Sheet>
  )
}
