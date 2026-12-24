import type { Post } from './types'

/**
 * Whether two field values are the same, whatever order their keys come in: the database may give the same product or
 * build part back with its keys in another order, and that is not a change. A key set to undefined counts as missing.
 */
export function same(a: unknown, b: unknown): boolean {
  if (Object.is(a, b)) return true
  if (typeof a !== 'object' || typeof b !== 'object' || !a || !b || Array.isArray(a) !== Array.isArray(b)) return false
  const x = a as Record<string, unknown>, y = b as Record<string, unknown>
  if (Array.isArray(a) && a.length !== (b as unknown[]).length) return false
  return [...new Set([...Object.keys(x), ...Object.keys(y)])].every((k) => same(x[k], y[k]))
}

/**
 * The open editor's draft after the post changed underneath it (the engine, or someone else): fields the person did
 * not touch follow the post, so saving never sends back an old value they never typed; what they changed stays theirs.
 */
export function followPost(draft: Post, base: Post, post: Post): Post {
  const out: Record<string, unknown> = { ...post }
  const d = draft as unknown as Record<string, unknown>, b = base as unknown as Record<string, unknown>
  for (const k of new Set([...Object.keys(d), ...Object.keys(b)])) if (!same(d[k], b[k])) out[k] = d[k]
  return out as unknown as Post
}

/** The fields the poster is made from. Anything else (the caption, its style, the time, the comment...) keeps the design. */
const POSTER_FIELDS = ['priceBefore', 'priceAfter', 'style', 'items', 'build', 'title', 'partPhotos', 'posterNames'] as const satisfies readonly (keyof Post)[]
export const changesPoster = (patch: Partial<Post>) => POSTER_FIELDS.some((k) => k in patch)
