import { buildCaption, isOffPlanner, isOverUnposted, onFacebook, problemOf, stageOf, whenOf } from './logic'
import type { CaptionTemplate, Post, PostMedia } from './types'

// "Post together" (asked 2026-12-01): several approved designs (for example the same product in 4 colours) go out as one
// post: one Facebook album and one Instagram carousel. The app makes a photo post (kind 'image', `albumOf` = the designs)
// whose photos are the designs' posters, so the "Text, photo and video posts" workflow posts it like any photo post.
// The designs themselves get `album` = that post's id and lose their time, so they are never posted on their own.
// While the photo post exists they are hidden from the Planner; deleting it brings them back.

/** Facebook albums and Instagram carousels take up to 10 photos. */
export const MAX_TOGETHER = 10

/** The Google Drive file id in a poster link (drive.google.com/file/d/ID/... or ...?id=ID), or ''. */
export function driveIdOf(link: string): string {
  const m = link.match(/drive\.google\.com\/file\/d\/([\w-]{20,80})/) ?? link.match(/[?&]id=([\w-]{20,80})/) ?? link.match(/googleusercontent\.com\/d\/([\w-]{20,80})/)
  return m ? m[1] : ''
}

/** The photos a design brings to a post together: its poster, or the photos of a photo post. */
export function photosOf(p: Post): PostMedia[] {
  if (p.kind === 'image') return (p.media ?? []).filter((m) => m.type === 'image')
  if (p.kind) return []
  const id = driveIdOf(p.posterUrl)
  return id ? [{ id, type: 'image' }] : []
}

/** Approved and still movable: on the schedule, or held back by a publishing problem a new time can fix. Not the post of a finished offer. */
export function movable(p: Post): boolean {
  if (isOffPlanner(p)) return false
  const stage = stageOf(p)
  if (stage === 'scheduled') return true
  const kind = problemOf(p)?.kind
  return stage === 'fix' && p.feedback === 'Done' && (kind === 'facebook' || kind === 'instagram')
}

/**
 * The Planner's two lists, so the dashboard counts the same posts the Planner shows: approved designs with no time yet,
 * and the ones on the schedule (not out yet). Designs that went into a "Post together" post are left out: they go out with it.
 */
export function plannerLists(posts: Post[]): { waiting: Post[]; coming: Post[] } {
  const waiting: Post[] = []
  const coming: Post[] = []
  for (const p of posts) {
    if (!movable(p) || inAlbum(p, posts)) continue
    if (whenOf(p)) coming.push(p)
    else waiting.push(p)
  }
  return { waiting, coming }
}

/** True while the "Post together" post this design went into still exists: the design is not shown or posted on its own. */
export function inAlbum(p: Post, posts: Post[]): boolean {
  return Boolean(p.album) && posts.some((x) => x.id === p.album)
}

/** An approved design, not out yet, with a poster or photos, that can go into a post together. */
export function canGoTogether(p: Post): boolean {
  if (p.albumOf?.length || p.takeDown || isOverUnposted(p)) return false
  const stage = stageOf(p)
  const fixable = stage === 'fix' && p.feedback === 'Done' && ['facebook', 'instagram'].includes(problemOf(p)?.kind ?? '')
  if (stage !== 'scheduled' && !fixable) return false
  if (/^published/i.test(p.fbStatus.trim()) || /^(published|posted)/i.test(p.igStatus.trim())) return false
  return photosOf(p).length > 0
}

/** True when the design is on Facebook's schedule: it is taken off first (Cancel), then left without a time. */
export const needsCancel = (p: Post) => onFacebook(p) && !/^published/i.test(p.fbStatus.trim())

/**
 * One caption for the designs posted together: each design's own lines (name, price) one after the other, then the
 * lines all their captions end with (the shop's address, website and phones) once.
 */
export function togetherCaption(posts: Post[], templates: CaptionTemplate[]): string {
  // The same caption twice (the same product and price) is written once.
  const captions = [...new Set(posts.map((p) => (p.caption.trim() || (p.kind ? '' : buildCaption(p, templates))).trim()).filter(Boolean))]
    .map((c) => c.split('\n'))
  if (!captions.length) return ''
  if (captions.length === 1) return captions[0].join('\n')
  // The lines every caption ends with, compared without spaces at the ends.
  let tail = 0
  const shortest = Math.min(...captions.map((c) => c.length))
  // A listed product (🔵 or 🟠, not the price) is never shared: two builds with the same last part both keep it.
  const product = (line: string) => /^(🔵|🟠)/u.test(line.trim()) && !/^(🔵|🟠)\s*[\d,٬]+\s*EGP$/u.test(line.trim())
  while (tail < shortest && !product(captions[0][captions[0].length - 1 - tail]) && captions.every((c) => c[c.length - 1 - tail].trim() === captions[0][captions[0].length - 1 - tail].trim())) tail++
  // A caption that is all shared lines keeps its last line as its own text.
  if (tail === shortest) tail = Math.max(0, shortest - 1)
  const own = captions.map((c) => c.slice(0, c.length - tail).join('\n').trim()).filter(Boolean)
  const unique = [...new Set(own)]
  const footer = captions[0].slice(captions[0].length - tail).join('\n').trim()
  // One line each (same price: only the names differ) reads as a list; longer parts get a blank line between them.
  const own1 = unique.every((x) => !x.includes('\n'))
  return [unique.join(own1 ? '\n' : '\n\n'), footer].filter(Boolean).join(own1 ? '\n' : '\n\n')
}
