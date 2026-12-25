import { Fragment, lazy, Suspense, useCallback, useEffect, useState } from 'react'
import { loadHub, seesHub, useHubAccess } from './data/hub'
import { HomeView, type Tab } from './components/HomeView'
import { JoinScreen } from './components/JoinScreen'
import { Bell } from './components/Bell'
import type { Task } from './data/tasks'
import { showHrSection, showOnlyProducts } from './data/kept'
import { agoLabel, Avatar, Icon, NavLink, showToast, Toast } from './components/ui'
import { myNameFor, useProfiles } from './data/profiles'
import { AppsMenu, usePins } from './components/AppsMenu'
import { useDesktop } from './components/useDesktop'
import { cairoNow, offerOf, stageOf } from './data/logic'
import { applyEditToStored, builderOpen, edits } from './data/builder'
import { HEALTH_URL, spanLabel, useHealth, watchHealth } from './data/health'
import { firestore } from './data/firebase'
import { ClockPrompt } from './components/ClockPrompt'
import { AskAlerts } from './components/AskPrice'
import { allowed, designer, isOwner, myId, ownOffer, postWork, seesDesigner, seesOffers, seesPage, signIn, signOutNow, useSession } from './data/store'
import { OFFERS_APP, type Perm } from './data/team'
import { locale, t, tn, useLang } from './i18n'
import { useEngineSignal } from './data/nudge'
import { APP_GROUPS, AppIcon, Launcher } from './components/Launcher'
import { useLayout } from './layout'

// Each app is its own download, fetched the first time it is opened, so the home screen starts with only what it needs.
// The app in the address (a reload inside Prices) starts downloading at once, alongside the sign-in, and once the
// first screen is up the rest are fetched quietly in the background, so opening any of them later is instant.
const LOADERS = {
  brainstorm: () => import('./components/BrainstormView').then((m) => ({ default: m.BrainstormView })),
  builder: () => import('./components/BuilderView').then((m) => ({ default: m.BuilderView })),
  database: () => import('./components/DatabaseView').then((m) => ({ default: m.DatabaseView })),
  activity: () => import('./components/ActivityView').then((m) => ({ default: m.ActivityView })),
  health: () => import('./components/HealthView').then((m) => ({ default: m.HealthView })),
  maintenance: () => import('./components/MaintenanceView').then((m) => ({ default: m.MaintenanceView })),
  inbox: () => import('./components/InboxView').then((m) => ({ default: m.InboxView })),
  leads: () => import('./components/LeadsView').then((m) => ({ default: m.LeadsView })),
  followups: () => import('./components/FollowUpsView').then((m) => ({ default: m.FollowUpsView })),
  hub: () => import('./components/HubView').then((m) => ({ default: m.HubView })),
  orders: () => import('./components/OrdersView').then((m) => ({ default: m.OrdersView })),
  prices: () => import('./components/PricesView').then((m) => ({ default: m.PricesView })),
  hr: () => import('./components/HrView').then((m) => ({ default: m.HrView })),
  offers: () => import('./components/OffersView').then((m) => ({ default: m.OffersView })),
  // Offers (in Shop) and Designer are the same screen, each showing its own part.
  deals: () => import('./components/OffersView').then((m) => ({ default: m.OffersView })),
  fix: () => import('./components/FixView').then((m) => ({ default: m.FixView })),
  calendar: () => import('./components/PlannerView').then((m) => ({ default: m.PlannerView })),
  posted: () => import('./components/PostedView').then((m) => ({ default: m.PostedView })),
  post: () => import('./components/PostSheet').then((m) => ({ default: m.PostSheet })),
  newPost: () => import('./components/NewPostSheet').then((m) => ({ default: m.NewPostSheet })),
  settings: () => import('./components/SettingsSheet').then((m) => ({ default: m.SettingsSheet })),
}
const BrainstormView = lazy(LOADERS.brainstorm)
const BuilderView = lazy(LOADERS.builder)
const DatabaseView = lazy(LOADERS.database)
const ActivityView = lazy(LOADERS.activity)
const HealthView = lazy(LOADERS.health)
const MaintenanceView = lazy(LOADERS.maintenance)
const InboxView = lazy(LOADERS.inbox)
const LeadsView = lazy(LOADERS.leads)
const FollowUpsView = lazy(LOADERS.followups)
const HubView = lazy(LOADERS.hub)
const OrdersView = lazy(LOADERS.orders)
const PricesView = lazy(LOADERS.prices)
const HrView = lazy(LOADERS.hr)
const OffersView = lazy(LOADERS.offers)
const FixView = lazy(LOADERS.fix)
const PlannerView = lazy(LOADERS.calendar)
const PostedView = lazy(LOADERS.posted)
const PostSheet = lazy(LOADERS.post)
const NewPostSheet = lazy(LOADERS.newPost)
const SettingsSheet = lazy(LOADERS.settings)
/** Starts downloading an app (a second call reuses the first download). */
const fetchApp = (id: string) => void (LOADERS as Record<string, (() => Promise<unknown>) | undefined>)[id]?.().catch(() => {})
// The app in the address, and an open review link (#/review), start downloading with the rest of the start-up.
fetchApp(location.hash.startsWith('#/review') ? 'offers' : location.hash.replace(/^#\/([a-z]+).*/, '$1'))
let fetchedAll = false
/** After the first screen: every other app, one after another while the browser is idle. */
function fetchAllLater() {
  if (fetchedAll) return
  fetchedAll = true
  const idle = (go: () => void) => ('requestIdleCallback' in window ? requestIdleCallback(go, { timeout: 4000 }) : setTimeout(go, 1500))
  const ids = Object.keys(LOADERS)
  const next = () => { const id = ids.shift(); if (id) { fetchApp(id); idle(next) } }
  idle(next)
}

/** What a tab needs. A tab the person's role cannot use is not shown. */
const NEEDS: Partial<Record<Tab, Perm>> = { fix: 'fix', calendar: 'schedule', activity: 'activity.view', health: 'health.view', brainstorm: 'brainstorm', maintenance: 'tickets', orders: 'orders', inbox: 'inbox' }

const ALL_TABS: { id: Tab; label: string; icon: string }[] = [
  { id: 'home', label: 'Home', icon: 'home' },
  { id: 'dashboard', label: 'Dashboard', icon: 'home' },
  { id: 'fix', label: 'Fix', icon: 'fix' },
  { id: 'database', label: 'Database', icon: 'database' },
  { id: 'prices', label: 'Prices', icon: 'prices' },
  { id: 'builder', label: 'Builder', icon: 'builder' },
  { id: 'deals', label: 'Offers', icon: 'offer' },
  { id: 'inbox', label: 'Inbox', icon: 'chat' },
  { id: 'orders', label: 'Orders', icon: 'cart' },
  { id: 'leads', label: 'Leads', icon: 'user' },
  { id: 'followups', label: 'Store follow-up', icon: 'phone' },
  { id: 'calendar', label: 'Planner', icon: 'calendar' },
  { id: 'brainstorm', label: 'Brainstorm', icon: 'idea' },
  { id: 'posted', label: 'Posted', icon: 'posted' },
  { id: 'hub', label: 'Hub', icon: 'hub' },
  { id: 'offers', label: OFFERS_APP, icon: 'designer' },
  { id: 'maintenance', label: 'Maintenance', icon: 'wrench' },
  { id: 'hr', label: 'HR', icon: 'badge' },
  { id: 'activity', label: 'Activity', icon: 'clock' },
  { id: 'health', label: 'System health', icon: 'pulse' },
]

type Overlay = { kind: 'post'; id: string } | { kind: 'new' } | { kind: 'settings' } | { kind: 'apps' } | null

// A tab can carry more after its name (the planner keeps its day there: #/calendar/2026-11-16).
// Review is part of the offers app now: an old #/review link opens it.
const tabFromHash = (): Tab => (location.hash.startsWith('#/review') ? 'offers' : ALL_TABS.find((x) => location.hash === `#/${x.id}` || location.hash.startsWith(`#/${x.id}/`))?.id ?? 'home')

/** Sidebar headings, from the app groups. Fix and Database sit right under Dashboard with no heading. */
const groupOf = (id: string) => {
  const g = APP_GROUPS.find((x) => x.ids.includes(id))
  return !g || g === APP_GROUPS[0] ? '' : g.title
}

/** The engine is "quiet" when it has not written its sign of life for this long. */
// The engine's timed run (which writes the heartbeat) is now hourly; the app's signals start everything else.
const QUIET_MS = 75 * 60 * 1000

/** The start-up screen: the same one index.html shows before the app has loaded, so nothing jumps. */
const Booting = () => <div className="splash"><img className="splash-logo" src={`${import.meta.env.BASE_URL}static-logo.png`} alt="Static" /><p>{t('Loading…')}</p></div>

export default function App() {
  useLang()
  const session = useSession()
  useProfiles()
  useHubAccess()
  const signal = useEngineSignal()
  // Who is in the Hub (set in the Hub itself): one read once inside.
  const inside = session.mode === 'demo' || session.access === 'in'
  useEffect(() => { if (inside) void loadHub() }, [inside])
  const [wanted, setTab] = useState<Tab>(tabFromHash)
  // The app grid (default) or the older sidebar layout, chosen in Settings.
  const solo = useLayout() === 'grid'
  const TABS = ALL_TABS.filter((x) => (x.id === 'dashboard' ? solo : true)).filter((x) => x.id === 'home' || x.id === 'dashboard' || x.id === 'hub' || x.id === 'activity' || x.id === 'health' || x.id === 'brainstorm' || x.id === 'maintenance' || x.id === 'orders' || x.id === 'leads' || x.id === 'inbox' || x.id === 'followups' || x.id === 'hr' || x.id === 'offers' || x.id === 'deals' || seesPage(x.id)).filter((x) => (x.id === 'hr' ? allowed('hr.clock') || allowed('hr.fix') || allowed('hr') || allowed('hr.device') || allowed('hr.staff') || allowed('hr.leave') || allowed('hr.pen') : x.id === 'maintenance' ? allowed('tickets') || allowed('tickets.edit') : x.id === 'leads' ? allowed('leads') || allowed('leads.edit') || allowed('leads.delete') : x.id === 'followups' ? allowed('followups') || allowed('followups.edit') || allowed('followups.delete') : x.id === 'orders' ? allowed('orders') || allowed('orders.edit') || allowed('orders.change') || allowed('orders.delete') : x.id === 'offers' ? seesDesigner() : x.id === 'deals' ? seesOffers() : x.id === 'hub' ? seesHub() : !NEEDS[x.id] || allowed(NEEDS[x.id]!)))
  const tab = TABS.some((x) => x.id === wanted) ? wanted : 'home'
  // New offers are made on the Offers page (in Shop); they go to Designer once approved.
  const canAdd = allowed('offers.create') && seesOffers()
  const [overlay, setOverlay] = useState<Overlay>(null)
  const desktop = useDesktop()
  const { pins, toggle: togglePin } = usePins(TABS.map((x) => x.id))
  // System health: watched while someone who may see it is in (asks the engine every few minutes, no database reads).
  const seesHealth = TABS.some((x) => x.id === 'health') && (session.mode === 'demo' || session.access === 'in') && (!!HEALTH_URL || !firestore)
  const hs = useHealth()
  useEffect(() => (seesHealth ? watchHealth() : undefined), [seesHealth])
  const serverDown = seesHealth && hs.state === 'down'

  // Someone changed this person's quote (Live quotes) while their Builder was closed: keep the change for when they open it.
  const builderUser = session.mode === 'cloud' && session.access === 'in' && seesPage('builder') ? session.user?.uid : undefined
  useEffect(() => {
    if (!builderUser) return
    return edits.watchMine((e) => {
      if (builderOpen.current) return
      void edits.clearMine()
      if (applyEditToStored(e)) showToast(tn('%name changed your quote. Open the Builder to see it.', { name: e.byName || t('Someone') }))
    })
  }, [builderUser])

  // The tab lives in the address, so the phone's back button moves between screens.
  useEffect(() => {
    const onHash = () => setTab(tabFromHash())
    window.addEventListener('hashchange', onHash)
    return () => window.removeEventListener('hashchange', onHash)
  }, [])
  const go = (next: Tab) => {
    location.hash = `#/${next}`
    window.scrollTo(0, 0)
    document.querySelector('.desk-main')?.scrollTo(0, 0)
  }
  // Keep the open app visible in its group's menu (on a phone the menu scrolls sideways).
  useEffect(() => { document.querySelector('.appbar-menu .on')?.scrollIntoView({ block: 'nearest', inline: 'nearest' }) }, [wanted])
  // A minute tick, so things that depend on the time (a retry that ran out, a quiet engine) update on their own.
  const [, setTick] = useState(0)
  useEffect(() => {
    const id = setInterval(() => setTick((n) => n + 1), 60_000)
    return () => clearInterval(id)
  }, [])
  // An open post is a step in the browser's history too: Back closes it, Forward opens it again.
  useEffect(() => {
    const onPop = () => {
      const id = (history.state as { post?: string } | null)?.post
      setOverlay((cur) => (id ? { kind: 'post', id } : cur?.kind === 'post' ? null : cur))
    }
    window.addEventListener('popstate', onPop)
    return () => window.removeEventListener('popstate', onPop)
  }, [])
  const close = useCallback(() => {
    if ((history.state as { post?: string } | null)?.post) history.back()
    else setOverlay(null)
  }, [])
  const open = (id: string) => {
    history.pushState({ post: id }, '')
    setOverlay({ kind: 'post', id })
  }

  // Once the first screen has its data, the other apps download quietly so they open at once later.
  useEffect(() => { if (session.data.loaded) fetchAllLater() }, [session.data.loaded])

  if (session.mode === 'cloud' && session.user === undefined) return <Booting />
  if (session.mode === 'cloud' && !session.user) {
    return (
      <div className="splash">
        <img className="splash-logo" src={`${import.meta.env.BASE_URL}static-logo.png`} alt="Static" />
        <h1>{t('Static OS')}</h1>
        <p>{t('Prices, PC builds and quotations, offers and posters, in one place.')}</p>
        <button className="btn btn-primary" onClick={signIn}>{t('Sign in with Google')}</button>
        {session.error && <p className="bad">{session.error}</p>}
      </div>
    )
  }
  if (session.mode === 'cloud' && session.access === 'checking') return session.error ? <div className="splash"><p className="bad">{session.error}</p></div> : <Booting />
  if (session.mode === 'cloud' && (session.access === 'outside' || session.access === 'waiting')) return <JoinScreen session={session} />
  if (session.mode === 'cloud' && /permission|insufficient/i.test(session.error)) {
    return (
      <div className="splash">
        <Logo size={72} />
        <p className="bad">{t('This account is not allowed to open the app.')}</p>
        <p dir="ltr">{session.user?.email}</p>
        <p className="hint">{t('If you were given a system code, refresh to get the screen where you can enter it.')}</p>
        <button className="btn btn-primary" onClick={() => location.reload()}>{t('Refresh')}</button>
        <button className="btn" onClick={() => signOutNow()}>{t('Sign out')}</button>
      </div>
    )
  }

  const { data } = session
  const counts: Partial<Record<Tab, number>> = {
    // Offers waiting for this person (ones to approve, or their own that were sent back), and designs to approve.
    deals: seesOffers() ? data.posts.filter((p) => stageOf(p) === 'offer' && (offerOf(p) === 'waiting' ? allowed('offers.approve') && !ownOffer(p) : p.createdBy === myId() || isOwner())).length : 0,
    offers: designer().designs ? data.posts.filter((p) => stageOf(p) === 'review').length : 0,
    fix: data.posts.filter((p) => stageOf(p) === 'fix').length,
  }
  const openPost = overlay?.kind === 'post' ? data.posts.find((p) => p.id === overlay.id) : undefined
  const health = data.health
  // With System health watched, its own check (every few minutes) says whether the server answers; the hourly
  // heartbeat below is only for people who cannot see that page.
  const quiet = !seesHealth && session.mode === 'cloud' && data.loaded && postWork() && (!health || Date.now() - health.lastSync > QUIET_MS)
  // The last knock to the engine did not arrive after a few tries (shown for 30 minutes, or until a knock arrives).
  const unheard = session.mode === 'cloud' && postWork() && signal?.state === 'failed' && Date.now() - signal.at < 30 * 60_000
  const dotBad = quiet || unheard || serverDown
  const dotTitle = serverDown ? t('The server does not answer. Open System health.') : signal && signal.state !== 'failed' ? `${t('Engine received the last change')}: ${agoLabel(signal.at)}` : unheard ? t('The engine did not answer the app') : (health ? agoLabel(health.lastSync) : '')

  const title = t(tab === 'home' ? (desktop ? 'Dashboard' : 'Static OS') : TABS.find((x) => x.id === tab)!.label)
  // A notification opens what it is about: a design opens in Designer, a task typed in the Hub opens My tasks.
  const seesHubTab = TABS.some((y) => y.id === 'hub')
  const openTask = (x: Task) => {
    if (x.app === 'hub') return seesHubTab ? void (location.hash = '#/hub/mine') : undefined
    // A penalty or warning: their own month in HR, My attendance.
    if (x.app === 'hr') {
      if (!TABS.some((y) => y.id === 'hr')) return
      showHrSection('me')
      return go('hr')
    }
    // Products sent from Prices: Prices shows only them, until "Show every product".
    if (x.app === 'prices') {
      if (!TABS.some((y) => y.id === 'prices')) return showToast(t('Your role does not show Prices.'))
      showOnlyProducts(x.items.length ? x.items.map((i) => `${i.c}/${i.p}`) : [x.ref])
      return go('prices')
    }
    const p = x.app === 'designs' ? data.posts.find((q) => q.id === x.ref) : undefined
    if (TABS.some((y) => y.id === 'offers')) go('offers')
    if (p) open(p.id)
    else showToast(t('This design is no longer where you can open it.'))
  }
  const bell = <Bell onOpen={openTask} onAll={seesHubTab ? () => { location.hash = '#/hub/mine' } : undefined} onChat={seesHubTab ? (uid) => { location.hash = `#/hub/chat/${uid}` } : undefined} />
  const banners = (
    <>
      {session.mode === 'demo' && <p className="banner"><b>{t('Demo mode')}.</b> {t('Sample data in this browser. Nothing is posted.')}</p>}
      {serverDown && (
        <p className="banner banner-bad banner-link">
          {tn('The server has not answered for %s. Posts, prices and website orders wait until it is back.', { s: spanLabel(Date.now() - (hs.lastSeen || hs.checkedAt), t) })}
          {tab !== 'health' && <button onClick={() => go('health')}>{t('See system health')}</button>}
        </p>
      )}
      {quiet && <p className="banner banner-bad">{t('The engine has been quiet for a while. Check that n8n is running.')}</p>}
      {unheard && !quiet && <p className="banner banner-bad">{t('The engine did not answer the app. Your change is saved and will be done at the engine\'s next check. Check that n8n is running.')}</p>}
      {session.error && <p className="banner banner-bad" dir="ltr">{session.error}</p>}
    </>
  )
  const page = <Suspense fallback={<div className="splash">{t('Loading…')}</div>}>{!data.loaded ? (
    <div className="splash">{t('Loading…')}</div>
  ) : tab === 'home' && solo ? (
    <Launcher items={TABS.filter((x) => x.id !== 'home')} counts={counts} alerts={serverDown || (hs.state === 'ok' && Object.values(hs.report?.tiles ?? {}).some((x) => x.state === 'bad')) ? ['health'] : []} name={myNameFor(session.user)} uid={session.user?.uid} photo={session.user?.photoURL ?? ''} onGo={(id) => go(id as Tab)} onSettings={() => setOverlay({ kind: 'settings' })} />
  ) : tab === 'home' || tab === 'dashboard' ? (
    <HomeView data={data} go={go} onOpen={open} desktop={desktop} />
  ) : tab === 'prices' ? (
    <PricesView data={data} />
  ) : tab === 'builder' ? (
    <BuilderView />
  ) : tab === 'offers' ? (
    <OffersView key="designs" data={data} onOpen={open} part="designs" />
  ) : tab === 'deals' ? (
    <OffersView key="offers" data={data} onOpen={open} part="offers" />
  ) : tab === 'fix' ? (
    <FixView data={data} onOpen={open} />
  ) : tab === 'calendar' ? (
    <PlannerView data={data} onOpen={open} />
  ) : tab === 'maintenance' ? (
    <MaintenanceView />
  ) : tab === 'inbox' ? (
    <InboxView />
  ) : tab === 'leads' ? (
    <LeadsView />
  ) : tab === 'followups' ? (
    <FollowUpsView />
  ) : tab === 'hub' ? (
    <HubView onOpenTask={openTask} />
  ) : tab === 'orders' ? (
    <OrdersView />
  ) : tab === 'hr' ? (
    <HrView />
  ) : tab === 'brainstorm' ? (
    <BrainstormView data={data} onOpen={open} />
  ) : tab === 'database' ? (
    <DatabaseView data={data} onOpen={open} />
  ) : tab === 'health' ? (
    <HealthView />
  ) : tab === 'activity' ? (
    <ActivityView data={data} onOpen={open} />
  ) : (
    <PostedView data={data} onOpen={open} />
  )}</Suspense>
  const overlays = (
    <>
      <Suspense fallback={null}>
        {openPost && <PostSheet key={openPost.id} post={openPost} data={data} onClose={close} />}
        {overlay?.kind === 'new' && <NewPostSheet data={data} onClose={close} offer />}
        {overlay?.kind === 'settings' && <SettingsSheet session={session} onClose={close} />}
      </Suspense>
      {(session.mode === 'demo' || session.access === 'in') && (allowed('hr.clock') || allowed('hr')) && <ClockPrompt />}
      {(session.mode === 'demo' || session.access === 'in') && (allowed('quotes.asks') || allowed('quotes.ask')) && <AskAlerts />}
      <Toast />
    </>
  )

  // App grid: the home screen is every app as an icon; an open app shows only its own top bar,
  // with the other apps of its group (the poster stages) as a small menu.
  if (solo) {
    const current = TABS.find((x) => x.id === tab)!
    const group = APP_GROUPS.find((g) => g.ids.includes(tab))
    const siblings = group ? TABS.filter((x) => group.ids.includes(x.id)) : []
    const subnav = siblings.length > 1 && (
      <nav className="appbar-menu" aria-label={t(group!.title)}>
        {siblings.map((x) => (
          <NavLink key={x.id} to={x.id} className={x.id === tab ? 'on' : ''} onGo={() => go(x.id)} aria-current={x.id === tab ? 'page' : undefined}>
            {t(x.label)}
            {counts[x.id] ? <i className={x.id === 'fix' ? 'count count-bad' : 'count'}>{counts[x.id]}</i> : null}
          </NavLink>
        ))}
      </nav>
    )
    const home = tab === 'home'
    const name = myNameFor(session.user) || t('Demo mode')
    const addHere = canAdd && tab === 'deals'
    const bar = (
      <header className="appbar">
        {home ? (
          <span className="appbar-brand"><Logo size={desktop ? 34 : 30} /><span>Static <b>OS</b></span>{bell}</span>
        ) : (
          <>
            <button className="icon-btn appbar-home" onClick={() => go('home')} aria-label={t('All apps')} title={t('All apps')}><Icon name="apps" size={20} /></button>
            <span className="appbar-app"><AppIcon id={tab} icon={current.icon} size={desktop ? 34 : 30} /><h1>{t(current.label)}</h1></span>
            {desktop && subnav}
          </>
        )}
        <span className="appbar-end">
          {!home && bell}
          {desktop && addHere && <button className="btn btn-primary" onClick={() => setOverlay({ kind: 'new' })}><Icon name="plus" size={20} />{t('New offer')}</button>}
          {session.mode === 'cloud' && (postWork() || seesHealth) && (seesHealth ? <button className={`health health-btn${dotBad ? ' health-bad' : ''}`} title={dotTitle} aria-label={t('System health')} onClick={() => go('health')} /> : <span className={`health${dotBad ? ' health-bad' : ''}`} title={dotTitle} />)}
          <button className="icon-btn" onClick={() => setOverlay({ kind: 'settings' })} aria-label={t('Settings')} title={t('Settings')}><Icon name="settings" /></button>
          {desktop && <button className="avatar-btn" onClick={() => setOverlay({ kind: 'settings' })} aria-label={t('Settings')}><Avatar uid={session.user?.uid} name={name} photo={session.user?.photoURL ?? ''} title={name} /></button>}
        </span>
      </header>
    )
    if (desktop) {
      return (
        <div className="desk desk-solo">
          <div className="desk-main">
            {bar}
            {banners}
            <div className={`desk-content page-${tab}`}>{page}</div>
          </div>
          {overlays}
        </div>
      )
    }
    return (
      <div className="app app-solo">
        {bar}
        {!home && subnav}
        {banners}
        <main>{page}</main>
        {addHere && <button className="fab" onClick={() => setOverlay({ kind: 'new' })} aria-label={t('New offer')}><Icon name="plus" size={26} /></button>}
        {overlays}
      </div>
    )
  }

  // Desktop website: a sidebar and a dashboard that fills the window.
  if (desktop) {
    const name = myNameFor(session.user) || t('Demo mode')
    return (
      <div className="desk">
        <aside className="sidebar">
          <div className="brand"><Logo size={34} /><span>Static <b>OS</b></span>{bell}</div>
          <nav className="side-nav">
            {TABS.map((x, i) => (
              <Fragment key={x.id}>
              {groupOf(x.id) && groupOf(x.id) !== groupOf(TABS[i - 1]?.id ?? 'home') && <p className="side-section">{t(groupOf(x.id))}</p>}
              <NavLink to={x.id} className={x.id === tab ? 'on' : ''} onGo={() => go(x.id)} aria-current={x.id === tab ? 'page' : undefined}>
                <Icon name={x.icon} size={20} />
                <span>{t(x.id === 'home' ? 'Dashboard' : x.label)}</span>
                {counts[x.id] ? <i className={x.id === 'fix' ? 'count count-bad' : 'count'}>{counts[x.id]}</i> : null}
              </NavLink>
              </Fragment>
            ))}
            <button onClick={() => setOverlay({ kind: 'settings' })}><Icon name="settings" size={20} /><span>{t('Settings')}</span></button>
          </nav>
          <div className="side-foot">
            {session.mode === 'cloud' && postWork() && (
              <p className="side-engine" title={dotTitle}><span className={`health${dotBad ? ' health-bad' : ''}`} />{t('Engine')}: {health ? agoLabel(health.lastSync) : '—'}</p>
            )}
            <div className="side-user">
              <Avatar uid={session.user?.uid} name={name} photo={session.user?.photoURL ?? ''} />
              <strong dir="auto">{name}</strong>
            </div>
          </div>
        </aside>
        <div className="desk-main">
          <header className="desk-top">
            <h1>{title}</h1>
            <span className="muted">{new Date(`${cairoNow().date}T12:00:00Z`).toLocaleDateString(locale(), { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' })}</span>
            {canAdd && tab === 'deals' && <button className="btn btn-primary desk-top-add" onClick={() => setOverlay({ kind: 'new' })}><Icon name="plus" size={20} />{t('New offer')}</button>}
          </header>
          {banners}
          <div className={`desk-content page-${tab}`}>{page}</div>
        </div>
        {overlays}
      </div>
    )
  }

  // Phone bar: Home, the pinned apps, then Apps for everything else. On an app that is not in the bar,
  // the Apps button shows that app, so the person always sees where they are.
  const bar = TABS.filter((x) => x.id === 'home' || pins.includes(x.id))
  const current = TABS.find((x) => x.id === tab)!
  const inBar = bar.some((x) => x.id === tab)
  const appsOpen = overlay?.kind === 'apps'
  const hiddenCount = TABS.filter((x) => !bar.includes(x)).reduce((n, x) => n + (counts[x.id] ?? 0), 0)

  return (
    <div className="app">
      <header className="top">
        <Logo size={30} />
        <h1>{title}</h1>
        {bell}
        {session.mode === 'cloud' && (postWork() || seesHealth) && (seesHealth ? <button className={`health health-btn${dotBad ? ' health-bad' : ''}`} title={dotTitle} aria-label={t('System health')} onClick={() => go('health')} /> : <span className={`health${dotBad ? ' health-bad' : ''}`} title={dotTitle} />)}
        <button className="icon-btn" onClick={() => setOverlay({ kind: 'settings' })} aria-label={t('Settings')}><Icon name="settings" /></button>
      </header>
      {banners}
      <main>{page}</main>
      {canAdd && !appsOpen && tab === 'deals' && <button className="fab" onClick={() => setOverlay({ kind: 'new' })} aria-label={t('New offer')}><Icon name="plus" size={26} /></button>}
      <nav className="tabs">
        {bar.map((x) => (
          <NavLink key={x.id} to={x.id} className={x.id === tab ? 'on' : ''} onGo={() => go(x.id)} aria-current={x.id === tab ? 'page' : undefined}>
            <span className="tab-icon">
              <Icon name={x.icon} />
              {counts[x.id] ? <i className={x.id === 'fix' ? 'badge badge-bad' : 'badge'}>{counts[x.id]}</i> : null}
            </span>
            <span className="tab-label">{t(x.label)}</span>
          </NavLink>
        ))}
        <button className={appsOpen || !inBar ? 'on' : ''} onClick={() => setOverlay(appsOpen ? null : { kind: 'apps' })} aria-expanded={appsOpen} aria-haspopup="dialog">
          <span className="tab-icon">
            <Icon name={inBar || appsOpen ? 'cards' : current.icon} />
            {hiddenCount ? <i className="badge">{hiddenCount}</i> : null}
          </span>
          <span className="tab-label">{t(inBar || appsOpen ? 'Apps' : current.label)}</span>
        </button>
      </nav>
      {appsOpen && (
        <AppsMenu
          items={TABS.filter((x) => x.id !== 'home')}
          current={tab}
          counts={counts}
          pins={pins}
          onToggle={togglePin}
          onGo={(id) => { setOverlay(null); go(id as Tab) }}
          onSettings={() => setOverlay({ kind: 'settings' })}
          onClose={close}
        />
      )}
      {overlays}
    </div>
  )
}

function Logo({ size }: { size: number }) {
  return <img className="logo-mark" src={`${import.meta.env.BASE_URL}static-mark.png`} width={Math.round(size * 0.84)} height={size} alt="" aria-hidden="true" />
}
