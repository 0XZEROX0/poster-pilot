import { PICK_SEP, picksOf } from '../data/picks'
import { useWebCategories, WEB_CATS_MAX, webCategoryPath } from '../data/webCats'
import { t } from '../i18n'
import { FindPick, showToast } from './ui'

/**
 * The website categories a product goes in (perm 'web.cats'): a drop-down where several can be ticked. Nothing ticked =
 * "Automatic", the category Static OS picks by itself. The first one ticked is the main category for search engines.
 */
export function WebCatsPick({ value, auto, disabled, onChange }: { value: number[]; auto: string; disabled?: boolean; onChange: (ids: number[]) => void }) {
  const list = useWebCategories(true)
  const options = list.map((c) => ({ value: String(c.id), label: webCategoryPath(list, c.id) })).sort((a, b) => a.label.localeCompare(b.label))
  // A chosen category the list does not have (not loaded yet, or gone from the website) stays until someone unticks it.
  for (const id of value) if (!list.some((c) => c.id === id)) options.push({ value: String(id), label: `#${id}` })
  const change = (v: string) => {
    const ids = picksOf(v).map(Number)
    if (ids.length > WEB_CATS_MAX) return showToast(t('Choose up to 10 categories.'))
    onChange(ids)
  }
  return (
    <div className="web-cats">
      <FindPick form several label={t('Website categories')} value={value.join(PICK_SEP)} disabled={disabled} onChange={change} options={[{ value: '', label: auto }, ...options]} />
      <span className="hint">{t('Tick one or more. The first one you tick is the main category. Automatic lets Static OS choose.')}</span>
    </div>
  )
}
