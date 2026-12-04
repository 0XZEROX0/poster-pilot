import { useState } from 'react'

/**
 * Filters, searches and sorts that stay as they were when someone opens another page and comes back.
 * Kept in this tab's sessionStorage (no database reads or writes); a new tab, or closing the app, starts fresh.
 * When storage is blocked they are kept in memory for as long as the page is open.
 */
const PREFIX = 'posterpilot.keep.'
const memory = new Map<string, string>()

export function readKept<T>(key: string, fallback: T, ok?: (v: unknown) => boolean): T {
  let raw: string | null | undefined
  try {
    raw = sessionStorage.getItem(PREFIX + key)
  } catch {
    raw = undefined
  }
  if (raw === undefined || raw === null) raw = memory.get(key) ?? null
  if (raw === null) return fallback
  try {
    const v = JSON.parse(raw) as unknown
    if (v === null || typeof v !== typeof fallback) return fallback
    return ok && !ok(v) ? fallback : (v as T)
  } catch {
    return fallback
  }
}

export function writeKept(key: string, value: unknown) {
  const raw = JSON.stringify(value)
  memory.set(key, raw)
  try {
    sessionStorage.setItem(PREFIX + key, raw)
  } catch {
    // Kept in memory only.
  }
}

/** Prices shows only these products ("category/product"), as sent in a task. Works whether Prices is open or not. */
export function showOnlyProducts(ids: string[]) {
  writeKept('prices.only', ids)
  writeKept('prices.cat', '')
  writeKept('prices.search', '')
  dispatchEvent(new CustomEvent('pp:prices-only', { detail: ids }))
}

/** HR opens on this section (a penalty notification opens My attendance). Works whether HR is open or not. */
export function showHrSection(section: string) {
  writeKept('hr.section', section)
  dispatchEvent(new CustomEvent('pp:hr-section', { detail: section }))
}

/** Every kept filter is dropped, so the next person on this device starts with clean pages. */
export function forgetKept() {
  memory.clear()
  try {
    for (let i = sessionStorage.length - 1; i >= 0; i--) {
      const k = sessionStorage.key(i)
      if (k?.startsWith(PREFIX)) sessionStorage.removeItem(k)
    }
  } catch {
    // Nothing kept in storage.
  }
}

/** Like useState, but the value is still there after leaving the page and coming back. `ok` throws out a stale value. */
export function useKept<T>(key: string, initial: T, ok?: (v: unknown) => boolean) {
  const [value, setValue] = useState<T>(() => readKept(key, initial, ok))
  const set = (next: T) => {
    setValue(next)
    writeKept(key, next)
  }
  return [value, set] as const
}
