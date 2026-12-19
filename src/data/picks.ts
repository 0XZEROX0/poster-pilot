/**
 * Filters that take several choices. A filter's value stays one string (so useKept and every page keep working):
 * '' means everything, otherwise the chosen values joined by an invisible separator. A value with one choice is
 * just that choice, the same string it always was.
 */
export const PICK_SEP = '\u001f'

/** The chosen values ([] = everything). */
export const picksOf = (v: string): string[] => (v ? v.split(PICK_SEP).filter(Boolean) : [])

/** The value for a list of choices. */
export const picksValue = (list: string[]): string => [...new Set(list.filter(Boolean))].join(PICK_SEP)

/** Whether `x` passes the filter: nothing chosen, or `x` is one of the choices. */
export const picked = (v: string, x: string): boolean => !v || picksOf(v).includes(x)

/** Whether something passes the filter when a choice is a rule rather than a plain value (a price band, a status…). */
export const pickAny = (v: string, test: (choice: string) => boolean): boolean => !v || picksOf(v).some(test)

/** Adds or takes away one choice. '' (the "All" choice) clears the filter. */
export const togglePick = (v: string, x: string): string => {
  if (!x) return ''
  const list = picksOf(v)
  return picksValue(list.includes(x) ? list.filter((y) => y !== x) : [...list, x])
}

/** Keeps only the choices that still exist (a category that is gone, a person who left). */
export const keepPicks = (v: string, ok: (x: string) => boolean): string => picksValue(picksOf(v).filter(ok))

/** The one choice when exactly one is chosen, else ''. For pages that do more with a single choice (like Prices with one category). */
export const onlyPick = (v: string): string => { const l = picksOf(v); return l.length === 1 ? l[0] : '' }
