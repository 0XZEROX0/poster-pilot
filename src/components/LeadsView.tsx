import { useEffect, useMemo, useState } from 'react'
import { track } from '../data/activity'
import {
  followUpDue, isClosed, leads, matchesLead, me, PLATFORM_LABEL, PLATFORMS, quietDays, reachable, safeUrl, STATUS_LABEL, STATUSES, STEP_TITLE, stepBy, waNumber,
  type Lead, type LeadFields, type LeadStatus, type Platform, type StepKind,
} from '../data/leads'
import { addDays, cairoNow } from '../data/logic'
import { matches, usePrices, type PriceItem } from '../data/prices'
import { nameOf } from '../data/profiles'
import { allowed, isOwner, myId } from '../data/store'
import { useKept } from '../data/kept'
import { locale, t, tn } from '../i18n'
import { Sheet } from './Sheet'
import { useDesktop } from './useDesktop'
import { Empty, FilterBar, FilterPick, Icon, SearchBox, showToast } from './ui'
import { picked } from '../data/picks'

/** The team's own leads, or the customers who did not finish the website checkout. */
type Source = '' | 'checkout' | 'team'
type Show = 'open' | 'due' | 'all' | LeadStatus

const STATUS_TONE: Record<LeadStatus, string> = { new: 'chip-info', talking: '', followup: 'chip-warn', won: 'chip-good', lost: 'chip-bad' }
const STEP_TONE: Partial<Record<StepKind, string>> = { contacted: 'b', reply: 'o' }
/** What a person can add to the log by hand (status changes have their own buttons). */
const ADDABLE: StepKind[] = ['contacted', 'reply', 'note']
const STEP_BUTTON: Partial<Record<StepKind, string>> = { contacted: 'We followed up', reply: 'Customer said', note: 'Note' }

const when = (ms: number) => new Date(ms).toLocaleString(locale(), { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', timeZone: 'Africa/Cairo' })
const dayShort = (date: string) => (date ? new Date(`${date}T12:00:00Z`).toLocaleDateString(locale(), { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' }) : '')
const refused = (e: unknown) => {
  console.error(e)
  showToast(/permission/i.test(String(e)) ? t('Your role does not allow this. Make sure the latest rules are published in Firebase.') : t('Could not save. Check the connection and try again.'))
}
const mayLog = () => allowed('leads') || allowed('leads.edit')
const mayEdit = (l: Lead) => allowed('leads.edit') || (allowed('leads') && l.createdBy === myId())
const mayDelete = () => isOwner() || allowed('leads.delete')
/** How to reach the customer, in one line: the number, else the username, else "chat link". */
const contactOf = (l: Lead) => l.phone || (l.username ? `@${l.username.replace(/^@/, '')}` : safeUrl(l.chatUrl) ? t('Chat link') : l.checkout?.email ?? '')
const egp = (n: number) => `${Math.round(n).toLocaleString('en-US')} EGP`

function StatusChip({ s }: { s: LeadStatus }) {
  return <span className={`chip ${STATUS_TONE[s]}`}>{t(STATUS_LABEL[s])}</span>
}

/** When the next follow-up is: due today, late, or a day ahead. */
function NextChip({ l, today }: { l: Lead; today: string }) {
  if (l.closed || !l.nextOn) return null
  if (l.nextOn < today) return <span className="chip chip-bad">{tn('Follow-up late since %d', { d: dayShort(l.nextOn) })}</span>
  if (l.nextOn === today) return <span className="chip chip-bad">{t('Follow up today')}</span>
  return <span className="chip">{tn('Follow up %d', { d: dayShort(l.nextOn) })}</span>
}

export function LeadsView() {
  const desktop = useDesktop()
  const withCheckout = allowed('leads.checkout')
  const today = cairoNow().date
  const [open, setOpen] = useState<Lead[] | null>(null)
  const [closed, setClosed] = useState<Lead[] | null>(null)
  const [error, setError] = useState('')
  const [show, setShow] = useKept<Show>('leads.show', 'open')
  const [source, setSource] = useKept<Source>('leads.source', '')
  const [platform, setPlatform] = useKept('leads.platform', '')
  const [category, setCategory] = useKept('leads.category', '')
  const [seller, setSeller] = useKept('leads.seller', '')
  const [search, setSearch] = useKept('leads.search', '')
  const [selected, setSelected] = useState<string | null>(null)
  const [form, setForm] = useState<{ edit?: Lead } | null>(null)

  useEffect(() => leads.watchOpen((list) => { setOpen(list); setError('') }, (e) => setError(String(e)), withCheckout), [withCheckout])
  // Bought and lost leads are read once, only when someone looks for them.
  const wantClosed = show === 'won' || show === 'lost' || show === 'all' || search.trim().length >= 3
  useEffect(() => {
    if (!wantClosed || closed) return
    leads.loadClosed(withCheckout).then(setClosed, (e) => setError(String(e)))
  }, [wantClosed, closed, withCheckout])

  const all = useMemo(() => {
    const byId = new Map<string, Lead>()
    for (const x of closed ?? []) byId.set(x.id, x)
    for (const x of open ?? []) byId.set(x.id, x)
    return [...byId.values()]
  }, [open, closed])

  const inShow = (x: Lead) => show === 'all' ? true : show === 'open' ? !x.closed : show === 'due' ? followUpDue(x, today) : x.status === show
  // Platform, Category and Salesperson can each hold several choices (data/picks.ts).
  const okSource = (x: Lead) => !withCheckout || !source || (source === 'checkout') === Boolean(x.checkout)
  const okPlatform = (x: Lead) => picked(platform, x.platform)
  const okCategory = (x: Lead) => picked(category, x.category)
  const okSeller = (x: Lead) => picked(seller, x.seller)
  const shown = all.filter((x) => (search.trim() ? matchesLead(x, search) : inShow(x)))
  const found = shown.filter(okSource)
  const list = found
    .filter((x) => okPlatform(x) && okCategory(x) && okSeller(x))
    .sort((a, b) => {
      // Follow-ups that are due come first (the oldest due day first), then the newest leads.
      const da = followUpDue(a, today), db = followUpDue(b, today)
      if (da !== db) return da ? -1 : 1
      if (da && db && a.nextOn !== b.nextOn) return a.nextOn < b.nextOn ? -1 : 1
      return b.date !== a.date ? (b.date > a.date ? 1 : -1) : b.createdAt - a.createdAt
    })
  const current = all.find((x) => x.id === selected) ?? (desktop ? list[0] : undefined)
  const due = (open ?? []).filter((x) => followUpDue(x, today)).length

  // Each drop-down counts what picking it would show, with the other choices kept.
  const count = (f: (x: Lead) => boolean) => found.filter(f).length
  const sellers = [...new Set(all.map((x) => x.seller).filter(Boolean))].sort((a, b) => a.localeCompare(b))
  const categories = [...new Set(all.map((x) => x.category).filter(Boolean))].sort((a, b) => a.localeCompare(b))
  const openCount = (open ?? []).length
  const statusCount = (s: LeadStatus) => all.filter((x) => x.status === s).length

  const detail = current && (
    <LeadDetail key={current.id} l={current} today={today} onEdit={() => setForm({ edit: current })} onDeleted={() => setSelected(null)}
      onClosed={(l) => setClosed((c) => (c ? [l, ...c.filter((x) => x.id !== l.id)] : c))} />
  )

  return (
    <div className="mt leads">
      <div className="mt-top">
        <SearchBox value={search} onChange={setSearch} placeholder={t('Search name, number, username, product, notes')} />
        {mayLog() && <button className="btn btn-primary" onClick={() => setForm({})}><Icon name="plus" size={20} />{t('New lead')}</button>}
      </div>
      <FilterBar>
        <FilterPick label={t('Show')} value={show} onChange={(v) => { setShow(v as Show); setSearch('') }}
          options={[
            { value: 'open', label: t('Open'), count: openCount },
            { value: 'due', label: t('Follow-up due'), count: due },
            ...STATUSES.map((s) => ({ value: s, label: t(STATUS_LABEL[s]), count: isClosed(s) && !closed ? undefined : statusCount(s) })),
            { value: 'all', label: t('All leads') },
          ]} />
        {withCheckout && (
          <FilterPick label={t('Came from')} value={source} onChange={(v) => setSource(v as Source)}
            options={[
              { value: '', label: t('All leads'), count: shown.length },
              { value: 'checkout', label: t('Unfinished checkouts'), count: shown.filter((x) => x.checkout).length },
              { value: 'team', label: t('Added by the team'), count: shown.filter((x) => !x.checkout).length },
            ]} />
        )}
        <FilterPick multi label={t('Platform')} value={platform} onChange={setPlatform}
          options={[{ value: '', label: t('All platforms'), count: count((x) => okCategory(x) && okSeller(x)) }, ...PLATFORMS.map((p) => ({ value: p, label: t(PLATFORM_LABEL[p]), count: count((x) => x.platform === p && okCategory(x) && okSeller(x)) }))]} />
        {categories.length > 0 && (
          <FilterPick multi label={t('Category')} value={category} onChange={setCategory}
            options={[{ value: '', label: t('All categories'), count: count((x) => okPlatform(x) && okSeller(x)) }, ...categories.map((c) => ({ value: c, label: c, count: count((x) => x.category === c && okPlatform(x) && okSeller(x)) }))]} />
        )}
        {sellers.length > 0 && (
          <FilterPick multi label={t('Salesperson')} value={seller} onChange={setSeller}
            options={[{ value: '', label: t('Everyone'), count: count((x) => okPlatform(x) && okCategory(x)) }, ...sellers.map((s) => ({ value: s, label: s, count: count((x) => x.seller === s && okPlatform(x) && okCategory(x)) }))]} />
        )}
      </FilterBar>
      {due > 0 && show !== 'due' && (
        <button className="banner banner-warn mt-late leads-due" onClick={() => { setShow('due'); setSearch('') }}>
          {tn(due === 1 ? '%n customer is waiting for a follow-up.' : '%n customers are waiting for a follow-up.', { n: due })} <b>{t('Show them')}</b>
        </button>
      )}
      {error && <p className="banner banner-bad mt-late" dir="ltr">{/permission/i.test(error) ? t('Your role does not allow this. Make sure the latest rules are published in Firebase.') : error}</p>}
      <div className={desktop ? 'mt-split' : ''}>
        <div className="mt-list">
          {open === null ? <p className="muted">{t('Loading…')}</p>
            : list.length === 0 ? <Empty icon="user" text={search.trim() ? t('No lead matches the search.') : show === 'open' ? t('No open leads. Tap New lead when a customer asks about a product.') : t('No leads here.')} />
              : list.map((x) => (
                <button key={x.id} className={`mt-card${current?.id === x.id && desktop ? ' sel' : ''}${followUpDue(x, today) ? ' late' : ''}`} onClick={() => setSelected(x.id)}>
                  <span className="mt-row"><b dir="auto">{x.name || t('No name')}</b><StatusChip s={x.status} /></span>
                  <span className="t2" dir="auto">{x.checkout ? t('Unfinished checkout') : t(PLATFORM_LABEL[x.platform])}{contactOf(x) ? <> · <bdi dir="ltr">{contactOf(x)}</bdi></> : null}</span>
                  {(x.product || x.category) && <span className="t2" dir="auto">{x.product || x.category}{x.checkout && x.checkout.total > 0 ? <> · <bdi dir="ltr">{egp(x.checkout.total)}</bdi></> : null}</span>}
                  <span className="mt-row">
                    <small className="muted">{[dayShort(x.date), x.seller].filter(Boolean).join(' · ')}</small>
                    <NextChip l={x} today={today} />
                  </span>
                </button>
              ))}
          {(show === 'won' || show === 'lost' || show === 'all') && closed && closed.length >= 200 && <p className="muted small">{t('Showing the latest closed leads.')}</p>}
        </div>
        {desktop && <div className="mt-side">{detail ?? <Empty icon="user" text={t('Pick a lead to see its follow-ups.')} />}</div>}
      </div>
      {!desktop && current && <Sheet title={current.name || t('Lead')} onClose={() => setSelected(null)}>{detail}</Sheet>}
      {form && (
        <LeadForm edit={form.edit} sellers={sellers} onClose={() => setForm(null)}
          onSaved={(l) => { setForm(null); setSelected(l.id); if (!l.closed) setShow('open'); setSearch('') }} />
      )}
    </div>
  )
}

function LeadDetail({ l, today, onEdit, onDeleted, onClosed }: { l: Lead; today: string; onEdit: () => void; onDeleted: () => void; onClosed: (l: Lead) => void }) {
  const [kind, setKind] = useState<StepKind | null>(null)
  const [note, setNote] = useState('')
  const [next, setNext] = useState(l.nextOn)
  const [busy, setBusy] = useState(false)
  const canLog = mayLog()
  const what = [l.name, l.product].filter(Boolean).join(' · ')

  async function add() {
    if (!kind) return
    setBusy(true)
    const step = stepBy(kind, note)
    try {
      await leads.addStep(l, step, next)
      track('leads', 'lead.step', { what, note: [t(STEP_TITLE[kind]), step.note].filter(Boolean).join(': '), ref: l.id })
      setKind(null)
      setNote('')
    } catch (e) { refused(e) }
    setBusy(false)
  }
  async function move(status: LeadStatus) {
    if (status === l.status) return
    setBusy(true)
    const step = stepBy('status', '', status)
    try {
      await leads.addStep(l, step)
      track('leads', 'lead.step', { what, note: `${t('Status')}: ${t(STATUS_LABEL[status])}`, ref: l.id })
      if (isClosed(status)) onClosed({ ...l, steps: [...l.steps, step], status, closed: true, nextOn: '', updatedAt: Date.now() })
    } catch (e) { refused(e) }
    setBusy(false)
  }
  async function remove() {
    if (!confirm(t('Delete this lead for good? Its whole follow-up log goes with it.'))) return
    try {
      await leads.remove(l)
      track('leads', 'lead.deleted', { what, note: contactOf(l), ref: l.id })
      onDeleted()
    } catch (e) { refused(e) }
  }

  const wa = l.phone ? waNumber(l.phone) : ''
  const chat = safeUrl(l.chatUrl)
  const quiet = quietDays(l, today)
  return (
    <div className="mt-detail">
      <div className="mt-head">
        <div>
          <div className="mt-no">{l.checkout ? t('Unfinished checkout on the website') : <>{t(PLATFORM_LABEL[l.platform])} · {tn('added by %n', { n: nameOf(l.createdBy, l.createdByName) || t('Someone') })}</>}</div>
          <h2 dir="auto">{l.name || t('No name')}</h2>
        </div>
        <div className="mt-acts">
          {wa && <a className="btn btn-sm mt-wa" href={`https://wa.me/${wa}`} target="_blank" rel="noreferrer"><Icon name="whatsapp" size={18} />WhatsApp</a>}
          {chat && <a className="btn btn-sm" href={chat} target="_blank" rel="noreferrer"><Icon name="link" size={18} />{t('Open chat')}</a>}
          {mayEdit(l) && <button className="btn btn-sm" onClick={onEdit}><Icon name="edit" size={18} />{t('Edit')}</button>}
          {mayDelete() && <button className="btn btn-sm mt-del" onClick={remove} aria-label={t('Delete')}><Icon name="trash" size={18} /></button>}
        </div>
      </div>
      <dl className="mt-kv">
        {l.phone && <><dt>{t('Number')}</dt><dd dir="ltr">{l.phone}</dd></>}
        {l.username && <><dt>{t('Username')}</dt><dd dir="ltr">{l.username}</dd></>}
        {l.chatUrl && <><dt>{t('Chat link')}</dt><dd dir="ltr">{chat ? <a href={chat} target="_blank" rel="noreferrer">{chat}</a> : l.chatUrl}</dd></>}
        {l.checkout?.email && <><dt>{t('Email')}</dt><dd dir="ltr"><a href={`mailto:${l.checkout.email}`}>{l.checkout.email}</a></dd></>}
        {l.checkout?.address && <><dt>{t('Address')}</dt><dd dir="auto">{l.checkout.address}</dd></>}
        {l.checkout?.cart && <><dt>{t('In the basket')}</dt><dd className="plain" dir="auto">{l.checkout.cart}</dd></>}
        {l.checkout && l.checkout.total > 0 && <><dt>{t('Basket value')}</dt><dd dir="ltr">{egp(l.checkout.total)}</dd></>}
        {l.checkout && <><dt>{t('Delivery or pickup')}</dt><dd dir="auto">{l.checkout.delivery || t('Left before choosing')}</dd></>}
        {l.checkout && l.checkout.orderId > 0 && <><dt>{t('Website order')}</dt><dd dir="ltr">#{l.checkout.orderId}</dd></>}
        <dt>{t('Asked on')}</dt><dd>{dayShort(l.date) || '—'}</dd>
        <dt>{t('Category')}</dt><dd dir="auto">{l.category || '—'}</dd>
        <dt>{t('Product')}</dt><dd dir="auto">{l.product || '—'}</dd>
        <dt>{t('Salesperson')}</dt><dd dir="auto">{l.seller || '—'}</dd>
        {l.notes && <><dt>{t('Notes')}</dt><dd className="plain" dir="auto">{l.notes}</dd></>}
      </dl>
      <div className="lead-status">
        <span className="small t2">{t('Status')}</span>
        <div className="seg lead-seg">
          {STATUSES.map((s) => <button key={s} type="button" className={l.status === s ? 'on' : ''} disabled={!canLog || busy} onClick={() => move(s)}>{t(STATUS_LABEL[s])}</button>)}
        </div>
      </div>
      {!l.closed && (
        <div className={`mt-due${followUpDue(l, today) ? ' bad' : ''}`}>
          <span>{l.nextOn ? <><NextChip l={l} today={today} /></> : t('No follow-up day set')}</span>
          <span>{quiet === 0 ? t('Last contact today') : tn(quiet === 1 ? 'Last contact %n day ago' : 'Last contact %n days ago', { n: quiet })}</span>
        </div>
      )}
      {canLog && <div className="mt-add">
        <b>{t('Add a follow-up')}</b>
        <div className="mt-quick">
          {ADDABLE.map((k) => <button key={k} className={kind === k ? 'on' : ''} onClick={() => { setKind(kind === k ? null : k); setNext(l.nextOn) }}>{t(STEP_BUTTON[k]!)}</button>)}
        </div>
        {kind && (
          <div className="form">
            <textarea rows={2} value={note} onChange={(e) => setNote(e.target.value)} dir="auto" autoFocus
              placeholder={t(kind === 'reply' ? 'What did the customer say?' : kind === 'contacted' ? 'How did you follow up? (optional)' : 'Note')} />
            {!l.closed && (
              <div className="lead-next">
                <label><span>{t('Next follow-up')}</span><input type="date" value={next} min={today} onChange={(e) => setNext(e.target.value)} /></label>
                <div className="mt-quick">
                  {[1, 2, 3, 7].map((n) => <button key={n} type="button" className={next === addDays(today, n) ? 'on' : ''} onClick={() => setNext(addDays(today, n))}>{n === 1 ? t('Tomorrow') : tn('In %n days', { n })}</button>)}
                  <button type="button" className={next === '' ? 'on' : ''} onClick={() => setNext('')}>{t('None')}</button>
                </div>
              </div>
            )}
            <div className="mt-acts end">
              <button className="btn btn-sm" onClick={() => setKind(null)}>{t('Cancel')}</button>
              <button className="btn btn-sm btn-primary" disabled={busy || (kind !== 'contacted' && !note.trim())} onClick={add}>{t('Add')}</button>
            </div>
          </div>
        )}
      </div>}
      <div>
        <h3 className="mt-h3">{t('Follow-up log')}</h3>
        <ol className="mt-log">
          {l.steps.map((s, i) => ({ s, i })).reverse().map(({ s, i }) => (
            <li key={`${s.at}-${i}`}>
              <span className={`mt-dot ${s.kind === 'status' && s.status ? (s.status === 'won' ? 'g' : s.status === 'lost' ? 'r' : 'b') : STEP_TONE[s.kind] ?? ''}`}>
                <Icon name={s.kind === 'reply' ? 'whatsapp' : s.kind === 'contacted' ? 'send' : s.kind === 'status' ? 'check' : 'edit'} size={13} />
              </span>
              <div>
                <h4>{s.kind === 'status' && s.status ? `${t('Status')}: ${t(STATUS_LABEL[s.status])}` : t(STEP_TITLE[s.kind])}</h4>
                {s.note && <p dir="auto">{s.note}</p>}
                <small>{when(s.at)} · {nameOf(s.by, s.byName) || t('Someone')}</small>
              </div>
            </li>
          ))}
        </ol>
      </div>
    </div>
  )
}

function LeadForm({ edit, sellers, onClose, onSaved }: { edit?: Lead; sellers: string[]; onClose: () => void; onSaved: (l: Lead) => void }) {
  const mine = me()
  const empty: LeadFields = { name: '', phone: '', username: '', chatUrl: '', platform: 'whatsapp', seller: mine.name, sellerId: mine.uid, category: '', product: '', productId: '', date: cairoNow().date, status: 'new', nextOn: '', notes: '' }
  const [f, setF] = useState<LeadFields>(edit ? { ...edit } : empty)
  const [busy, setBusy] = useState(false)
  const [picking, setPicking] = useState(false)
  const { cats } = usePrices()
  const set = (k: keyof LeadFields) => (e: { target: { value: string } }) => setF((x) => ({ ...x, [k]: e.target.value }))
  const found = useMemo(() => {
    const q = f.product.trim()
    if (!picking || q.length < 2) return []
    const out: { item: PriceItem; cat: string }[] = []
    // With a category picked, its products come first.
    const order = [...cats].sort((a, b) => Number(b.name === f.category) - Number(a.name === f.category))
    for (const c of order) for (const item of c.items) if (!item.hidden && matches(item, q)) out.push({ item, cat: c.name })
    return out.slice(0, 6)
  }, [cats, f.product, f.category, picking])
  const catNames = [...new Set([...cats.map((c) => c.name), ...(f.category ? [f.category] : [])])]
  const contact = reachable(f)
  const badLink = f.chatUrl.trim() !== '' && !safeUrl(f.chatUrl)
  const ok = f.name.trim() && contact && !badLink
  const chatHere = f.platform === 'facebook' || f.platform === 'instagram' || f.platform === 'tiktok' || f.chatUrl !== ''

  async function save() {
    if (!ok) return
    setBusy(true)
    try {
      if (edit) {
        await leads.edit(edit, f)
        track('leads', 'lead.edited', { what: [f.name, f.product].filter(Boolean).join(' · '), ref: edit.id })
        onSaved({ ...edit, ...f, closed: isClosed(f.status) })
      } else {
        const l = await leads.create(f)
        track('leads', 'lead.added', { what: [l.name, l.product].filter(Boolean).join(' · '), note: `${t(PLATFORM_LABEL[l.platform])} · ${contactOf(l)}`, ref: l.id })
        onSaved(l)
      }
    } catch (e) { refused(e) }
    setBusy(false)
  }

  return (
    <Sheet
      title={edit ? t('Edit lead') : t('New lead')}
      onClose={onClose}
      footer={<>
        <button className="btn" onClick={onClose}>{t('Cancel')}</button>
        <button className="btn btn-primary" disabled={!ok || busy} onClick={save}>{t('Save')}</button>
      </>}
    >
      <div className="form">
        <div className="form-row two">
          <label><span>{t('Customer name')}</span><input value={f.name} onChange={set('name')} dir="auto" autoFocus /></label>
          <label><span>{t('Platform')}</span>
            <select value={f.platform} onChange={(e) => setF((x) => ({ ...x, platform: e.target.value as Platform }))}>
              {PLATFORMS.map((p) => <option key={p} value={p}>{t(PLATFORM_LABEL[p])}</option>)}
            </select>
          </label>
        </div>
        <div className="form-row two">
          <label><span>{t('Number')}</span><input value={f.phone} onChange={set('phone')} dir="ltr" inputMode="tel" placeholder="01xxxxxxxxx" /></label>
          <label><span>{t(f.platform === 'whatsapp' ? 'WhatsApp username (when there is no number)' : 'Username')}</span><input value={f.username} onChange={set('username')} dir="ltr" placeholder="@" /></label>
        </div>
        {chatHere && (
          <label><span>{t('Chat link')}</span><input value={f.chatUrl} onChange={set('chatUrl')} dir="ltr" inputMode="url" placeholder="https://www.facebook.com/messages/t/…" />
            {badLink && <small className="bad-text">{t('Paste the whole link, starting with https://')}</small>}
          </label>
        )}
        {!contact && (f.name.trim() !== '') && <p className="hint">{t('Add a number, a username or a chat link, so the customer can be reached again.')}</p>}
        <div className="form-row two">
          <label><span>{t('Category')}</span>
            <select value={f.category} onChange={set('category')}>
              <option value="">{t('Not chosen')}</option>
              {catNames.map((c) => <option key={c} value={c}>{c}</option>)}
            </select>
          </label>
          <label><span>{t('Asked on')}</span><input type="date" value={f.date} max={cairoNow().date} onChange={set('date')} /></label>
        </div>
        <label className="mt-pickwrap">
          <span>{t('Product (from the price list, or type any name)')}</span>
          <input value={f.product} onChange={(e) => { setPicking(true); setF((x) => ({ ...x, product: e.target.value, productId: '' })) }} dir="auto" />
          {found.length > 0 && (
            <div className="mt-picks">
              {found.map(({ item, cat }) => (
                <button key={item.id} type="button" onClick={() => { setF((x) => ({ ...x, product: item.name, productId: item.id, category: cat })); setPicking(false) }}>
                  <b dir="auto">{item.name}</b>
                  <small className="muted">{cat}{item.alone ? ` · ${item.alone.toLocaleString('en-US')} EGP` : ''}</small>
                </button>
              ))}
            </div>
          )}
        </label>
        <div className="form-row two">
          <label><span>{t('Salesperson')}</span>
            <input value={f.seller} onChange={(e) => setF((x) => ({ ...x, seller: e.target.value, sellerId: e.target.value === mine.name ? mine.uid : '' }))} dir="auto" list="lead-sellers" />
            <datalist id="lead-sellers">{sellers.map((s) => <option key={s} value={s} />)}</datalist>
          </label>
          <label><span>{t('Status')}</span>
            <select value={f.status} onChange={(e) => setF((x) => ({ ...x, status: e.target.value as LeadStatus }))}>
              {STATUSES.map((s) => <option key={s} value={s}>{t(STATUS_LABEL[s])}</option>)}
            </select>
          </label>
        </div>
        {!isClosed(f.status) && (
          <label><span>{t('Next follow-up (optional)')}</span><input type="date" value={f.nextOn} min={cairoNow().date} onChange={set('nextOn')} /></label>
        )}
        <label><span>{t('Notes')}</span><textarea rows={3} value={f.notes} onChange={set('notes')} dir="auto" placeholder={t('Anything worth remembering about this customer')} /></label>
      </div>
    </Sheet>
  )
}
