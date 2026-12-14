import { useState } from 'react'
import { categoryNameProblem, cleanCategoryName, prices, type PriceCategory } from '../data/prices'
import { allowed } from '../data/store'
import { t, tn } from '../i18n'
import { Sheet } from './Sheet'
import { Chip, Icon, showToast } from './ui'

// Prices > Categories (perm 'prices.categories'): add a category, rename one, delete an empty one.
// A category keeps its id when renamed, so the Builder, offers, sales, costs, the competitor check and the
// website sync, which all go by the id, keep working. A category with products cannot be deleted: its
// products are moved first (open a product and change its Category), so nothing is lost by mistake.
// Move up / Move down (perm 'prices.order') sets the order the price list shows the categories in.

const fail = (e: unknown) => showToast((e as { code?: string }).code === 'permission-denied' ? t('Your role does not allow this.') : t('Could not save. Check the connection.'))

export function CategoriesSheet({ cats, onClose, onAdded }: { cats: PriceCategory[]; onClose: () => void; onAdded: (id: string) => void }) {
  const [adding, setAdding] = useState(false)
  const [editing, setEditing] = useState<string | null>(null)
  const canManage = allowed('prices.categories')
  const canOrder = allowed('prices.order')
  const [moving, setMoving] = useState(false)
  const move = async (id: string, step: -1 | 1) => {
    if (moving) return
    setMoving(true)
    try {
      await prices.moveCategory(cats, id, step)
    } catch (e) {
      fail(e)
    }
    setMoving(false)
  }
  return (
    <Sheet title={t('Categories')} onClose={onClose} footer={adding || !canManage ? undefined : <button className="btn btn-primary" onClick={() => { setAdding(true); setEditing(null) }}><Icon name="plus" size={18} />{t('New category')}</button>}>
      {canManage && <p className="hint">{t('Renaming a category keeps its products, builds, offers and sales with it. A category can be deleted once it has no products.')}</p>}
      {canOrder && <p className="hint">{t('Use the arrows to change the order of the categories. The price list shows them in this order.')}</p>}
      {adding && <NameForm cats={cats} onDone={(id) => { setAdding(false); if (id) onAdded(id) }} />}
      <ul className="shop-list">
        {cats.map((c, i) => (editing === c.id
          ? <li key={c.id} className="shop-row shop-row-edit"><NameForm cats={cats} cat={c} onDone={() => setEditing(null)} /></li>
          : <CategoryRow key={c.id} cat={c} canManage={canManage} onRename={() => { setEditing(c.id); setAdding(false) }}
              order={canOrder ? { first: i === 0, last: i === cats.length - 1, busy: moving, onMove: (step) => move(c.id, step) } : undefined} />))}
      </ul>
    </Sheet>
  )
}

type Order = { first: boolean; last: boolean; busy: boolean; onMove: (step: -1 | 1) => void }

function CategoryRow({ cat, canManage, order, onRename }: { cat: PriceCategory; canManage: boolean; order?: Order; onRename: () => void }) {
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
        {order && <>
          <button className="btn btn-ghost btn-small" disabled={order.busy || order.first} title={t('Move up')} aria-label={t('Move up')} onClick={() => order.onMove(-1)}><Icon name="up" size={16} /></button>
          <button className="btn btn-ghost btn-small" disabled={order.busy || order.last} title={t('Move down')} aria-label={t('Move down')} onClick={() => order.onMove(1)}><Icon name="down" size={16} /></button>
        </>}
        {canManage && <button className="btn btn-ghost btn-small" disabled={busy} onClick={onRename}><Icon name="edit" size={16} />{t('Rename')}</button>}
        {canManage && (sure && n === 0
          ? <button className="btn btn-danger btn-small" disabled={busy} onClick={remove}>{t('Delete for good')}</button>
          : <button className="btn btn-ghost btn-small" disabled={busy || (sure && n > 0)} onClick={() => setSure(true)}><Icon name="trash" size={16} />{t('Delete')}</button>)}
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
