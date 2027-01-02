import { auth } from './firebase'
import { posterParts } from './bundles'
import type { HandEdit, HandGift, HandPart, HandText, Post, PosterName } from './types'
import GIFT_CODE from '../../n8n/poster/gift-draw.js?raw'
import TEXT_CODE from '../../n8n/poster/hand-text.js?raw'

// "Edit design by hand" (perm designs.hand). The poster workflow saves a copy of every poster page it renders (the
// same HTML it sends to the screenshot service) to Drive (AI Designs / Editable pages). The editor loads that page
// into a frame, so the person sees the real poster, and moves, resizes and turns its products. What they set is
// saved on the post (`hand`) with a Redo; the workflow puts the very same CSS (handCss below, copied word for word
// into n8n/poster/hand-edit-apply.js) into the page before it renders, so the new poster looks like the editor.

/** Limits, the same in the workflow. Moves are page pixels of the 1000 x 1000 poster page. */
export const HAND_LIMITS = { move: 1000, sMin: 0.2, sMax: 3, turn: 180 }

const clampNum = (v: unknown, a: number, b: number, d: number) => {
  const n = Number(v)
  return Number.isFinite(n) ? Math.min(b, Math.max(a, n)) : d
}

/** A product's settings cleaned up and rounded, or null when it is left as the poster made it. */
export function cleanPart(p: Partial<HandPart> | null | undefined): HandPart | null {
  if (!p || typeof p !== 'object') return null
  const L = HAND_LIMITS
  const x = Math.round(clampNum(p.x, -L.move, L.move, 0) * 10) / 10
  const y = Math.round(clampNum(p.y, -L.move, L.move, 0) * 10) / 10
  const s = Math.round(clampNum(p.s, L.sMin, L.sMax, 1) * 1000) / 1000
  const r = Math.round(clampNum(p.r, -L.turn, L.turn, 0) * 10) / 10
  if (!x && !y && s === 1 && !r) return null
  return { x, y, s, r }
}

/** Only the products that were changed, keyed '1'..'8' (their place in the poster's product list). */
export function cleanParts(parts: Record<string, Partial<HandPart> | null | undefined>): Record<string, HandPart> {
  const out: Record<string, HandPart> = {}
  for (let i = 1; i <= 8; i++) {
    const q = cleanPart(parts[String(i)])
    if (q) out[String(i)] = q
  }
  return out
}

/** The products shown as a gift ('ribbon' tied around it, or coming out of a gift 'box'), by their place. */
export function cleanGifts(gifts: Record<string, unknown> | null | undefined): Record<string, HandGift> {
  const out: Record<string, HandGift> = {}
  for (let i = 1; i <= 8; i++) {
    const g = gifts?.[String(i)]
    if (g === 'ribbon' || g === 'box') out[String(i)] = g
  }
  return out
}

/** The products from the back to the front, by their place: only a list with every product once, else none (the poster's own depth). */
export function cleanOrder(order: unknown, n: number): number[] {
  if (n < 2 || n > 8 || !Array.isArray(order) || order.length !== n) return []
  const o = order.map(Number)
  return o.every((v) => Number.isInteger(v) && v >= 1 && v <= n) && new Set(o).size === n ? o : []
}

/** The name block and the price, moved and sized (never turned). */
export function cleanTexts(texts: Partial<Record<string, Partial<HandPart> | null>> | null | undefined): Partial<Record<HandText, HandPart>> {
  const out: Partial<Record<HandText, HandPart>> = {}
  for (const k of ['name', 'price'] as const) {
    const q = cleanPart(texts?.[k] ? { ...texts[k], r: 0 } : null)
    if (q) out[k] = q
  }
  return out
}

const oneLine = (s: unknown) => String(s ?? '').replace(/\s+/g, ' ').trim()
/** Typed lines of a name block that has no product names of its own (a PC build's parts, versions of one product), by the poster's own line. */
export function cleanLines(lines: PosterName[] | null | undefined): PosterName[] {
  const out: PosterName[] = []
  for (const l of lines ?? []) {
    const own = oneLine(l?.for).slice(0, 300), name = oneLine(l?.name).slice(0, 200)
    if (own && name && own !== name && out.length < 10 && !out.some((x) => x.for === own)) out.push({ for: own, name })
  }
  return out
}

/**
 * Product i (its index) one step to the front (1) or the back (-1): past the next product it touches, so every press shows.
 * null when it touches nothing on that side.
 */
export function restack(order: number[], i: number, dir: 1 | -1, touches: (j: number) => boolean): number[] | null {
  const at = order.indexOf(i + 1)
  if (at < 0) return null
  for (let k = at + dir; k >= 0 && k < order.length; k += dir) {
    if (!touches(order[k] - 1)) continue
    const next = order.filter((v) => v !== i + 1)
    next.splice(k, 0, i + 1)
    return next
  }
  return null
}

/**
 * The CSS that moves, sizes and turns the products of a poster page. Individual transform properties (translate,
 * scale, rotate) are used, so the layout's own placement and its own turn of a part (transform) stay as they are.
 * One product: the product (the pieces in its box) turns and grows around its feet; its reflection follows a move to the side
 * or down and a new size; moved up or turned, the reflection is hidden. The shadow stays on top of the podium: it only
 * follows a move to the side and a new size, never up or down (asked 2026-12-21: it went under the podium).
 * Two or more products (and PC builds): each product turns and grows around its middle, and `order` is their depth.
 * The name and the price move under body.hand-text, which n8n/poster/hand-text.js sets once the page has placed its texts.
 */
export function handCss(parts: Record<string, Partial<HandPart> | null | undefined> | null | undefined, n: number, order?: unknown, texts?: Partial<Record<string, Partial<HandPart> | null>> | null): string {
  const P = parts || {}
  const decl = (q: HandPart) => 'translate:' + q.x + 'px ' + q.y + 'px !important;scale:' + q.s + ' !important;rotate:' + q.r + 'deg !important;'
  let css = ''
  if (n <= 1) {
    const q = cleanPart(P['1'])
    if (q) {
      css += '.stage:not(.mstage)>*{' + decl(q) + 'transform-origin:50% 100% !important}'
      css += q.y < -2 || q.r
        ? '.reflclip{display:none !important}'
        : '.reflbox{translate:' + q.x + 'px ' + q.y + 'px !important;scale:' + q.s + ' !important;transform-origin:50% 0 !important}'
      css += '.shadow{translate:' + q.x + 'px 0px !important;scale:' + q.s + ' !important}'
    }
  } else {
    for (let i = 1; i <= Math.min(8, n); i++) {
      const q = cleanPart(P[String(i)])
      if (q) css += '.mstage .pitem:nth-child(' + i + ' of .pitem){' + decl(q) + '}'
    }
    cleanOrder(order, n).forEach((v, i) => { css += '.mstage .pitem:nth-child(' + v + ' of .pitem){z-index:' + (i + 1) + ' !important}' })
  }
  const T = cleanTexts(texts)
  if (T.name) css += 'body.hand-text .name{' + decl(T.name) + '}'
  if (T.price) css += 'body.hand-text .prices{' + decl(T.price) + '}'
  return css
}

/** A product's box on the page as the poster made it (page pixels), with the point it turns and grows around. */
export interface HandBox { left: number; top: number; width: number; height: number; ox: number; oy: number; z: number }

/**
 * The small script put into the page in the editor's frame. The frame has no access to the app (sandbox without
 * same origin), so the two talk by messages: the page answers 'boxes' with each product's box (measured with the
 * hand CSS taken off, after the layout settled) and the AI check's fixes of a PC build, and takes 'css' to show
 * the person's changes at once, 'gifts' to draw ribbons and boxes (n8n/poster/gift-draw.js, the same code as the workflow's)
 * and 'lines' to show typed names (n8n/poster/hand-text.js). 'boxes' also has the name's and the price's box and the name's own lines.
 * 'photo' puts another photo (a data link, '' = the poster's own) in product i: the page's own cut-out and layout scripts are then
 * run again, with the other products left out of the cut, so it is cut, lit, sized and placed as the workflow will do it.
 */
export const FRAME_SCRIPT = `<script>(function(){
var st=document.getElementById('hand-edit');if(!st){st=document.createElement('style');st.id='hand-edit';document.head.appendChild(st);}
function targets(){var m=document.querySelectorAll('.mstage .pitem');if(m.length)return Array.prototype.slice.call(m);var s=document.querySelector('.stage');return s?[s]:[];}
function box(el,one){var im=el.querySelector('img.product'),keep=st.textContent,tf=im?im.style.transform:'';st.textContent='';if(im)im.style.transform='';var r=el.getBoundingClientRect(),b={left:r.left,top:r.top,width:r.width,height:r.height};
if(im&&im.naturalWidth>0&&im.naturalHeight>0&&getComputedStyle(el).transform==='none'||im&&one&&im.naturalWidth>0){var q=im.getBoundingClientRect(),k=Math.min(q.width/im.naturalWidth,q.height/im.naturalHeight),w=im.naturalWidth*k,h=im.naturalHeight*k;b={left:q.left+(q.width-w)/2,top:q.top+q.height-h,width:w,height:h};}
var z=Number(getComputedStyle(el).zIndex)||0,ox=r.left+r.width/2,oy=one?r.top+r.height:r.top+r.height/2;st.textContent=keep;if(im)im.style.transform=tf;
return {left:b.left,top:b.top,width:b.width,height:b.height,ox:ox,oy:oy,z:z};}
function textBox(sel){var el=document.querySelector(sel);if(!el||!el.offsetWidth)return null;var keep=st.textContent,was=el.style.cssText;st.textContent='';
var g=document.createRange();g.selectNodeContents(el.querySelector('.blines')||el);var r=sel==='.name'?g.getBoundingClientRect():el.getBoundingClientRect();
el.style.setProperty('transform','none','important');var o=el.getBoundingClientRect();el.style.cssText=was;st.textContent=keep;
return r.width?{left:r.left,top:r.top,width:r.width,height:r.height,ox:o.left+o.width/2,oy:o.top+o.height/2,z:0}:null;}
function swap(i,src){var el=targets()[i],im=el&&el.querySelector('img.product');if(!im)return;
if(!im.__own)im.__own={src:im.getAttribute('src'),data:im.getAttribute('data-src')};
im.setAttribute('src',src||im.__own.src);if(!src&&im.__own.data)im.setAttribute('data-src',im.__own.data);else im.removeAttribute('data-src');
var rest=Array.prototype.slice.call(document.querySelectorAll('img.mp')).filter(function(m){return m!==im;}),mark='function sync'+'()';
rest.forEach(function(m){m.classList.remove('mp');});
Array.prototype.slice.call(document.scripts).forEach(function(s){if(s.textContent.indexOf(mark)<0)return;var n=document.createElement('script');n.textContent=s.textContent;document.body.appendChild(n);n.remove();});
rest.forEach(function(m){m.classList.add('mp');});}
window.addEventListener('message',function(e){var d=e.data||{};
if(d.type==='photo'){swap(Number(d.i),String(d.src||''));}
if(d.type==='css'){st.textContent=String(d.css||'');}
if(d.type==='gifts'&&window.__gift){window.__gift(d.gifts||{});}
if(d.type==='lines'&&window.__handText){window.__handText(d.lines||[]);}
if(d.type==='boxes'||d.type==='lines'){var t=targets(),one=!document.querySelector('.mstage .pitem');parent.postMessage({type:'boxes',n:t.length,boxes:t.map(function(el){return box(el,one);}),texts:{name:textBox('.name'),price:textBox('.prices')},lines:window.__handLines?window.__handLines():[],fix:window.__BUILD_FIX?JSON.stringify(window.__BUILD_FIX):'',ready:document.readyState==='complete'},'*');}
});
parent.postMessage({type:'hello'},'*');
})();</script>`

/** The PC build layout keeps its parts clear of the spec list; it measures the list where the poster put it, not where a person moved it. */
export const plainSpec = (html: string) => html.replace('r2=sp.getBoundingClientRect()', 'r2=(window.__plain?window.__plain(sp):sp.getBoundingClientRect())')

/** Puts the editor's script, the gift drawing and the text code into a saved poster page (a whole HTML page), instead of the page's own gifts and typed lines. */
export const withFrameScript = (page: string) => {
  const html = plainSpec(page.replace(/<script id="(?:gift|hand-text)-code">[\s\S]*?<\/script>/g, ''))
  const add = `<script id="gift-code">${GIFT_CODE}</script><script id="hand-text-code">${TEXT_CODE}</script>${FRAME_SCRIPT}`
  return html.includes('</body>') ? html.replace('</body>', () => add + '</body>') : html + add
}

// ---------- the engine's webhook (n8n "Static OS - Design page") ----------
const NUDGE = import.meta.env.VITE_ENGINE_NUDGE_URL as string | undefined
const PAGE_URL = NUDGE?.replace(/static-os-nudge$/, 'static-os-design-page')

/** True when this build of the app can open poster pages (not in the demo). */
export const handEditing = (): boolean => !!PAGE_URL && !!auth

/**
 * The saved page of a post's poster, as HTML text. 'missing' when the poster was made before pages were saved
 * (a Redo makes one), or another error text.
 */
export async function loadPage(postId: string): Promise<string> {
  if (!PAGE_URL) throw new Error('no-engine')
  const user = auth?.currentUser
  if (!user) throw new Error('signed-out')
  // A form post is a "simple" request: no extra round trip to ask the engine first.
  const res = await fetch(PAGE_URL, { method: 'POST', body: new URLSearchParams({ token: await user.getIdToken(), id: postId }) })
  const text = await res.text()
  if (res.status === 404) throw new Error('missing')
  if (!res.ok || !/<html/i.test(text.slice(0, 400))) {
    let error = ''
    try { error = String((JSON.parse(text) as { error?: string }).error || '') } catch { /* not JSON */ }
    throw new Error(error || `engine ${res.status}`)
  }
  return text
}

// ---------- another photo of a product (perm designs.photos) ----------
const CUT_URL = NUDGE?.replace(/static-os-nudge$/, 'static-os-cut-photo')
const cuts = new Map<string, Promise<string>>()

/**
 * A photo of static-eg.com without its background, as a data link (n8n "Static OS - Cut photo": the same steps as the poster
 * workflow, a few seconds). `cut` is the photo cut a redo note set for the product. A photo is cut once while the app is open.
 */
export function cutPhoto(url: string, name: string, cut = ''): Promise<string> {
  const key = [url, name, cut].join('\n')
  const had = cuts.get(key)
  if (had) return had
  const work = (async () => {
    const user = auth?.currentUser
    if (!CUT_URL || !user) throw new Error('no-engine')
    const res = await fetch(CUT_URL, { method: 'POST', body: new URLSearchParams({ token: await user.getIdToken(), url, name, cut }), signal: AbortSignal.timeout(90000) })
    const photo = await res.blob()
    if (!res.ok || !/^image\//.test(photo.type) || photo.size < 1000) throw new Error(`engine ${res.status}`)
    return new Promise<string>((done, fail) => {
      const r = new FileReader()
      r.onload = () => done(String(r.result))
      r.onerror = () => fail(new Error('read'))
      r.readAsDataURL(photo)
    })
  })()
  cuts.set(key, work)
  work.catch(() => cuts.delete(key))
  return work
}

/** The products of the poster with a photo of their own, in its order: the parts of a PC build (with their kind), else the items. */
export const posterProducts = (post: Pick<Post, 'build' | 'items'>): { name: string; slot?: string }[] =>
  post.build ? posterParts(post.build).map((p) => ({ name: p.name, slot: p.slot })) : post.items.map((it) => ({ name: it.name }))

/** The photo cut a redo note set for product `i` ('whole', 'main' or ''), so the editor's cut-out is the workflow's. */
export function cutOf(post: Post, i: number): string {
  const part = post.tweaks?.parts?.[posterProducts(post)[i]?.slot ?? `item${i + 1}`] as { cut?: unknown } | undefined
  return typeof part?.cut === 'string' ? part.cut : ''
}

/** The post's fields with the photos chosen in the editor ('1'..'8' -> link), kept where the post editor keeps them. */
export function photoFields(post: Post, photos: Record<string, string>): Partial<Post> {
  const of = (i: number) => photos[String(i + 1)]
  const products = posterProducts(post)
  if (!products.some((_, i) => of(i))) return {}
  if (post.build) return { partPhotos: { ...post.partPhotos, ...Object.fromEntries(products.flatMap((p, i) => (of(i) ? [[p.slot, of(i)]] : []))) } }
  return { items: post.items.map((it, i) => (of(i) ? { ...it, manualPhoto: of(i), nextPhoto: false } : it)) }
}

/** What the person set besides the places of the products. */
export interface HandMore { gifts?: Record<string, unknown>; order?: number[]; texts?: Partial<Record<string, Partial<HandPart>>>; lines?: PosterName[] }

/** The hand edit as it is saved on the post. */
export function handFields(parts: Record<string, Partial<HandPart>>, n: number, fix: string, by: string, byName: string, more: HandMore = {}): HandEdit {
  const gifts = cleanGifts(more.gifts), order = cleanOrder(more.order, n), texts = cleanTexts(more.texts), lines = cleanLines(more.lines)
  // What is not used is left out, so a plain move also saves where the database rules are older than these fields.
  return {
    parts: cleanParts(parts),
    ...(Object.keys(gifts).length ? { gifts } : {}), ...(order.length ? { order } : {}), ...(Object.keys(texts).length ? { texts } : {}), ...(lines.length ? { lines } : {}),
    n: Math.max(1, Math.min(8, Math.round(n))), fix: fix.slice(0, 2000), at: Date.now(), by, byName: byName.slice(0, 200),
  }
}
