import type { PriceCategory } from './prices'
import type { Post } from './types'

// Which website page goes in a post's first comment by itself. The first comment is on by default: a post whose comment
// nobody set or turned off gets its product's page as the first comment when it is approved with a date and time.

const norm = (s: string) => s.replace(/\s+/g, ' ').trim().toLowerCase()

export type ProductLink = { name: string; id: number; url: string }

/** The products' pages on static-eg.com, from their confirmed links in the price list: the post's own products, and a PC build's other parts. */
export function productLinks(post: Pick<Post, 'items' | 'build'>, cats: PriceCategory[]): { own: ProductLink[]; parts: ProductLink[] } {
  const mine = new Set(post.items.map((it) => norm(it.name)))
  const others = new Set((post.build?.parts ?? []).map((l) => norm(l.name)).filter((n) => n && !mine.has(n)))
  const own: ProductLink[] = [], parts: ProductLink[] = []
  for (const c of cats) for (const it of c.items) {
    if (!it.web?.ok) continue
    const n = norm(it.name)
    const list = mine.has(n) ? own : others.has(n) ? parts : null
    list?.push({ name: it.name, id: it.web.id, url: it.web.url ?? '' })
  }
  return { own, parts }
}

/** The offer's own page on the website ("Also add to the website"), when it is there. */
export const offerPage = (post: Pick<Post, 'webLink' | 'webAdd'>) => (post.webLink && (post.webAdd === 'live' || post.webAdd === 'scheduled') ? post.webLink : '')

/** The one link a post's comment gets by itself: its offer page, else its product's page. '' when there is none, or several to choose from. */
export function defaultLinkOf(post: Pick<Post, 'items' | 'build' | 'webLink' | 'webAdd'>, own: { url: string }[]): string {
  const urls = [...new Set(own.map((l) => l.url).filter(Boolean))]
  return offerPage(post) || (urls.length === 1 && own.every((l) => l.url) ? urls[0] : '')
}

/** Nobody set this post's first comment or turned it off yet. A post already out, or one with no products, never gets one by itself. */
export const commentUndecided = (p: Pick<Post, 'firstComment' | 'commentState' | 'kind' | 'fbStatus' | 'fbPostId'>) =>
  p.firstComment === undefined && !p.commentState && !p.kind && !/^published/i.test(p.fbStatus.trim())

/** True when this change leaves the post approved with a date and time (or posts it now), so its default comment is set now. */
export function commentDueNow(before: Post | undefined, patch: Partial<Post>): boolean {
  if (!before || 'firstComment' in patch || !commentUndecided(before)) return false
  if (!('feedback' in patch || 'postDate' in patch || 'postTime' in patch || 'postNow' in patch)) return false
  const p = { ...before, ...patch }
  return p.feedback === 'Done' && Boolean(p.postDate && p.postTime)
}
