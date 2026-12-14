import { useRef, useState, type ButtonHTMLAttributes, type KeyboardEvent, type PointerEvent } from 'react'
import { categoryNameProblem, cleanCategoryName, prices, type PriceCategory } from '../data/prices'
import { allowed } from '../data/store'
import { t, tn } from '../i18n'
import { Sheet } from './Sheet'
import { Chip, Icon, showToast } from './ui'

// Prices > Categories (perm 'prices.categories'): add a category, rename one, delete an empty one.
// A category keeps its id when renamed, so the Builder, offers, sales, costs, the competitor check and the
// website sync, which all go by the id, keep working. A category with products cannot be deleted: its
// products are moved first (open a product and change its Category), so nothing is lost by mistake.
// Dragging a category by the three lines on its right (perm 'prices.order') sets the order the price list shows them in.
// Pointer events, so a mouse, a finger or a pen all work; the arrow keys move a focused handle one place.

const fail = (e: unknown) => showToast((e as { code?: string }).code === 'permission-denied' ? t('Your role does not allow this.') : t('Could not save. Check the connection.'))

export function CategoriesSheet({ cats, onClose, onAdded }: { cats: PriceCategory[]; onClose: () => void; onAdded: (id: string) => void }) {
  const [adding, setAdding] = useState(false)
  const [editing, setEditing] = useState<string | null>(null)
  const canManage = allowed('prices.categories')
  const canOrder = allowed('prices.order')
  const [moving, setMoving] = useState(false)
  const move = async (id: string, to: number) => {
    if (moving) return
    setMoving(true)
    try {
      await prices.moveCategory(cats, id, to)
    } catch (e) {
      fail(e)
    }
    setMoving(false)
  }
  // While dragging: which category, where it started, the place it would drop into and how far the pointer moved.
  // The rows stay where they are in the page and only slide (transform), so the handle keeps the pointer all the way.
  const [drag, setDrag] = useState<{ id: string; from: number; to: number; dy: number; h: number; grab: number; mids: number[] } | null>(null)
  const list = useRef<HTMLUListElement>(null)
  const rowsNow = () => [...(list.current?.querySelectorAll<HTMLElement>('li[data-cat]') ?? [])]
  const listTop = () => list.current?.getBoundingClientRect().top ?? 0
  // Near the top or bottom edge of the window the list scrolls, so a long list can be dragged end to end.
  const edgeScroll = (y: number) => {
    const box = list.current?.closest('.sheet-body')
    if (!box) return
    const r = box.getBoundingClientRect()
    if (y < r.top + 40) box.scrollBy(0, -12)
    else if (y > r.bottom - 40) box.scrollBy(0, 12)
  }
  const shift = (i: number): number => {
    if (!drag) return 0
    if (i === drag.from) return drag.dy
    if (drag.from < drag.to && i > drag.from && i <= drag.to) return -drag.h
    if (drag.to < drag.from && i >= drag.to && i < drag.from) return drag.h
    return 0
  }
  const grip = (c: PriceCategory, i: number) => ({
    dragging: drag?.id === c.id,
    shift: shift(i),
    onPointerDown: (e: PointerEvent<HTMLButtonElement>) => {
      if (moving || (e.pointerType === 'mouse' && e.button !== 0)) return
      e.preventDefault()
      e.currentTarget.setPointerCapture(e.pointerId)
      const top = listTop()
      const rows = rowsNow()
      const me = rows[i]?.getBoundingClientRect()
      if (!me) return
      // Each row's middle, from the top of the list, as the list was when the drag started.
      const mids = rows.map((r) => { const b = r.getBoundingClientRect(); return b.top - top + b.height / 2 })
      setDrag({ id: c.id, from: i, to: i, dy: 0, h: me.height + 8, grab: e.clientY - top, mids })
    },
    onPointerMove: (e: PointerEvent<HTMLButtonElement>) => {
      if (drag?.id !== c.id) return
      edgeScroll(e.clientY)
      const dy = e.clientY - listTop() - drag.grab
      const mid = drag.mids[drag.from] + dy
      const to = drag.mids.filter((m, k) => k !== drag.from && m < mid).length
      setDrag({ ...drag, dy, to })
    },
    onPointerUp: () => {
      if (drag?.id !== c.id) return
      const { from, to } = drag
      setDrag(null)
      if (to !== from) void move(c.id, to)
    },
    onPointerCancel: () => setDrag(null),
    onKeyDown: (e: KeyboardEvent<HTMLButtonElement>) => {
      const step = e.key === 'ArrowUp' ? -1 : e.key === 'ArrowDown' ? 1 : 0
      if (!step) return
      e.preventDefault()
      const at = cats.findIndex((x) => x.id === c.id)
      if (at + step >= 0 && at + step < cats.length) void move(c.id, at + step)
    },
  })
  return (
    <Sheet title={t('Categories')} onClose={onClose} footer={adding || !canManage ? undefined : <button className="btn btn-primary" onClick={() => { setAdding(true); setEditing(null) }}><Icon name="plus" size={18} />{t('New category')}</button>}>
      {canManage && <p className="hint">{t('Renaming a category keeps its products, builds, offers and sales with it. A category can be deleted once it has no products.')}</p>}
      {canOrder && <p className="hint">{t('To change the order, drag a category by the three lines on its right. The price list shows them in this order.')}</p>}
      {adding && <NameForm cats={cats} onDone={(id) => { setAdding(false); if (id) onAdded(id) }} />}
      <ul ref={list} className={drag ? 'shop-list cat-list dragging' : 'shop-list cat-list'}>
        {cats.map((c, i) => (editing === c.id
          ? <li key={c.id} className="shop-row shop-row-edit"><NameForm cats={cats} cat={c} onDone={() => setEditing(null)} /></li>
          : <CategoryRow key={c.id} cat={c} canManage={canManage} onRename={() => { setEditing(c.id); setAdding(false) }}
              grip={canOrder && !editing ? grip(c, i) : undefined} busy={moving} />))}
      </ul>
    </Sheet>
  )
}

type Grip = { dragging: boolean; shift: number } & Pick<ButtonHTMLAttributes<HTMLButtonElement>, 'onPointerDown' | 'onPointerMove' | 'onPointerUp' | 'onPointerCancel' | 'onKeyDown'>

function CategoryRow({ cat, canManage, grip, busy: saving, onRename }: { cat: PriceCategory; canManage: boolean; grip?: Grip; busy?: boolean; onRename: () => void }) {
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
    <li data-cat={cat.id} className={'shop-row cat-row' + (grip ? ' has-grip' : '') + (grip?.dragging ? ' lifted' : '')} style={grip?.shift ? { transform: `translateY(${grip.shift}px)` } : undefined}>
      <div className="shop-main"><b dir="auto">{cat.name}</b></div>
      <div className="shop-state"><Chip>{tn('%n products', { n })}</Chip></div>
      {sure && n > 0 && <p className="small mkt-bad shop-test">{tn('This category still has %n products. Move them to another category first: open each product and change its Category.', { n })}</p>}
      <div className="shop-actions">
        {canManage && <button className="btn btn-ghost btn-small" disabled={busy} onClick={onRename}><Icon name="edit" size={16} />{t('Rename')}</button>}
        {canManage && (sure && n === 0
          ? <button className="btn btn-danger btn-small" disabled={busy} onClick={remove}>{t('Delete for good')}</button>
          : <button className="btn btn-ghost btn-small" disabled={busy || (sure && n > 0)} onClick={() => setSure(true)}><Icon name="trash" size={16} />{t('Delete')}</button>)}
      </div>
      {grip && <button type="button" className="cat-grip" disabled={saving} title={t('Drag to change the order')} aria-label={tn('Move %name: drag, or use the up and down arrow keys', { name: cat.name })}
        onPointerDown={grip.onPointerDown} onPointerMove={grip.onPointerMove} onPointerUp={grip.onPointerUp} onPointerCancel={grip.onPointerCancel} onKeyDown={grip.onKeyDown}><Icon name="handle" size={22} /></button>}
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
