import { itemName } from './logic'
import type { Post, PosterName, PostItem } from './types'

// The name each product gets on its poster. The automatic name is worked out here the same way as the poster workflow
// does (n8n/poster/multi-item-layout.js `shorten`, apply-fixed-layout.js `tidy` and `noKind`), so the editor can show it before the
// poster is made. tests/poster-names.test.ts checks that both give the same names.

const SPEC_WORD = /^(?:\d{2}(?:\.\d)?(?:″|”|"|''|in|inch)|\d{2,3}hz|\d+(?:\.\d+)?ms|qhd|fhd|uhd|wqhd|uwqhd|4k|2k|ips|va|tn|oled|qd-oled|w-?oled)$/i
const isCard = (s: string) => /\b(?:rtx|gtx|rx|arc|geforce|radeon)\b/i.test(s) && !/\b(?:laptop|notebook|ssd|nvme|ddr[345]|ryzen|core)\b/i.test(s)
const CARD_KEEP = /^(?:rtx|gtx|rx|arc|ti|xt|xtx|gre|super|[ab]?\d{3,4}(?:ti|xt|xtx)?|[([]?\d{1,2}GB?[)\]]?,?)$/i
const CARD_DROP = [/^[([]?G?DDR\d\w*[)\]]?,?$/i, /^(?:graphics?|video|vga|cards?|edition)$/i]

function fitWords(words: string[], max: number): string[] {
  if (words.length <= max || !isCard(words.join(' '))) return words.slice(0, max)
  let w = words.join(' ').replace(/\b(\d{1,2})\s+(GB?)\b/gi, '$1$2').split(' ')
  for (const re of CARD_DROP) if (w.length > max) w = w.filter((x) => !re.test(x))
  for (let i = w.length - 1; i > 0 && w.length > max; i--) if (!CARD_KEEP.test(w[i])) w.splice(i, 1)
  return w.slice(0, max)
}

/** A name on a poster with more than one product: no spec words, at most 7 words, never ending on a dash or half a phrase. */
export function shorten(raw: string): string {
  const words = raw.replace(/\bfast\s+ips\b/gi, 'IPS').replace(/\s+/g, ' ').trim().split(' ')
  return fitWords(words.filter((w, i) => !(i >= 2 && SPEC_WORD.test(w))), 7).join(' ')
    .replace(/[\s,\-/|+]+$/, '').replace(/(?:[\s,\-\u2013\u2014/|]+(?:up|to|with|for|and|of)?)+$/i, '')
}

/** The name without 'PC build:' / 'Bundle:' in front. */
function noKind(s: string): string {
  const rest = s.replace(/^\s*(?:pc\s*builds?|bundles?|تجميعة|باندل)(?=[\s:\-\u2013\u2014|]|$)\s*[:\-\u2013\u2014|]*\s*/i, '')
  return rest.trim() ? rest : s
}

// A monitor (user, 2026-12-26): the model, and under it on the poster its specs in a fixed order: size, resolution, panel, Hz, ms.
// The same as monSplit in n8n/poster/apply-fixed-layout.js.
const MON_SPECS = [
  /(?<![\d.])\d{2}(?:\.\d)?\s*-?\s*(?:″|”|"|''|′′|inch\b|in\b)/gi,
  /\b(?:UWQHD|WQHD|QHD|2K|4K|UHD|FHD|Full\s?HD)\b/gi,
  /\b(?:(?:SS|Fast|Rapid|Nano)[\s-]+)?(?:QD[\s-]?OLED|W-?OLED|OLED|Mini[\s-]?LED|IPS|VA|TN)\b/gi,
  /\b\d{2,3}\s*hz\b/gi,
  /\b\d+(?:\.\d+)?\s*ms\b/gi,
]
const MON_PIXELS = /\b(?:\d{3,4}\s*[x×]\s*\d{3,4}|(?:1080|1440|2160)p)\b/gi
const MON_SAY: ((s: string) => string)[] = [
  (s) => `${parseFloat(s)}"`,
  (s) => (/^full/i.test(s) ? 'FHD' : s.replace(/\s/g, '').toUpperCase().replace(/[X×]/, 'x').replace(/P$/, 'p')),
  (s) => s.toUpperCase().replace(/^(FAST|RAPID|NANO)\b/, (w) => w[0] + w.slice(1).toLowerCase()).replace(/^MINI/, 'Mini').replace(/^QD OLED/, 'QD-OLED'),
  (s) => `${parseInt(s, 10)}Hz`,
  (s) => `${parseFloat(s)}ms`,
]
export function monitorName(raw: string): { model: string; specs: string } {
  let model = raw.replace(/\s+/g, ' ').trim()
  const take = (re: RegExp) => { const hit = model.match(re) ?? []; model = model.replace(re, ' '); return [...hit] }
  const found = MON_SPECS.map(take)
  const pixels = take(MON_PIXELS)
  if (!found[1].length) found[1] = pixels.slice(0, 1)
  const specs = found.map((hit, i) => (i === 2 ? hit : hit.slice(0, 1)).map(MON_SAY[i]).join(' ')).filter(Boolean).join(' ')
  model = model.replace(/[([]\s*[)\]]/g, ' ').replace(/\s+/g, ' ').replace(/(?:[\s,\-\u2013\u2014/|]+(?:up|to|with|for|and|of)?)+$/i, '').trim()
  return { model, specs }
}
/** A screen itself, not an arm or a stand for one. */
export const isMonitor = (it: Pick<PostItem, 'category' | 'name'>) => /monitor/i.test(it.category) && !/\b(?:arm|stand|mount|holder)\b/i.test(it.name)

const clean = (s: string) => s.replace(/\s+/g, ' ').trim()
const key = (s: string) => clean(s).toLowerCase()

/** The name the poster shows for item i when nobody typed one. A product alone on its poster keeps its whole name. */
export const autoPosterName = (items: PostItem[], i: number) => {
  const full = clean(itemName(items[i]))
  if (isMonitor(items[i])) {
    const m = monitorName(items.length > 1 ? full : noKind(full))
    return clean(`${items.length > 1 ? shorten(m.model) : m.model} ${m.specs}`)
  }
  return items.length > 1 ? shorten(full) : clean(noKind(full))
}

type Named = Pick<Post, 'items' | 'posterNames'>
/** The name in the editor's box for item i: the typed one (also while it is empty), else the automatic one. */
export const posterNameOf = (p: Named, i: number) =>
  p.posterNames?.find((x) => key(x.for) === key(itemName(p.items[i])))?.name ?? autoPosterName(p.items, i)

/** The list with item i's name typed (as typed, so a space at the end can be typed), or back to automatic (null). */
export function setPosterName(p: Named, i: number, name: string | null): PosterName[] {
  const own = clean(itemName(p.items[i]))
  const rest = (p.posterNames ?? []).filter((x) => key(x.for) !== key(own))
  return name === null ? rest : [...rest, { for: own, name }]
}

/** What is saved: in the order of the products, without empty names, automatic names and products no longer in the post. */
export function cleanPosterNames(p: Named): PosterName[] {
  const out: PosterName[] = []
  p.items.forEach((it, i) => {
    const own = clean(itemName(it))
    const name = clean(p.posterNames?.find((x) => key(x.for) === key(own))?.name ?? '')
    if (name && name !== autoPosterName(p.items, i) && !out.some((x) => key(x.for) === key(own))) out.push({ for: own, name })
  })
  return out
}
