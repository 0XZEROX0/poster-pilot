import { useMemo, useState } from 'react'
import { chosen, emptyLine, fresh, misfit, pick, slotOf, SLOTS, type Line } from '../data/builder'
import { bundleTotals, extraFor, KIND_CAT_NAME, kindCategory, linesOf, partCats, partsDrift, partsOf, slotForCat, startLines, suggestName } from '../data/bundles'
import { buildCost, costKey, costs, profitOf, profitText, useCosts, useCostShown } from '../data/costs'
import { casePsu, money, newProductId, parseMoney, photoOf, prices, specChips, type BundleKind, type PriceCategory, type PriceItem } from '../data/prices'
import { allowed } from '../data/store'
import { t, tn } from '../i18n'
import { FindResults, PART_GROUPS, PickSheet, SHORT, Thumb } from './BuilderView'
import { CostEye } from './CostEye'
import { Sheet } from './Sheet'
import { Chip, Icon, Pressable, SearchBox, showToast } from './ui'

// Prices > "Build / bundle" (perm 'prices.builds', with 'prices.edit'): a small Builder in a window. Pick the parts,
// see the price, the build discount, cost and profit like in the Builder, set a discount or the final price, and save
// it to the price list as one product. Its price is fixed: when a part's price changes later, this one does not.

const fail = (e: unknown) => showToast((e as { code?: string }).code === 'permission-denied' ? t('Your role does not allow this. Make sure the latest rules are published in Firebase.') : t('Could not save. Check the connection.'))

const NEW_CAT = '__new__'

export function BundleSheet({ cats, cat: startCat, item, onClose, onSaved }: { cats: PriceCategory[]; cat?: string; item: PriceItem | null; onClose: () => void; onSaved?: (cat: string) => void }) {
  const canCats = allowed('prices.categories')
  const seeCost = allowed('cost')
  const { costs: costMap } = useCosts()
  const costOn = useCostShown() && seeCost
  const pickFrom = useMemo(() => partCats(cats), [cats])

  const [kind, setKind] = useState<BundleKind>(item?.kind ?? 'build')
  const [lines, setLines] = useState<Line[]>(() => (item ? linesOf(item.kind ?? 'bundle', item.parts) : startLines('build')))
  const [buildDiscount, setBuildDiscount] = useState(true)
  // The discount on top of the build discount. An existing one opens at its saved price (worked out from today's parts).
  const [extra, setExtra] = useState<number | null>(null)
  const [name, setName] = useState(item?.name ?? '')
  const [warranty, setWarranty] = useState(item?.warranty == null ? '' : String(item.warranty))
  // A new PC build goes in the PC build category and a new bundle in Bundles (made on save when missing),
  // until a category is picked by hand. An existing one stays where it is.
  const defaultCat = (k: BundleKind) => kindCategory(k, cats)?.id ?? (canCats ? NEW_CAT : startCat ?? cats[0]?.id ?? '')
  const [picked, setPicked] = useState<string | null>(item && startCat ? startCat : null)
  const cat = picked ?? defaultCat(kind)
  const setCat = setPicked
  const [find, setFind] = useState('')
  const [picking, setPicking] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [sure, setSure] = useState(false)
  const [priceText, setPriceText] = useState<string | null>(null)

  // The rows show today's names and prices from the price list (the saved price of this one does not move).
  const live = useMemo(() => lines.map((l) => fresh(cats, slotOf(l.slot).single && l.qty !== 1 ? { ...l, qty: 1 } : l)), [lines, cats])
  const parts = useMemo(() => chosen(cats, live), [cats, live])
  const filled = live.filter((l) => l.name)
  const savedPrice = item ? item.alone ?? item.in ?? 0 : null
  const extraNow = extra ?? (savedPrice !== null ? extraFor(live, buildDiscount, savedPrice) : 0)
  const sum = bundleTotals(live, extraNow, buildDiscount)
  const bc = buildCost(live, costMap)
  const drift = item ? partsDrift(item.parts, cats) : null
  const boxPsu = casePsu(parts.find((p) => p.cat === 'case')?.item)
  const misfits = live.filter((l) => { const p = parts.find((x) => x.line === l.id); return p && misfit(p.cat, p.item, parts.filter((x) => x.line !== l.id)) }).length
  const suggestion = suggestName(kind, live)

  const switchKind = (k: BundleKind) => {
    setKind(k)
    // Empty rows belong to a PC build; a bundle keeps only what was picked.
    setLines((ls) => (k === 'bundle' ? ls.filter((l) => l.name) : linesOf('build', partsOf(ls))))
  }
  // Once the parts change, the discount stays as it is and the price follows (like the Builder); an untouched one keeps its saved price.
  const freeze = () => { if (extra === null) setExtra(extraNow) }
  const setLine = (id: string, fn: (l: Line) => Line) => { freeze(); setLines((ls) => ls.map((l) => (l.id === id ? fn(l) : l))) }
  /** An empty row goes; the last picked row of a PC build's own kind is only emptied, so its row stays. */
  const removeLine = (line: Line) => { freeze(); setLines((ls) => {
    const keep = Boolean(line.name) && kind === 'build' && slotOf(line.slot).key !== 'extra' && ls.filter((l) => l.slot === line.slot).length <= 1
    return keep ? ls.map((l) => (l.id === line.id ? emptyLine(l.slot) : l)) : ls.filter((l) => l.id !== line.id)
  }) }
  const addRow = (slot: string, row: Line = emptyLine(slot)) => { if (row.name) freeze(); setLines((ls) => {
    const order = SLOTS.findIndex((s) => s.key === slot)
    let at = 0
    for (let i = ls.length - 1; i >= 0; i--) if (SLOTS.findIndex((s) => s.key === ls[i].slot) <= order) { at = i + 1; break }
    return [...ls.slice(0, at), row, ...ls.slice(at)]
  }) }
  const choose = (line: Line, c: string, it: PriceItem) => setLine(line.id, (l) => pick(l, c, it))
  /** A product found with the search goes in its kind's row: replaces the one CPU, fills an empty row, or adds a row. */
  const addFound = (c: string, it: PriceItem) => {
    const key = slotForCat(c)
    const rows = lines.filter((l) => l.slot === key)
    const target = slotOf(key).single ? rows[0] : rows.find((l) => !l.name)
    if (target) choose(target, c, it)
    else addRow(key, pick(emptyLine(key), c, it))
    setFind('')
    showToast(tn('Added to %s', { s: t(slotOf(key).label) }))
  }

  const typePrice = (text: string) => {
    setPriceText(text)
    const v = parseMoney(text)
    if (v === undefined || v === null) return
    setExtra(extraFor(live, buildDiscount, v))
  }
  const typeDiscount = (text: string) => {
    const v = parseMoney(text)
    if (v === undefined) return
    setExtra(v ?? 0)
    setPriceText(null)
  }

  const save = async () => {
    if (!filled.length) return showToast(t('Pick at least one product first.'))
    const w = parseMoney(warranty)
    if (w === undefined) return showToast(t('Not a number.'))
    const price = Math.round(sum.price)
    if (!(price > 0)) return showToast(t('Set a price above zero.'))
    const finalName = (name.trim() || suggestion).slice(0, 200)
    setBusy(true)
    try {
      let target = cat
      if (target === NEW_CAT) {
        target = kindCategory(kind, cats)?.id ?? await prices.addCategory(KIND_CAT_NAME[kind], Math.max(0, ...cats.map((c) => c.order)) + 1)
      }
      // Another category for a saved one: it is added there with a new id, then taken out of the old one. Its cost follows.
      const moving = Boolean(item && startCat && target !== startCat)
      const id = item && !moving ? item.id : newProductId()
      // In build and Alone are both the fixed price; nothing but a person changes them later.
      const fields = { name: finalName, company: item?.company || 'Static', kind, parts: partsOf(live), in: price, alone: price, warranty: w }
      if (moving && item && startCat) {
        const keep = { online: item.online, onlineSale: item.onlineSale, web: item.web && (JSON.parse(JSON.stringify(item.web)) as typeof item.web), hidden: item.hidden, out: item.out, soon: item.soon, group: item.group }
        await prices.save(target, id, { ...keep, ...fields }, null, true)
        await prices.remove(startCat, item)
        const was = costMap[costKey(startCat, item.id)]
        if (seeCost && was !== undefined && was !== null) await costs.move({ cat: startCat, pid: item.id }, { cat: target, pid: id }, was).catch(() => {})
      } else await prices.save(target, id, fields, item, true)
      // What it costs the shop is the parts' cost today, kept with the product so the price list shows its profit.
      if (seeCost && bc.cost > 0) {
        const before = item ? costMap[costKey(moving && startCat ? startCat : target, item.id)] ?? null : null
        if (before !== bc.cost) await costs.save(target, id, finalName, bc.cost, before).catch(() => {})
      }
      showToast(t('Saved'))
      onSaved?.(target)
      onClose()
    } catch (e) {
      fail(e)
      setBusy(false)
    }
  }
  const remove = async () => {
    if (!item || !startCat) return
    setBusy(true)
    try {
      await prices.remove(startCat, item)
      if (seeCost && costMap[costKey(startCat, item.id)] !== undefined) await costs.remove(startCat, item.id).catch(() => {})
      showToast(t('Deleted'))
      onClose()
    } catch (e) {
      fail(e)
      setBusy(false)
    }
  }

  const pickingLine = live.find((l) => l.id === picking)
  const unused = SLOTS.filter((s) => s.key === 'extra' || !s.single || !lines.some((l) => l.slot === s.key))
  const groups = kind === 'build' ? PART_GROUPS : [{ title: 'Products in the bundle', slots: SLOTS.map((s) => s.key) }]
  const shownPrice = priceText ?? String(Math.round(sum.price))

  return (
    <Sheet
      wide
      title={item ? item.name : kind === 'build' ? t('New PC build') : t('New bundle')}
      onClose={onClose}
      footer={(
        <>
          {item && (sure ? <button className="btn btn-danger" disabled={busy} onClick={remove}>{t('Delete for good')}</button> : <button className="btn btn-ghost" onClick={() => setSure(true)}><Icon name="trash" size={18} />{t('Delete')}</button>)}
          <button className="btn btn-primary" disabled={busy || !filled.length} onClick={save}>{t('Save to the price list')}</button>
        </>
      )}
    >
      <div className="bk">
        <div className="bk-main">
          <div className="seg bk-kind" role="group" aria-label={t('Type')}>
            <button className={kind === 'build' ? 'on' : ''} aria-pressed={kind === 'build'} onClick={() => switchKind('build')}>{t('PC build')}</button>
            <button className={kind === 'bundle' ? 'on' : ''} aria-pressed={kind === 'bundle'} onClick={() => switchKind('bundle')}>{t('Bundle')}</button>
          </div>
          <div className="form">
            <label><span>{t('Name')}</span><input dir="auto" value={name} placeholder={suggestion || (kind === 'build' ? t('For example: Gaming PC i5 + RTX 5060') : t('For example: Keyboard + mouse + pad'))} onChange={(e) => setName(e.target.value)} /></label>
            <div className="form-row two">
              <label><span>{t('Category')}</span>
                <select value={cat} onChange={(e) => setCat(e.target.value)}>
                  {canCats && !kindCategory(kind, cats) && <option value={NEW_CAT}>{tn('New category: %s', { s: KIND_CAT_NAME[kind] })}</option>}
                  {cats.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                </select>
              </label>
              <label><span>{t('Warranty (years)')}</span><input inputMode="numeric" value={warranty} placeholder={t('Optional')} onChange={(e) => setWarranty(e.target.value)} /></label>
            </div>
          </div>

          <section className="bx-find">
            <SearchBox value={find} onChange={setFind} placeholder={t('Search all parts: name, company, socket…')} />
            {find.trim() && <FindResults cats={pickFrom} search={find} parts={parts} lines={lines} onAdd={addFound} />}
          </section>

          {groups.map((g) => {
            const rows = live.filter((l) => g.slots.includes(slotOf(l.slot).key))
            if (!rows.length) return null
            return (
              <section key={g.title} className="bx-group">
                <h3 className="bx-group-title"><span>{t(g.title)}</span><span className="muted small">{tn('%a of %b chosen', { a: rows.filter((l) => l.name).length, b: rows.length })}</span></h3>
                {rows.map((line) => {
                  const slot = slotOf(line.slot)
                  const lv = parts.find((p) => p.line === line.id)
                  const bad = lv ? misfit(lv.cat, lv.item, parts.filter((p) => p.line !== line.id)) : ''
                  if (!line.name) {
                    const included = slot.key === 'psu' && boxPsu
                    return (
                      <div key={line.id} className={`bx-part ${included ? 'bx-included' : 'bx-empty'}`}>
                        <button className="bx-pick" onClick={() => setPicking(line.id)}>
                          <span className={`bx-tile${included ? ' on' : ''}`}>{SHORT[slot.key] ?? '+'}</span>
                          <span className="bx-what"><span className="bx-label">{t(slot.label)}</span>
                            {included ? <span className="bx-name">{t('Comes with the case')}</span> : <span className="bx-choose"><Icon name="plus" size={16} />{tn('Choose %s', { s: t(slot.label) })}</span>}
                          </span>
                        </button>
                        <button className="icon-btn" title={t('Remove')} aria-label={t('Remove')} onClick={() => removeLine(line)}><Icon name="close" size={16} /></button>
                      </div>
                    )
                  }
                  const unit = line.alone ?? line.in ?? 0
                  const c = line.cat && line.pid ? costMap[costKey(line.cat, line.pid)] : undefined
                  return (
                    <div key={line.id} className={`bx-part${bad ? ' bx-bad' : ''}`}>
                      <Pressable className="bx-pick" onPress={() => setPicking(line.id)} title={t('Change')}>
                        <Thumb src={photoOf(lv?.item)} label={SHORT[slot.key] ?? '•'} />
                        <span className="bx-what">
                          <span className="bx-label">{t(slot.label)}</span>
                          <span className="bx-name" dir="auto">{line.name}</span>
                          <span className="bx-specs">
                            {lv && specChips(lv.item).map((x) => <span key={x} className="spec">{x}</span>)}
                            {bad && <Chip tone="bad">{bad}</Chip>}
                            {line.pid && !lv && <Chip tone="warn">{t('No longer in the price list')}</Chip>}
                            {lv?.item.out && <Chip tone="warn">{t(lv.item.soon ? 'Coming soon' : 'Out of stock')}</Chip>}
                          </span>
                        </span>
                      </Pressable>
                      <div className="bx-side-of-part">
                        <b className="bx-price">{money(unit * line.qty)}</b>
                        {costOn && line.pid && <span className="bx-cost-line">{t('Cost')} {money(c === undefined ? null : c * line.qty)}</span>}
                        {!slot.single && (
                          <span className="bl-qty">
                            <button className="icon-btn" aria-label={t('Less')} disabled={line.qty <= 1} onClick={() => setLine(line.id, (l) => ({ ...l, qty: Math.max(1, l.qty - 1) }))}><Icon name="minus" size={14} /></button>
                            <b>{line.qty}</b>
                            <button className="icon-btn" aria-label={t('More')} onClick={() => setLine(line.id, (l) => ({ ...l, qty: Math.min(99, l.qty + 1) }))}><Icon name="plus" size={14} /></button>
                          </span>
                        )}
                        <span className="bx-acts"><button className="icon-btn" title={t('Remove')} aria-label={t('Remove')} onClick={() => removeLine(line)}><Icon name="close" size={16} /></button></span>
                      </div>
                    </div>
                  )
                })}
              </section>
            )
          })}
          <select className="sort-pick add-row" value="" onChange={(e) => e.target.value && addRow(e.target.value)} aria-label={t('Add a row')}>
            <option value="">{t('+ Add a part')}</option>
            {unused.map((s) => <option key={s.key} value={s.key}>{t(s.label)}</option>)}
          </select>
        </div>

        <aside className="bx-sum bk-sum">
          {kind === 'build' && (
            <div className={`bx-fit${misfits ? ' bad' : filled.length ? ' good' : ''}`}>
              <Icon name={misfits ? 'fix' : 'check'} size={18} />
              <span>{misfits ? tn('%n parts do not fit together', { n: misfits }) : filled.length ? t('All parts fit together') : t('Pick parts to start')}</span>
            </div>
          )}
          <div className="bl-sum">
            <div><span>{t('Parts price')}</span><b>{money(sum.subtotal)}</b></div>
            <label className="bx-switch"><input type="checkbox" checked={buildDiscount} onChange={(e) => { setBuildDiscount(e.target.checked); if (extra === null && savedPrice !== null) setExtra(extraFor(live, buildDiscount, savedPrice)); setPriceText(null) }} /><i aria-hidden="true" /><span>{t('Build discount')}</span><b>−{money(sum.saved)}</b></label>
            <label className="bl-extra"><span>{t('Discount')}</span><input inputMode="numeric" value={extraNow ? String(Math.round(extraNow)) : ''} placeholder="0" onChange={(e) => typeDiscount(e.target.value)} /></label>
            <label className="bl-extra bk-final"><span>{t('Final price')}</span><input inputMode="numeric" value={shownPrice} onChange={(e) => typePrice(e.target.value)} onBlur={() => setPriceText(null)} /></label>
            <div className="bl-grand"><span>{t('PRICE')}</span><b>{money(Math.round(sum.price))} <small>EGP</small></b></div>
            {sum.discount > 0 && <p className="bx-saved">{tn('The customer saves %n', { n: money(Math.round(sum.discount)) })}</p>}
            {sum.discount < 0 && <p className="hint">{tn('%n above the parts price', { n: money(Math.round(-sum.discount)) })}</p>}
            {seeCost && filled.length > 0 && (
              <div className={`bx-cost${costOn ? ' on' : ''}`}>
                <div className="bx-cost-head"><span>{t('Cost and profit')}</span><CostEye compact /></div>
                {costOn && (
                  <>
                    <div><span>{t('Cost')}</span><b>{money(bc.cost)}</b></div>
                    <div><span>{t('Profit')}</span><b className={sum.price - bc.cost < 0 ? 'bad' : 'good'}>{profitText(profitOf(Math.round(sum.price), bc.cost))}</b></div>
                    {bc.missing > 0 && <p className="hint">{tn('%n parts have no cost yet, so the profit is higher than it really is.', { n: bc.missing })}</p>}
                  </>
                )}
              </div>
            )}
          </div>
          <p className="hint bk-fixed"><Icon name="lock" size={14} /> {t('The price is fixed. When a part’s price changes later, this price stays the same until you change it here.')}</p>
          {item && drift && drift.then > 0 && drift.now !== drift.then && (
            <p className="hint">{tn('Parts were %a when saved, %b today.', { a: money(drift.then), b: money(drift.now) })}</p>
          )}
          {item && drift && drift.gone > 0 && <p className="hint bad">{tn('%n parts are no longer in the price list.', { n: drift.gone })}</p>}
          {sure && <p className="hint bad">{t('Deleting removes it from the price list. The products in it stay.')}</p>}
        </aside>
      </div>
      {pickingLine && <PickSheet cats={pickFrom} line={pickingLine} others={parts.filter((p) => p.line !== pickingLine.id)} onPick={(c, it) => { choose(pickingLine, c, it); setPicking(null) }} onClear={() => { setLine(pickingLine.id, (l) => emptyLine(l.slot)); setPicking(null) }} onClose={() => setPicking(null)} />}
    </Sheet>
  )
}
