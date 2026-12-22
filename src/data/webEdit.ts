import { auth } from './firebase'

// Fix a product's page on static-eg.com without making it again (n8n "Static OS - Website page edit",
// webhook static-os-webpage-edit). The engine checks the person's role on every call:
//   read            any of prices.webpage.photos / .seo / .text
//   photos, upload, linkread, linkadd  prices.webpage.photos  "Change website photos"
//   seo             prices.webpage.seo     "Change website title and SEO"
//   rewrite         prices.webpage.text    "Rewrite website text"
// and Edit prices for every change. Nothing is kept in the database: the website is the only copy.

const NUDGE = import.meta.env.VITE_ENGINE_NUDGE_URL as string | undefined
const EDIT_URL = NUDGE?.replace(/static-os-nudge$/, 'static-os-webpage-edit')

export const WEB_FIX_PERMS = ['prices.webpage.photos', 'prices.webpage.seo', 'prices.webpage.text'] as const

export interface WebPhoto { id: number; src: string; alt?: string }
/** The page as the website has it now. */
export interface WebPageNow {
  id: number
  name: string
  slug: string
  status: string
  permalink?: string
  images: WebPhoto[]
  focus: string
  seoTitle: string
  metaDesc: string
  /** The start of the description, as plain text. */
  text: string
  words: number
}
export interface WebSeo { name: string; slug: string; focus: string; seoTitle: string; metaDesc: string }

/** True when this build of the app can reach the engine (not in the demo). */
export const webFixing = (): boolean => !!EDIT_URL && !!auth

async function ask(action: string, id: number, fields: Record<string, string> = {}): Promise<{ product: WebPageNow; found: string[] }> {
  if (!EDIT_URL) throw new Error('no-engine')
  const user = auth?.currentUser
  if (!user) throw new Error('signed-out')
  // A form post is a "simple" request: no extra round trip to ask the engine first.
  const res = await fetch(EDIT_URL, { method: 'POST', body: new URLSearchParams({ token: await user.getIdToken(), action, id: String(id), ...fields }) })
  const text = await res.text()
  let data: { ok?: boolean; error?: string; product?: WebPageNow; found?: string[] } = {}
  try { data = JSON.parse(text) } catch { /* not JSON */ }
  if (!res.ok || !data.ok || !data.product) throw new Error(data.error || (res.status === 404 ? 'This page is no longer on the website.' : `engine ${res.status}`))
  return { product: { ...data.product, images: data.product.images ?? [] }, found: data.found ?? [] }
}
const call = async (action: string, id: number, fields: Record<string, string> = {}) => (await ask(action, id, fields)).product

/** The page's photos, title, SEO and the start of its text. */
export const readWebPage = (id: number) => call('read', id)
/** Keeps these photos, in this order (the first is the main photo). Photos left out are taken off the page. */
export const saveWebPhotos = (id: number, order: number[]) => call('photos', id, { order: order.join(',') })
/** Adds a photo (a data: URL), as the main photo or at the end. */
export const uploadWebPhoto = (id: number, file: string, main: boolean) => call('upload', id, { file, main: main ? '1' : '0' })
/** The product photos found on a page (the maker's page or a shop page), to tick which ones to add. */
export const findLinkPhotos = async (id: number, link: string) => (await ask('linkread', id, { link })).found
/**
 * Adds the ticked photos from their links (the website downloads them), as main photos or at the end. With `replace`
 * they become the page's only photos (the old ones leave the page; they stay in the website's media library).
 */
/** mix: a power supply photo to put beside the case in the main photo (combos), made by n8n. */
/** onStatic: each photo is put on the Static background (as the page maker does). */
export const addLinkPhotos = (id: number, urls: string[], main: boolean, replace = false, mix = '', onStatic = true) =>
  call('linkadd', id, { urls: urls.join('\n'), main: main ? '1' : '0', replace: replace ? '1' : '0', onStatic: onStatic ? '1' : '0', ...(mix ? { mix } : {}) })
/** Saves the title, link and Rank Math fields. */
export const saveWebSeo = (id: number, seo: WebSeo) => call('seo', id, { ...seo })
/** Has the description written again by AI, with what to change. Photos and specs stay. */
export const rewriteWebText = (id: number, note: string) => call('rewrite', id, { note })

/** A website photo is sent as JPEG at most 2000 px on its long side. */
export const PHOTO_MAX = 2000
export function fitSize(w: number, h: number, max = PHOTO_MAX): { w: number; h: number } {
  const k = Math.min(1, max / Math.max(w, h, 1))
  return { w: Math.max(1, Math.round(w * k)), h: Math.max(1, Math.round(h * k)) }
}

/** Reads a picked file into a JPEG data URL (white behind see-through parts), resized to fit PHOTO_MAX. */
export async function photoData(file: File): Promise<string> {
  const url = URL.createObjectURL(file)
  try {
    const img = await new Promise<HTMLImageElement>((ok, bad) => {
      const i = new Image()
      i.onload = () => ok(i)
      i.onerror = () => bad(new Error('Not a photo'))
      i.src = url
    })
    const { w, h } = fitSize(img.naturalWidth, img.naturalHeight)
    const c = document.createElement('canvas')
    c.width = w
    c.height = h
    const g = c.getContext('2d')!
    g.fillStyle = '#fff'
    g.fillRect(0, 0, w, h)
    g.drawImage(img, 0, 0, w, h)
    return c.toDataURL('image/jpeg', 0.9)
  } finally {
    URL.revokeObjectURL(url)
  }
}

/** Moves the photo at `from` to the front (main photo). */
export const asMain = (ids: number[], id: number): number[] => [id, ...ids.filter((x) => x !== id)]
/** Moves a photo one place earlier (-1) or later (+1). */
export function moveBy(ids: number[], id: number, by: -1 | 1): number[] {
  const i = ids.indexOf(id)
  const j = i + by
  if (i < 0 || j < 0 || j >= ids.length) return ids
  const out = [...ids]
  ;[out[i], out[j]] = [out[j], out[i]]
  return out
}
