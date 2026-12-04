import { useCallback, useEffect, useState } from 'react'
import { nameOf, useProfiles } from '../data/profiles'
import { firestore } from '../data/firebase'
import type { Session } from '../data/store'
import { accept, BUILT_IN, decline, deleteRole, loadTeam, MENU_PAGES, newRoleId, PAGE_LABEL, PAGES, pageState, partsOf, PERM_GROUPS, PERM_LABEL, PERMS, type PermGroup, removeMember, resetCode, saveRole, setRole, type Member, type Page, type Perm, type RoleDef, type Team } from '../data/team'
import { t, tn } from '../i18n'
import { Avatar, Chip, Icon, showToast } from './ui'

/** The people, requests, code and roles, read once when Settings opens and again after each change. */
export function useTeam(enabled = true) {
  const [team, setTeam] = useState<Team | null>(null)
  const [error, setError] = useState('')
  const load = useCallback(() => {
    if (!firestore || !enabled) return
    loadTeam(firestore).then((x) => { setTeam(x); setError('') }, (e: Error) => setError(e.message))
  }, [enabled])
  useEffect(load, [load])
  /** Runs one change, says so, and reads the lists again. */
  const run = (work: Promise<unknown>, message: string) =>
    work.then(() => { showToast(t(message)); load() }, (e: Error) => setError(e.message))
  return { team, error, run }
}
export type TeamState = ReturnType<typeof useTeam>

const roleNameOf = (team: Team, role: string) => (role === 'owner' ? t('Owner') : (team.roles.find((r) => r.id === role)?.name ?? t('No role')))

/** The system code, the people asking to join and the people inside. Owner and people managers only. */
export function PeoplePanel({ session, state }: { session: Session; state: TeamState }) {
  useProfiles()
  const { team, error, run } = state
  const [confirm, setConfirm] = useState('')
  const owner = session.role === 'owner'
  const me = session.user?.uid
  const db = firestore!
  if (!team) return error ? <p className="bad">{error}</p> : <p className="hint">{t('Loading…')}</p>
  const act = (work: Promise<unknown>, message: string) => run(work, message).then(() => setConfirm(''))
  const copy = () => navigator.clipboard.writeText(team.code).then(() => showToast(t('Code copied')), () => showToast(t('Could not copy. Select the code and copy it by hand.')))
  const permsOf = (role: string) => team.roles.find((r) => r.id === role)?.perms ?? []
  const canRemove = (m: Member) => m.uid !== me && m.role !== 'owner' && (owner || !permsOf(m.role).includes('people'))

  return (
    <div className="set-panel">
      <section className="set-card">
        <header className="set-card-head"><h3>{t('System code')}</h3></header>
        <p className="hint">{t('Give this code only to the person you want in. They ask to join with it and you accept them. A new code is made automatically each time someone is accepted, so a code cannot be reused or passed on.')}</p>
        <code className="code" dir="ltr">{team.code || '—'}</code>
        <div className="actions">
          <button className="btn btn-primary" onClick={copy} disabled={!team.code}><Icon name="link" size={18} />{t('Copy')}</button>
          {owner && (confirm === 'reset' ? (
            <>
              <button className="btn btn-danger" onClick={() => act(resetCode(db), 'New code made')}>{t('Yes, make a new code')}</button>
              <button className="btn btn-ghost" onClick={() => setConfirm('')}>{t('Cancel')}</button>
            </>
          ) : (
            <button className="btn" onClick={() => setConfirm('reset')}><Icon name="redo" size={18} />{t('New code')}</button>
          ))}
        </div>
        {confirm === 'reset' && <p className="hint">{t('The old code stops working, and the people still waiting have to ask again with the new one.')}</p>}
      </section>

      <section className="set-card">
        <header className="set-card-head"><h3>{t('Asking to join')}</h3><span className="group-count">{team.requests.length}</span></header>
        {!team.requests.length && <p className="hint">{t('Nobody is waiting.')}</p>}
        {team.requests.map((r) => (
          <div key={r.uid} className="person">
            <Avatar uid={r.uid} name={r.name || r.email} />
            <span className="person-main"><b dir="auto">{r.name || r.email}</b><span className="muted small" dir="ltr">{r.email}</span></span>
            <span className="person-acts">
              <button className="btn btn-primary" onClick={() => act(accept(db, r), 'Accepted')}>{t('Accept')}</button>
              <button className="btn" onClick={() => act(decline(db, r), 'Declined')}>{t('Decline')}</button>
            </span>
          </div>
        ))}
      </section>

      <section className="set-card">
        <header className="set-card-head"><h3>{t('Members')}</h3><span className="group-count">{team.members.length}</span></header>
        {team.members.map((m) => (
          <div key={m.uid} className="person">
            <Avatar uid={m.uid} name={nameOf(m.uid, m.name || m.email)} />
            <span className="person-main"><b dir="auto">{nameOf(m.uid, m.name || m.email)}{m.uid === me && ` (${t('you')})`}</b><span className="muted small" dir="ltr">{m.email}</span></span>
            <span className="person-acts">
              {owner && m.role !== 'owner' ? (
                <select className="role-pick" aria-label={t('Role')} value={team.roles.some((r) => r.id === m.role) ? m.role : ''} onChange={(e) => e.target.value && act(setRole(db, m, e.target.value, { from: roleNameOf(team, m.role), to: roleNameOf(team, e.target.value) }), 'Saved')}>
                  {!team.roles.some((r) => r.id === m.role) && <option value="">{t('No role')}</option>}
                  {team.roles.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
                </select>
              ) : (
                <Chip tone={m.role === 'owner' ? 'good' : 'neutral'}>{roleNameOf(team, m.role)}</Chip>
              )}
              {canRemove(m) && (confirm === m.uid ? (
                <>
                  <button className="btn btn-danger" onClick={() => act(removeMember(db, m), 'Removed')}>{t('Yes, remove')}</button>
                  <button className="btn btn-ghost" onClick={() => setConfirm('')}>{t('Cancel')}</button>
                </>
              ) : (
                <button className="icon-btn" onClick={() => setConfirm(m.uid)} aria-label={t('Remove')} title={t('Remove')}><Icon name="trash" size={18} /></button>
              ))}
            </span>
          </div>
        ))}
      </section>
      {error && <p className="bad">{error}</p>}
    </div>
  )
}

/** The roles the owner makes: what each may do and which pages it sees. Owner only. */
export function RolesPanel({ state }: { state: TeamState }) {
  const { team, error, run } = state
  const [roles, setRoles] = useState<RoleDef[] | null>(null)
  const [open, setOpen] = useState('')
  const [confirm, setConfirm] = useState('')
  // Start from the saved roles, and again after each save (keeping a new role that is not saved yet).
  const [seen, setSeen] = useState<Team | null>(null)
  if (team && team !== seen) {
    setSeen(team)
    setRoles((list) => {
      const mine = (id: string) => list?.find((r) => r.id === id)
      const was = (id: string) => seen?.roles.find((r) => r.id === id)
      // A role someone is still editing keeps their edits; a new role that is not saved yet stays.
      const kept = team.roles.map((r) => { const m = mine(r.id); const w = was(r.id); return m && w && JSON.stringify(m) !== JSON.stringify(w) ? m : r })
      return [...kept, ...(list ?? []).filter((r) => !team.roles.some((x) => x.id === r.id) && !was(r.id))]
    })
  }
  if (!team || !roles) return error ? <p className="bad">{error}</p> : <p className="hint">{t('Loading…')}</p>
  const db = firestore!
  const editRole = (id: string, patch: Partial<RoleDef>) => setRoles(roles.map((r) => (r.id === id ? { ...r, ...patch } : r)))
  const tick = (r: RoleDef, p: Perm, on: boolean) => editRole(r.id, { perms: PERMS.filter((x) => (x === p ? on : r.perms.includes(x))) })
  // One menu page can be several stored ids (Designer is Offers + Designs): ticking it gives or takes all of them.
  const page = (r: RoleDef, p: Page, on: boolean) => editRole(r.id, { pages: PAGES.filter((x) => (partsOf(p).includes(x) ? on : r.pages.includes(x))) })
  const changed = (r: RoleDef) => JSON.stringify(r) !== JSON.stringify(team.roles.find((x) => x.id === r.id))
  const builtIn = (id: string) => BUILT_IN.some((r) => r.id === id)
  const add = () => {
    const r: RoleDef = { id: newRoleId(), name: '', perms: [], pages: [...PAGES] }
    setRoles([...roles, r])
    setOpen(r.id)
  }

  return (
    <div className="set-panel form">
      <p className="hint">{t('A role is a set of permissions. Tick what each role may do, then give the role to people in People. The owner can always do everything.')}</p>
      {roles.map((r) => {
        const saved = team.roles.some((x) => x.id === r.id)
        const used = team.members.filter((m) => m.role === r.id).length
        const isOpen = open === r.id
        return (
          <section key={r.id} className={`set-card role-card${isOpen ? ' open' : ''}`}>
            <button className="role-sum" onClick={() => setOpen(isOpen ? '' : r.id)} aria-expanded={isOpen}>
              <Icon name="shield" size={20} />
              <span className="role-sum-main">
                <b dir="auto">{r.name || t('New role')}</b>
                <span className="muted small">{[tn(r.perms.length === 1 ? '1 permission' : '%n permissions', { n: r.perms.length }), tn(menuPages(r) === 1 ? '1 page' : '%n pages', { n: menuPages(r) }), tn(used === 1 ? '1 person' : '%n people', { n: used })].join(' · ')}</span>
              </span>
              {saved && changed(r) && <Chip tone="warn">{t('Not saved')}</Chip>}
              <Icon name={isOpen ? 'minus' : 'plus'} size={18} />
            </button>
            {isOpen && (
              <div className="role-body">
                <label><span>{t('Role name')}</span><input dir="auto" maxLength={60} value={r.name} onChange={(e) => editRole(r.id, { name: e.target.value })} /></label>
                <RolePerms role={r} tick={tick} tickMany={(list, on) => editRole(r.id, { perms: PERMS.filter((x) => (list.includes(x) ? on : r.perms.includes(x))) })} page={page} />
                <p className="hint">{t('Home and Settings are always shown. A page also needs its permission to do anything there.')}</p>
                <div className="actions">
                  <button className="btn btn-primary" disabled={!r.name.trim() || (saved && !changed(r))} onClick={() => run(saveRole(db, r), 'Saved')}>{t('Save')}</button>
                  {saved && changed(r) && <button className="btn btn-ghost" onClick={() => editRole(r.id, team.roles.find((x) => x.id === r.id)!)}>{t('Undo changes')}</button>}
                  {!builtIn(r.id) && (!saved ? (
                    <button className="btn btn-ghost" onClick={() => setRoles(roles.filter((x) => x.id !== r.id))}>{t('Cancel')}</button>
                  ) : used ? (
                    <span className="muted small">{tn(used === 1 ? '1 person has this role, so it cannot be deleted.' : '%n people have this role, so it cannot be deleted.', { n: used })}</span>
                  ) : confirm === r.id ? (
                    <button className="btn btn-danger" onClick={() => run(deleteRole(db, r), 'Deleted').then(() => setConfirm(''))}>{t('Yes, delete')}</button>
                  ) : (
                    <button className="btn btn-ghost" onClick={() => setConfirm(r.id)}><Icon name="trash" size={18} />{t('Delete role')}</button>
                  ))}
                </div>
              </div>
            )}
          </section>
        )
      })}
      <button className="btn" onClick={add}><Icon name="plus" size={18} />{t('Add a role')}</button>
      {error && <p className="bad">{error}</p>}
    </div>
  )
}

type Show = 'all' | 'on' | 'off'
/**
 * The tick boxes of one role, one closed group per app. Searching or choosing what to show opens the groups that
 * have a match and hides the rest. Each group says how many of its permissions are ticked.
 */
function RolePerms({ role, tick, tickMany, page }: { role: RoleDef; tick: (r: RoleDef, p: Perm, on: boolean) => void; tickMany: (list: Perm[], on: boolean) => void; page: (r: RoleDef, p: Page, on: boolean) => void }) {
  const [query, setQuery] = useState('')
  const [show, setShow] = useState<Show>('all')
  const [opened, setOpened] = useState<string[]>([])
  const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean)
  const filtering = words.length > 0 || show !== 'all'
  const matches = (p: Perm) => {
    if (show === 'on' && !role.perms.includes(p)) return false
    if (show === 'off' && role.perms.includes(p)) return false
    const text = [...PERM_LABEL[p], ...PERM_LABEL[p].map((x) => t(x))].join(' ').toLowerCase()
    return words.every((w) => text.includes(w))
  }
  const toggle = (id: string) => setOpened(opened.includes(id) ? opened.filter((x) => x !== id) : [...opened, id])
  const groups = PERM_GROUPS.map((g) => ({ g, sections: g.sections.map((s) => ({ ...s, perms: s.perms.filter(matches) })).filter((s) => s.perms.length) })).filter((x) => !filtering || x.sections.length)
  const allOpen = PERM_GROUPS.every((g) => opened.includes(g.id))

  return (
    <div className="perm-list">
      <div className="perm-tools">
        <label className="perm-search">
          <Icon name="search" size={18} />
          <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder={t('Find a permission')} aria-label={t('Find a permission')} />
        </label>
        <select value={show} onChange={(e) => setShow(e.target.value as Show)} aria-label={t('Show')}>
          <option value="all">{t('All permissions')}</option>
          <option value="on">{t('Only ticked')}</option>
          <option value="off">{t('Only not ticked')}</option>
        </select>
        {!filtering && <button type="button" className="btn btn-ghost" onClick={() => setOpened(allOpen ? [] : PERM_GROUPS.map((g) => g.id))}>{t(allOpen ? 'Close all' : 'Open all')}</button>}
      </div>
      {!groups.length && <p className="hint">{t('No permission matches.')}</p>}
      {groups.map(({ g, sections }) => (
        <PermGroupCard key={g.id} g={g} sections={sections} role={role} open={filtering || opened.includes(g.id)} onToggle={filtering ? undefined : () => toggle(g.id)} tick={tick} tickMany={tickMany} page={page} />
      ))}
    </div>
  )
}

/** How many menu pages a role sees (Designer counts once). */
const menuPages = (r: RoleDef) => MENU_PAGES.filter((p) => pageState(r.pages, p) !== 'none').length

function PermGroupCard({ g, sections, role, open, onToggle, tick, tickMany, page }: { g: PermGroup; sections: PermGroup['sections']; role: RoleDef; open: boolean; onToggle?: () => void; tick: (r: RoleDef, p: Perm, on: boolean) => void; tickMany: (list: Perm[], on: boolean) => void; page: (r: RoleDef, p: Page, on: boolean) => void }) {
  const on = g.perms.filter((p) => role.perms.includes(p)).length
  const pagesOn = g.pages.filter((p) => pageState(role.pages, p) !== 'none').length
  return (
    <div className={`perm-group${open ? ' open' : ''}`}>
      <button type="button" className="perm-group-head" onClick={onToggle} aria-expanded={open} disabled={!onToggle}>
        <span className="perm-group-icon"><Icon name={g.icon} size={18} /></span>
        <span className="perm-group-main"><b>{t(g.title)}</b><span className="muted small">{t(g.hint)}</span></span>
        <span className={`perm-count${on ? ' on' : ''}`}>{tn('%n of %m', { n: on, m: g.perms.length })}</span>
        {onToggle && <span className="perm-chev"><Icon name="right" size={18} /></span>}
      </button>
      {open && (
        <div className="perm-group-body">
          {g.pages.length > 0 && (
            <div className="page-pills" role="group" aria-label={t('Pages this role sees')}>
              <span className="muted small">{tn(pagesOn === 1 ? 'In the menu (1 page)' : 'In the menu (%n pages)', { n: pagesOn })}</span>
              {g.pages.map((p) => {
                // 'some': a role saved with only part of it (for example only Designs). Ticking it then gives all.
                const st = pageState(role.pages, p)
                return (
                  <label key={p} className={`page-pill${st !== 'none' ? ' on' : ''}`} title={st === 'some' ? t('Only part of this page. Tick to give all of it.') : undefined}>
                    <input type="checkbox" checked={st === 'all'} onChange={(e) => page(role, p, e.target.checked)} />
                    {st === 'all' && <Icon name="check" size={14} />}{t(PAGE_LABEL[p])}{st === 'some' && <span className="muted small"> ({t('part')})</span>}
                  </label>
                )
              })}
            </div>
          )}
          {onToggle && (
            <div className="perm-bulk">
              <button type="button" className="link-btn" disabled={on === g.perms.length} onClick={() => tickMany(g.perms, true)}>{t('Tick all')}</button>
              <button type="button" className="link-btn" disabled={!on} onClick={() => tickMany(g.perms, false)}>{t('Clear all')}</button>
            </div>
          )}
          {sections.map((s) => (
            <div key={s.title || g.id} className="perm-section">
              {s.title && <h4>{t(s.title)}</h4>}
              {s.perms.map((p) => (
                <label key={p} className="check perm">
                  <input type="checkbox" checked={role.perms.includes(p)} onChange={(e) => tick(role, p, e.target.checked)} />
                  <span><b>{t(PERM_LABEL[p][0])}</b><small className="muted">{t(PERM_LABEL[p][1])}</small></span>
                </label>
              ))}
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
