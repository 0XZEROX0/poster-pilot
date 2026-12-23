import { doc, getDoc } from 'firebase/firestore'
import { useEffect, useState } from 'react'
import { firestore } from './firebase'

/** A category of static-eg.com. `parent` 0 = a main category. */
export type WebCategory = { id: number; name: string; parent: number }

/** The most categories one product can be given (the database rules hold the same). */
export const WEB_CATS_MAX = 10

const DEMO: WebCategory[] = [
  { id: 674, name: 'PCs', parent: 0 }, { id: 665, name: 'Builds', parent: 674 }, { id: 673, name: 'Bundles', parent: 674 },
  { id: 833, name: 'Offers', parent: 0 }, { id: 19, name: 'PC Components', parent: 0 }, { id: 36, name: 'graphic card', parent: 19 }, { id: 35, name: 'motherboard', parent: 19 },
]
const HOUR = 3600_000
let known: WebCategory[] = []
let knownAt = 0
let loading: Promise<WebCategory[]> | null = null

/** The website's categories: one document the engine refreshes every hour (n8n "Static OS - Website categories"). */
export function loadWebCategories(): Promise<WebCategory[]> {
  if (known.length && Date.now() - knownAt < HOUR) return Promise.resolve(known)
  loading ??= (async () => {
    try {
      const raw: unknown = firestore ? (await getDoc(doc(firestore, 'web', 'categories'))).data()?.items : DEMO
      known = webCategoriesOf(raw)
      knownAt = Date.now()
      return known
    } finally {
      loading = null
    }
  })()
  return loading
}

export function useWebCategories(on: boolean): WebCategory[] {
  const [list, setList] = useState(known)
  useEffect(() => {
    if (!on) return
    let gone = false
    loadWebCategories().then((l) => { if (!gone) setList(l) }).catch(() => {})
    return () => { gone = true }
  }, [on])
  return list
}

export const webCategoriesOf = (raw: unknown): WebCategory[] => (Array.isArray(raw) ? (raw as Record<string, unknown>[]) : [])
  .filter((c) => c && typeof c.id === 'number' && typeof c.name === 'string' && !/^uncategorized$/i.test(c.name))
  .map((c) => ({ id: c.id as number, name: String(c.name).replace(/&amp;/g, '&'), parent: Number(c.parent) || 0 }))

/** Where a category sits, as "PCs › Builds". */
export function webCategoryPath(list: WebCategory[], id: number): string {
  const names: string[] = []
  for (let c = list.find((x) => x.id === id); c && names.length < 5; c = list.find((x) => x.id === c!.parent)) names.unshift(c.name)
  return names.join(' › ')
}

/** The chosen categories in words, for the history. A category not loaded or gone shows its number. */
export const webCatsText = (ids: number[] | undefined, list: WebCategory[] = known) => (ids ?? []).map((id) => webCategoryPath(list, id) || `#${id}`).join(', ')
