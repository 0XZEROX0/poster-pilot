import { auth } from './firebase'
import type { HandEdit, HandGift, HandPart } from './types'
import GIFT_CODE from '../../n8n/poster/gift-draw.js?raw'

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

/**
 * The CSS that moves, sizes and turns the products of a poster page. Individual transform properties (translate,
 * scale, rotate) are used, so the layout's own placement and its own turn of a part (transform) stay as they are.
 * One product: the product (the pieces in its box) turns and grows around its feet; its reflection follows a move to the side
 * or down and a new size; moved up or turned, the reflection is hidden. The shadow stays on top of the podium: it only
 * follows a move to the side and a new size, never up or down (asked 2026-12-21: it went under the podium).
 * Two or more products (and PC builds): each product turns and grows around its middle.
 */
export function handCss(parts: Record<string, Partial<HandPart> | null | undefined> | null | undefined, n: number): string {
  const P = parts || {}
  const decl = (q: HandPart) => 'translate:' + q.x + 'px ' + q.y + 'px !important;scale:' + q.s + ' !important;rotate:' + q.r + 'deg !important;'
  let css = ''
  if (n <= 1) {
    const q = cleanPart(P['1'])
    if (!q) return ''
    css += '.stage:not(.mstage)>*{' + decl(q) + 'transform-origin:50% 100% !important}'
    css += q.y < -2 || q.r
      ? '.reflclip{display:none !important}'
      : '.reflbox{translate:' + q.x + 'px ' + q.y + 'px !important;scale:' + q.s + ' !important;transform-origin:50% 0 !important}'
    css += '.shadow{translate:' + q.x + 'px 0px !important;scale:' + q.s + ' !important}'
  } else {
    for (let i = 1; i <= Math.min(8, n); i++) {
      const q = cleanPart(P[String(i)])
      if (q) css += '.mstage .pitem:nth-child(' + i + ' of .pitem){' + decl(q) + '}'
    }
  }
  return css
}

/** A product's box on the page as the poster made it (page pixels), with the point it turns and grows around. */
export interface HandBox { left: number; top: number; width: number; height: number; ox: number; oy: number; z: number }

/**
 * The small script put into the page in the editor's frame. The frame has no access to the app (sandbox without
 * same origin), so the two talk by messages: the page answers 'boxes' with each product's box (measured with the
 * hand CSS taken off, after the layout settled) and the AI check's fixes of a PC build, and takes 'css' to show
 * the person's changes at once, and 'gifts' to draw ribbons and boxes (n8n/poster/gift-draw.js, the same code as the workflow's).
 */
export const FRAME_SCRIPT = `<script>(function(){
var st=document.getElementById('hand-edit');if(!st){st=document.createElement('style');st.id='hand-edit';document.head.appendChild(st);}
function targets(){var m=document.querySelectorAll('.mstage .pitem');if(m.length)return Array.prototype.slice.call(m);var s=document.querySelector('.stage');return s?[s]:[];}
function box(el,one){var im=el.querySelector('img.product'),keep=st.textContent,tf=im?im.style.transform:'';st.textContent='';if(im)im.style.transform='';var r=el.getBoundingClientRect(),b={left:r.left,top:r.top,width:r.width,height:r.height};
if(im&&im.naturalWidth>0&&im.naturalHeight>0&&getComputedStyle(el).transform==='none'||im&&one&&im.naturalWidth>0){var q=im.getBoundingClientRect(),k=Math.min(q.width/im.naturalWidth,q.height/im.naturalHeight),w=im.naturalWidth*k,h=im.naturalHeight*k;b={left:q.left+(q.width-w)/2,top:q.top+q.height-h,width:w,height:h};}
var ox=r.left+r.width/2,oy=one?r.top+r.height:r.top+r.height/2;st.textContent=keep;if(im)im.style.transform=tf;
return {left:b.left,top:b.top,width:b.width,height:b.height,ox:ox,oy:oy,z:Number(getComputedStyle(el).zIndex)||0};}
window.addEventListener('message',function(e){var d=e.data||{};
if(d.type==='css'){st.textContent=String(d.css||'');}
if(d.type==='gifts'&&window.__gift){window.__gift(d.gifts||{});}
if(d.type==='boxes'){var t=targets(),one=!document.querySelector('.mstage .pitem');parent.postMessage({type:'boxes',n:t.length,boxes:t.map(function(el){return box(el,one);}),fix:window.__BUILD_FIX?JSON.stringify(window.__BUILD_FIX):'',ready:document.readyState==='complete'},'*');}
});
parent.postMessage({type:'hello'},'*');
})();</script>`

/** Puts the editor's script and the gift drawing into a saved poster page (a whole HTML page), instead of the page's own gifts. */
export const withFrameScript = (page: string) => {
  const html = page.replace(/<script id="gift-code">[\s\S]*?<\/script>/g, '')
  const add = `<script id="gift-code">${GIFT_CODE}</script>${FRAME_SCRIPT}`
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

/** The hand edit as it is saved on the post. */
export function handFields(parts: Record<string, Partial<HandPart>>, n: number, fix: string, by: string, byName: string, gifts: Record<string, unknown> = {}): HandEdit {
  const g = cleanGifts(gifts)
  // Without a gift the field is left out, so it also saves where the database rules are older than gifts.
  return { parts: cleanParts(parts), ...(Object.keys(g).length ? { gifts: g } : {}), n: Math.max(1, Math.min(8, Math.round(n))), fix: fix.slice(0, 2000), at: Date.now(), by, byName: byName.slice(0, 200) }
}
