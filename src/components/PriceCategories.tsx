import { useState } from 'react'
import { categoryNameProblem, cleanCategoryName, prices, type PriceCategory } from '../data/prices'
import { t, tn } from '../i18n'
import { Sheet } from './Sheet'
import { Chip, Icon, showToast } from './ui'

// Prices > Categories (perm 'prices.categories'): add a category, rename one, delete an empty one.
// A category keeps its id when renamed, so the Builder, offers, sales, costs, the competitor check and the
// website sync, which all go by the id, keep working. A category with products cannot be deleted: its
// products are moved first (open a product and change its Category), so nothing is lost by mistake.

const fail = (e: unknown) => showToast((e as { code?: string }).code === 'permission-denied' ? t('Your role does not allow this.') : t('Could not save. Check the connection.'))

export function CategoriesSheet({ cats, onClose, onAdded }: { cats: PriceCategory[]; onClose: () => void; onAdded: (id: string) => void }) {
  const [adding, setAdding] = useState(false)
  const [editing, setEditing] = useState<string | null>(null)
  return (
    <Sheet title={t('Categories')} onClose={onClose} footer={adding ? undefined : <button className="btn btn-primary" onClick={() => { setAdding(true); setEditing(null) }}><Icon name="plus" size={18} />{t('New category')}</button>}>
      <p className="hint">{t('Renaming a category keeps its products, builds, offers and sales with it. A category can be deleted once it has no products.')}</p>
      {adding && <NameForm cats={cats} onDone={(id) => { setAdding(false); if (id) onAdded(id) }} />}
      <ul className="shop-list">
        {cats.map((c) => (editing === c.id
          ? <li key={c.id} className="shop-row shop-row-edit"><NameForm cats={cats} cat={c} onDone={() => setEditing(null)} /></li>
          : <CategoryRow key={c.id} cat={c} onRename={() => { setEditing(c.id); setAdding(false) }} />))}
      </ul>
    </Sheet>
  )
}

function CategoryRow({ cat, onRename }: { cat: PriceCategory; onRename: () => void }) {
  const [sure, setSure] = useState(false)
  const [busy, setBusy] = useState(false)
  const n = cat.items.length
  const remove = async () => {
    setBusy(true)
    try {
      await prices.removeCategory(cat)
      showToast(t('Deleted'))
    } catch (e) {
      fail(e)
      setBusy(false)
    }
  }
  return (
    <li className="shop-row">
      <div className="shop-main"><b dir="auto">{cat.name}</b></div>
      <div className="shop-state"><Chip>{tn('%n products', { n })}</Chip></div>
      {sure && n > 0 && <p className="small mkt-bad shop-test">{tn('This category still has %n products. Move them to another category first: open each product and change its Category.', { n })}</p>}
      <div className="shop-actions">
        <button className="btn btn-ghost btn-small" disabled={busy} onClick={onRename}><Icon name="edit" size={16} />{t('Rename')}</button>
        {sure && n === 0
          ? <button className="btn btn-danger btn-small" disabled={busy} onClick={remove}>{t('Delete for good')}</button>
          : <button className="btn btn-ghost btn-small" disabled={busy || (sure && n > 0)} onClick={() => setSure(true)}><Icon name="trash" size={16} />{t('Delete')}</button>}
      </div>
    </li>
  )
}

function NameForm({ cats, cat, onDone }: { cats: PriceCategory[]; cat?: PriceCategory; onDone: (id?: string) => void }) {
  const [name, setName] = useState(cat?.name ?? '')
  const [busy, setBusy] = useState(false)
  const problem = name.trim() ? categoryNameProblem(name, cats, cat?.id) : ''
  const ok = Boolean(cleanCategoryName(name)) && !problem
  const save = async () => {
    if (!ok || busy) return
    setBusy(true)
    try {
      if (cat) {
        await prices.renameCategory(cat, name)
        showToast(t('Saved'))
        onDone()
      } else {
        const order = Math.max(0, ...cats.map((c) => c.order)) + 1
        const id = await prices.addCategory(name, order)
        showToast(t('Saved'))
        onDone(id)
      }
    } catch (e) {
      fail(e)
      setBusy(false)
    }
  }
  return (
    <div className="form shop-form">
      <label><span>{cat ? t('New name') : t('Category name')}</span><input value={name} onChange={(e) => setName(e.target.value)} dir="auto" maxLength={40} autoFocus onKeyDown={(e) => e.key === 'Enter' && save()} /></label>
      {problem && <p className="small mkt-bad">{t(problem)}</p>}
      <div className="shop-actions">
        <button className="btn btn-primary" disabled={!ok || busy} onClick={save}>{cat ? t('Save') : t('Add')}</button>
        <button className="btn btn-ghost" disabled={busy} onClick={() => onDone()}>{t('Cancel')}</button>
      </div>
    </div>
  )
}
