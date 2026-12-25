import { useEffect, useMemo, useRef, useState } from 'react'
import { track } from '../data/activity'
import {
  adKey, adName, chatPhone, chatUnread, cleanTags, inbox, INBOX_PLATFORMS, leadFrom, matchesChat, MAX_CHAT_TAGS, MAX_NOTE, newTagId, PAGE, TONE_LABEL, TONES, waitsForUs,
  type InboxChat, type InboxFile, type InboxMsg, type Tag, type Tone,
} from '../data/inbox'
import { useKept } from '../data/kept'
import { leads, PLATFORM_LABEL } from '../data/leads'
import { pickAny, picked } from '../data/picks'
import { nameOf } from '../data/profiles'
import { allowed } from '../data/store'
import { locale, t, tn } from '../i18n'
import { Sheet } from './Sheet'
import { agoLabel, Empty, FilterBar, FilterPick, Icon, SearchBox, showToast } from './ui'
import { useDesktop } from './useDesktop'

type Show = 'all' | 'unread' | 'waiting'
/** The "Came from" choice for chats that no ad brought. */
const NO_AD = '-'

const when = (ms: number) => (Date.now() - ms < 86400_000 ? agoLabel(ms) : new Date(ms).toLocaleDateString(locale(), { day: 'numeric', month: 'short' }))
const problem = (e: unknown) => (/permission/i.test(String(e)) ? t('Your role does not allow this. Make sure the latest rules are published in Firebase.') : t('Could not save. Check the connection and try again.'))
const refused = (e: unknown) => { console.error(e); showToast(problem(e)) }
const nameFor = (c: InboxChat) => c.name || c.username || chatPhone(c) || t('Customer')
const FILE_LABEL: Record<InboxFile['k'], string> = { image: 'Photo', video: 'Video', audio: 'Voice message', file: 'File', link: 'Link' }

function TagChips({ ids, tags }: { ids: string[]; tags: Tag[] }) {
  const mine = tags.filter((x) => ids.includes(x.id))
  return mine.length ? <span className="ib-tags">{mine.map((x) => <span key={x.id} className={`chip${x.tone ? ` chip-${x.tone}` : ''}`} dir="auto">{x.name}</span>)}</span> : null
}

export function InboxView() {
  const desktop = useDesktop()
  const [size, setSize] = useState(PAGE)
  const [list, setList] = useState<InboxChat[] | null>(null)
  const [tags, setTags] = useState<Tag[]>([])
  const [error, setError] = useState('')
  const [show, setShow] = useKept<Show>('inbox.show', 'all')
  const [platform, setPlatform] = useKept('inbox.platform', '')
  const [tag, setTag] = useKept('inbox.tag', '')
  const [from, setFrom] = useKept('inbox.from', '')
  const [search, setSearch] = useKept('inbox.search', '')
  const [selected, setSelected] = useState<string | null>(null)
  const [managing, setManaging] = useState(false)

  useEffect(() => inbox.watch(size, (l) => { setList(l); setError('') }, (e) => setError(String(e))), [size])
  useEffect(() => inbox.watchTags(setTags, (e) => setError(String(e))), [])

  const all = useMemo(() => list ?? [], [list])
  const ads = useMemo(() => {
    const m = new Map<string, string>()
    for (const c of all) if (c.ad && adKey(c.ad)) m.set(adKey(c.ad), adName(c.ad))
    return [...m]
  }, [all])
  const okShow = (c: InboxChat, s: Show) => (s === 'unread' ? chatUnread(c) : s === 'waiting' ? waitsForUs(c) : true)
  const okPlatform = (c: InboxChat) => picked(platform, c.platform)
  const okTag = (c: InboxChat) => pickAny(tag, (x) => c.tags.includes(x))
  const okFrom = (c: InboxChat) => picked(from, c.ad ? adKey(c.ad) : NO_AD)
  const found = all.filter((c) => matchesChat(c, search))
  // The open chat stays in the list while it is being read, even when it is no longer unread.
  const shown = found.filter((c) => (okShow(c, show) || c.id === selected) && okPlatform(c) && okTag(c) && okFrom(c))
  const current = all.find((c) => c.id === selected)
  // Each drop-down counts what picking it would show, with the other choices kept.
  const count = (f: (c: InboxChat) => boolean) => found.filter(f).length

  const chat = current && <ChatPane key={current.id} c={current} tags={tags} />
  return (
    <div className="mt inbox">
      <div className="mt-top">
        <SearchBox value={search} onChange={setSearch} placeholder={t('Search name, message or note')} />
        {allowed('inbox.tagset') && <button className="btn" onClick={() => setManaging(true)}><Icon name="edit" size={18} />{t('Tags')}</button>}
      </div>
      <FilterBar>
        <FilterPick label={t('Show')} value={show} onChange={(v) => setShow(v as Show)} options={([['all', 'All chats'], ['unread', 'Unread'], ['waiting', 'Waiting for our answer']] as const)
          .map(([value, label]) => ({ value, label: t(label), count: count((c) => okShow(c, value) && okPlatform(c) && okTag(c) && okFrom(c)) }))} />
        <FilterPick multi label={t('Platform')} value={platform} onChange={setPlatform}
          options={[{ value: '', label: t('All platforms') }, ...INBOX_PLATFORMS.map((p) => ({ value: p, label: t(PLATFORM_LABEL[p]), count: count((c) => c.platform === p && okShow(c, show) && okTag(c) && okFrom(c)) }))]} />
        {tags.length > 0 && <FilterPick multi label={t('Tag')} value={tag} onChange={setTag}
          options={[{ value: '', label: t('All tags') }, ...tags.map((x) => ({ value: x.id, label: x.name, count: count((c) => c.tags.includes(x.id) && okShow(c, show) && okPlatform(c) && okFrom(c)) }))]} />}
        {ads.length > 0 && <FilterPick multi label={t('Came from')} value={from} onChange={setFrom}
          options={[{ value: '', label: t('Anywhere') }, ...ads.map(([value, label]) => ({ value, label, count: count((c) => !!c.ad && adKey(c.ad) === value && okShow(c, show) && okPlatform(c) && okTag(c)) })), { value: NO_AD, label: t('No ad'), count: count((c) => !c.ad && okShow(c, show) && okPlatform(c) && okTag(c)) }]} />}
      </FilterBar>
      {error && <p className="banner banner-bad mt-late" dir="auto">{/permission/i.test(error) ? problem(error) : error}</p>}
      <div className={desktop ? 'mt-split ib-split' : ''}>
        <div className="mt-list">
          {list === null ? !error && <p className="muted">{t('Loading…')}</p>
            : shown.length === 0 ? <Empty icon="chat" text={all.length === 0 ? t('No chats yet. Messages from Facebook and Instagram show here once they are connected.') : t('No chat matches these filters.')} />
              : shown.map((c) => (
                <button key={c.id} className={`mt-card ib-card${c.id === selected && desktop ? ' sel' : ''}${chatUnread(c) ? ' ib-new' : ''}`} onClick={() => setSelected(c.id)}>
                  <span className="mt-row"><b dir="auto">{nameFor(c)}</b><small className="muted">{when(c.lastAt)}</small></span>
                  <span className="ib-last t2" dir="auto">{c.lastOut ? `${t('You')}: ` : ''}{c.lastText}</span>
                  <span className="mt-row">
                    <small className="muted" dir="auto">{[t(PLATFORM_LABEL[c.platform]), c.ad ? adName(c.ad) : ''].filter(Boolean).join(' · ')}</small>
                    {chatUnread(c) ? <span className="chip chip-info">{t('New')}</span> : waitsForUs(c) ? <span className="chip chip-warn">{t('Not answered')}</span> : null}
                  </span>
                  <TagChips ids={c.tags} tags={tags} />
                </button>
              ))}
          {all.length >= size && <button className="btn" onClick={() => setSize(size + PAGE)}>{t('Show older chats')}</button>}
        </div>
        {desktop && <div className="mt-side">{chat ?? <Empty icon="chat" text={t('Choose a chat to read it.')} />}</div>}
      </div>
      {!desktop && current && <Sheet title={nameFor(current)} onClose={() => setSelected(null)}>{chat}</Sheet>}
      {managing && <TagsSheet tags={tags} onClose={() => setManaging(false)} />}
    </div>
  )
}

function FileView({ f }: { f: InboxFile }) {
  const [gone, setGone] = useState(false)
  const label = f.n || t(FILE_LABEL[f.k])
  if (!f.u) return <span className="muted">[{label}]</span>
  if (f.k === 'image' && !gone) return <a href={f.u} target="_blank" rel="noreferrer"><img src={f.u} alt={label} loading="lazy" referrerPolicy="no-referrer" onError={() => setGone(true)} /></a>
  if (f.k === 'audio') return <audio controls preload="none" src={f.u} />
  if (f.k === 'video') return <video controls preload="none" src={f.u} />
  return <a href={f.u} target="_blank" rel="noreferrer" dir="auto">{label}</a>
}

function ChatPane({ c, tags }: { c: InboxChat; tags: Tag[] }) {
  const [older, setOlder] = useState<InboxMsg[] | null>(null)
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const box = useRef<HTMLDivElement>(null)
  // Reading a chat marks it as seen for the whole team, also when a message arrives while it is open.
  useEffect(() => { if (chatUnread(c)) inbox.markSeen(c).catch(console.error) }, [c])
  useEffect(() => { if (box.current) box.current.scrollTop = box.current.scrollHeight }, [c.lastAt])

  const run = async (job: Promise<unknown>, done?: () => void) => {
    setBusy(true)
    try { await job; done?.() } catch (e) { refused(e) }
    setBusy(false)
  }
  const toggle = (id: string) => run(inbox.setTags(c, c.tags.includes(id) ? c.tags.filter((x) => x !== id) : [...c.tags, id]))
  const mayLead = allowed('inbox.lead') && (allowed('leads') || allowed('leads.edit'))
  const addLead = () => run((async () => {
    const l = await leads.create(leadFrom(c))
    track('leads', 'lead.added', { what: l.name, note: `${t(PLATFORM_LABEL[c.platform])} · ${t('Inbox')}`, ref: l.id })
    await inbox.setLead(c, l.id)
  })(), () => showToast(t('Added to Leads')))

  const msgs = [...(older ?? []), ...c.msgs]
  let lastDay = ''
  return (
    <div className="mt-detail">
      <div className="mt-head">
        <div>
          <div className="mt-no">{t(PLATFORM_LABEL[c.platform])}{c.username && <> · <bdi dir="ltr">@{c.username}</bdi></>}{chatPhone(c) && <> · <bdi dir="ltr">{chatPhone(c)}</bdi></>}</div>
          <h2 dir="auto">{nameFor(c)}</h2>
        </div>
        <div className="mt-acts">
          {c.link && <a className="btn btn-sm" href={c.link} target="_blank" rel="noreferrer"><Icon name="link" size={18} />{t('Open chat')}</a>}
          {c.leadId ? <a className="btn btn-sm" href="#/leads"><Icon name="check" size={18} />{t('In Leads')}</a>
            : mayLead && <button className="btn btn-sm btn-primary" disabled={busy} onClick={addLead}><Icon name="plus" size={18} />{t('Add to Leads')}</button>}
        </div>
      </div>
      {c.ad && <div className="ib-ad">
        {c.ad.photo && <img src={c.ad.photo} alt="" referrerPolicy="no-referrer" onError={(e) => { e.currentTarget.hidden = true }} />}
        <span><small className="muted">{t('Came from the ad')}</small><b dir="auto">{adName(c.ad)}</b></span>
      </div>}
      <div className="hub-msgs ib-msgs" role="log" ref={box} aria-label={tn('Messages with %name', { name: nameFor(c) })}>
        {c.oldUntil > 0 && older === null && <button className="btn btn-sm" disabled={busy} onClick={() => run(inbox.older(c).then(setOlder))}>{t('Show earlier messages')}</button>}
        {msgs.map((m) => {
          const day = new Date(m.at).toLocaleDateString(locale(), { weekday: 'long', day: 'numeric', month: 'long' })
          const head = day !== lastDay
          lastDay = day
          return (
            <div key={m.id} className="hub-msg-wrap">
              {head && <p className="hub-day muted">{day}</p>}
              <div className={`hub-msg${m.out ? ' hub-msg-me' : ''}`}>
                {m.files.map((f, i) => <FileView key={i} f={f} />)}
                {m.t && <span dir="auto">{m.t}</span>}
                <small>{new Date(m.at).toLocaleTimeString(locale(), { hour: '2-digit', minute: '2-digit' })}</small>
              </div>
            </div>
          )
        })}
      </div>
      {(allowed('inbox.tags') ? tags.length > 0 : c.tags.length > 0) && <div>
        <h3 className="mt-h3">{t('Tags')}</h3>
        {allowed('inbox.tags')
          ? <div className="mt-quick">{tags.map((x) => <button key={x.id} className={c.tags.includes(x.id) ? 'on' : ''} aria-pressed={c.tags.includes(x.id)} disabled={busy || (!c.tags.includes(x.id) && c.tags.length >= MAX_CHAT_TAGS)} onClick={() => toggle(x.id)} dir="auto">{x.name}</button>)}</div>
          : <TagChips ids={c.tags} tags={tags} />}
      </div>}
      {(allowed('inbox.notes') || c.notes.length > 0) && <div>
        <h3 className="mt-h3">{t('Notes')}</h3>
        {allowed('inbox.notes') && <div className="hub-write">
          <textarea dir="auto" rows={1} value={note} maxLength={MAX_NOTE} placeholder={t('Write a note for the team')} aria-label={t('Write a note for the team')} onChange={(e) => setNote(e.target.value)} />
          <button className="btn btn-primary" disabled={busy || !note.trim()} onClick={() => run(inbox.addNote(c, note), () => setNote(''))}>{t('Add')}</button>
        </div>}
        <ul className="ib-notes">
          {[...c.notes].reverse().map((n) => <li key={`${n.at}-${n.by}`}><p dir="auto">{n.t}</p><small className="muted">{when(n.at)} · {nameOf(n.by, n.byName) || t('Someone')}</small></li>)}
        </ul>
      </div>}
    </div>
  )
}

function TagsSheet({ tags, onClose }: { tags: Tag[]; onClose: () => void }) {
  const [list, setList] = useState<Tag[]>(tags)
  const [busy, setBusy] = useState(false)
  const set = (id: string, patch: Partial<Tag>) => setList((l) => l.map((x) => (x.id === id ? { ...x, ...patch } : x)))
  const save = async () => {
    setBusy(true)
    try { await inbox.saveTags(cleanTags(list)); onClose() } catch (e) { refused(e) }
    setBusy(false)
  }
  return (
    <Sheet title={t('Tags')} onClose={onClose} footer={<>
      <button className="btn" onClick={onClose}>{t('Cancel')}</button>
      <button className="btn btn-primary" disabled={busy} onClick={save}>{t('Save')}</button>
    </>}>
      <div className="form">
        <p className="hint">{t('Your own tags for chats. They stay in Static OS and are never sent to Facebook. Deleting a tag takes it off every chat.')}</p>
        {list.map((x) => (
          <div key={x.id} className="ib-tagrow">
            <input value={x.name} maxLength={40} dir="auto" aria-label={t('Tag name')} placeholder={t('Tag name')} onChange={(e) => set(x.id, { name: e.target.value })} />
            <select value={x.tone} aria-label={t('Colour')} onChange={(e) => set(x.id, { tone: e.target.value as Tone })}>{TONES.map((c) => <option key={c} value={c}>{t(TONE_LABEL[c])}</option>)}</select>
            <button className="btn btn-sm mt-del" aria-label={t('Delete')} onClick={() => setList((l) => l.filter((y) => y.id !== x.id))}><Icon name="trash" size={18} /></button>
          </div>
        ))}
        <button className="btn" onClick={() => setList((l) => [...l, { id: newTagId(), name: '', tone: '' }])}><Icon name="plus" size={18} />{t('New tag')}</button>
      </div>
    </Sheet>
  )
}
