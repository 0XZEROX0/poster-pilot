import { categoryOf, matchesSearch, onFacebook, stageOf } from '../data/logic'
import { allowed, backend } from '../data/store'
import type { Data, Post } from '../data/types'
import { t } from '../i18n'
import { BulkBar, BulkToggle, Pick, useBulk, type BulkAction } from './Bulk'
import { CardSize } from './CardSize'
import { DeletedHistory } from './History'
import { PostCard } from './PostRow'
import { CategoryPick, categoryOn, Empty, FilterBar, FilterPick, Icon, SearchBox, StylePick, styleOn } from './ui'
import { useKept } from '../data/kept'

const STAGES = ['review', 'fix', 'scheduled', 'posted'] as const
const STAGE_LABEL: Record<string, string> = { review: 'Review', fix: 'Fix', scheduled: 'Approved', posted: 'Posted' }

/** Every post that has a design, whatever its state, in one place to look through and clean up. */
export function DatabaseView({ data, onOpen }: { data: Data; onOpen: (id: string) => void }) {
  const [query, setQuery] = useKept('database.search', '')
  const [style, setStyle] = useKept('database.style', '')
  const [stage, setStage] = useKept('database.stage', '')
  const [category, setCategory] = useKept('database.category', '')
  const [deleted, setDeleted] = useKept('database.deleted', false)
  const all = data.posts.filter((p) => p.posterUrl !== '')
  // Each filter on its own; the number beside each choice counts what the other filters (and the search) leave.
  const ok = {
    stage: (p: Post) => !stage || stageOf(p) === stage,
    category: (p: Post) => !categoryOn(all, category) || categoryOf(p) === category,
    style: (p: Post) => !styleOn(all, style) || p.style === style,
  }
  const except = (skip: keyof typeof ok) => all.filter((p) => matchesSearch(p, query) && (Object.keys(ok) as (keyof typeof ok)[]).every((k) => k === skip || ok[k](p)))
  const shown = except('stage').filter(ok.stage)
  const forStage = except('stage')
  const bulk = useBulk(shown.map((p) => p.id))
  const gone = (
    <>
      <button className="link" onClick={() => setDeleted(true)}><Icon name="clock" size={16} />{t('Deleted posts')}</button>
      {deleted && <DeletedHistory onClose={() => setDeleted(false)} />}
    </>
  )
  if (!all.length) return <div className="view"><Empty icon="database" text={t('No designs yet. Every post that has a poster shows up here.')} />{gone}</div>
  const post = (id: string) => data.posts.find((p) => p.id === id)
  // A post still waiting on Facebook's schedule has to be cancelled first, so nothing is left behind there.
  const free = (id: string) => { const p = post(id); return p && (stageOf(p) === 'posted' || !onFacebook(p)) ? p : null }
  const actions: BulkAction[] = allowed('delete') ? [{ label: 'Delete', icon: 'trash', tone: 'danger', confirm: true, run: (id) => (free(id) ? backend.removePost(id) : false) }] : []
  const count = (s: string) => forStage.filter((p) => stageOf(p) === s).length
  return (
    <div className="view">
      <div className="review-bar tools">
        <SearchBox value={query} onChange={setQuery} />
        {actions.length > 0 && <BulkToggle bulk={bulk} />}
        <CardSize />
      </div>
      <FilterBar>
        <FilterPick label={t('Stage')} value={stage} onChange={setStage}
          options={[{ value: '', label: t('All stages'), count: forStage.length }, ...STAGES.filter((s) => all.some((p) => stageOf(p) === s)).map((s) => ({ value: s, label: t(STAGE_LABEL[s]), count: count(s) }))]} />
        <CategoryPick posts={except('category')} from={all} value={category} onChange={setCategory} />
        <StylePick posts={except('style')} from={all} value={style} onChange={setStyle} />
      </FilterBar>
      {gone}
      {actions.length > 0 && <p className="hint">{t('Deleting removes the post from the app and moves its poster to the Google Drive bin. Facebook and Instagram are not touched.')}</p>}
      {shown.length === 0 ? <Empty icon="search" text={t('Nothing matches.')} /> : (
        <div className="cards cards-sm">{shown.map((p) => <Pick key={p.id} bulk={bulk} id={p.id} show={actions.length > 0}><PostCard post={p} onOpen={onOpen} results={data.results?.posts?.[p.id]} /></Pick>)}</div>
      )}
      <BulkBar bulk={bulk} actions={actions} />
    </div>
  )
}
