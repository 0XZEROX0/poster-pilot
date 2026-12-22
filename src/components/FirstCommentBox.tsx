import { useEffect, useMemo, useState } from 'react'
import { commentLinkOk, commentMessage, commentStateOf, titleOf } from '../data/logic'
import { defaultLinkOf, offerPage, productLinks } from '../data/commentLink'
import { loadWebProducts, usePrices } from '../data/prices'
import { allowed, backend } from '../data/store'
import type { CommentTemplate, PhotoComment, Post } from '../data/types'
import { t, tn } from '../i18n'
import { Chip, Icon, showToast } from './ui'

/**
 * "Website link in the first comment": a link (normally the product's page on static-eg.com) that the engine posts as
 * the first comment on the Facebook post a few minutes after it is published. Instagram can get it too, but Instagram
 * shows links in comments as plain text (they cannot be clicked). The link is part of the editor's unsaved changes
 * and goes out with Save; a link changed after the comment went out changes the comment.
 */
export function FirstCommentBox({ post, draft, canEdit, onInstagram, byDefault = false, fillNow = false, templates, onChange, onRetry }: {
  post: Post
  draft: Post
  canEdit: boolean
  /** Nobody set or turned off this post's comment yet: the box starts ticked with the product's page. */
  byDefault?: boolean
  /** The post already has its time, so its default link goes into the unsaved changes; else it is added once it gets one. */
  fillNow?: boolean
  /** Saved texts for before and after the link, to pick from. */
  templates: CommentTemplate[]
  /** The post goes to Instagram too (a poster always does; a text, photo or video post when its places say so). */
  onInstagram: boolean
  onChange: (patch: Partial<Post>) => void
  onRetry: () => void
}) {
  // The product's page the comment gets by itself, shown until the person changes something here.
  const [suggested, setSuggested] = useState('')
  const waiting = byDefault && !fillNow && draft.firstComment === undefined
  const link = draft.firstComment ?? (waiting ? suggested : '')
  const [open, setOpen] = useState(Boolean(link) || (byDefault && draft.firstComment !== ''))
  const before = draft.commentBefore ?? ''
  const after = draft.commentAfter ?? ''
  const saved = (post.firstComment ?? '') === link.trim() && !!post.commentIg === !!draft.commentIg
    && (post.commentBefore ?? '') === before.trim() && (post.commentAfter ?? '') === after.trim()
  const state = commentStateOf(post)
  const turn = (on: boolean) => {
    setOpen(on)
    if (!on) onChange({ firstComment: '', commentIg: false, commentBefore: '', commentAfter: '' })
  }
  return (
    <fieldset className="story-box web-box">
      <legend>{t('First comment')}</legend>
      <label className="check">
        <input type="checkbox" checked={open} disabled={!canEdit} onChange={(e) => turn(e.target.checked)} />
        <span>{t('Post a website link as the first comment')}</span>
      </label>
      {open && (
        <>
          <CommentFields post={post} canEdit={canEdit} templates={templates} link={link} before={before} after={after}
            onSuggest={waiting ? setSuggested : undefined}
            onChange={(c) => onChange({ firstComment: c.link ?? (link || draft.firstComment), ...(c.before !== undefined ? { commentBefore: c.before } : {}), ...(c.after !== undefined ? { commentAfter: c.after } : {}) })} />
          {onInstagram && (
            <label className="check">
              <input type="checkbox" checked={!!draft.commentIg} disabled={!canEdit} onChange={(e) => onChange({ firstComment: link || draft.firstComment, commentIg: e.target.checked })} />
              <span>{t('Also comment on Instagram (the link shows as text there and cannot be clicked)')}</span>
            </label>
          )}
          {waiting && suggested && <p className="hint">{t('This link is posted as the first comment by itself once the post is approved with a date and time. Untick to post without it.')}</p>}
          {!link.trim() && canEdit && <p className="hint">{t('No link yet: choose or paste one, or the post goes out without a comment.')}</p>}
          {!saved && !waiting && link.trim() && <p className="hint">{t('After saving, the link is posted as the first comment a few minutes after the post goes out.')}</p>}
        </>
      )}
      {!open && post.commentId && !saved && <p className="hint">{t('After saving, the comment is taken off the post.')}</p>}
      {state && saved && (
        <p className="post-state"><Chip tone={state.tone}>{t(state.text)}</Chip></p>
      )}
      {post.commentNote && saved && <p className="muted small" dir="auto">{post.commentNote}</p>}
      {post.commentState === 'failed' && canEdit && saved && (link || !!post.photoComments?.length) && <button type="button" className="link" onClick={onRetry}><Icon name="redo" size={16} />{t('Try again')}</button>}
    </fieldset>
  )
}

/**
 * The parts of one comment: a template, the text before, the product link (picked from the post's products or pasted),
 * the text after, and how the comment will read. Shared by the post's own first comment and each photo of an album.
 */
function CommentFields({ post, canEdit, templates, link, before, after, onSuggest, onChange }: {
  post: Post
  canEdit: boolean
  templates: CommentTemplate[]
  /** Takes the default link instead of `onChange` while the comment is not part of the unsaved changes. */
  onSuggest?: (url: string) => void
  link: string
  before: string
  after: string
  onChange: (c: { link?: string; before?: string; after?: string }) => void
}) {
  const bad = link.trim() !== '' && !commentLinkOk(link)
  return (
    <>
      {canEdit && <TemplatePicker templates={templates} before={before} after={after} onPick={(tp) => onChange({ before: tp.before, after: tp.after })} />}
      <label>
        <span>{t('Text before the link')}</span>
        <textarea dir="auto" rows={2} maxLength={1000} disabled={!canEdit} value={before} onChange={(e) => onChange({ before: e.target.value })} />
      </label>
      {canEdit && <ProductLinks post={post} link={link} onAuto={onSuggest ?? ((url) => onChange({ link: url }))} onPick={(url) => onChange({ link: url })} />}
      <label>
        <span>{t('Link')}</span>
        <input type="url" dir="ltr" inputMode="url" placeholder="https://static-eg.com/product/..." disabled={!canEdit} value={link} onChange={(e) => onChange({ link: e.target.value })} />
      </label>
      {bad && <p className="hint bad">{t('Paste a full web link that starts with https://')}</p>}
      <label>
        <span>{t('Text after the link')}</span>
        <textarea dir="auto" rows={2} maxLength={1000} disabled={!canEdit} value={after} onChange={(e) => onChange({ after: e.target.value })} />
      </label>
      {(before.trim() || after.trim()) && link.trim() && (
        <div className="note-box"><p className="muted small">{t('The comment')}</p><p dir="auto" style={{ whiteSpace: 'pre-wrap', margin: 0 }}>{commentMessage(link, before, after)}</p></div>
      )}
      {allowed('comment.templates') && <TemplateSaver templates={templates} before={before} after={after} />}
    </>
  )
}

/**
 * A post of designs posted together: each photo of the Facebook album can get its own first comment ('comment.photos'),
 * for example each colour's page on the website. Instagram has no comments on one photo of a carousel, so these are
 * Facebook only. `designOf` gives the design a photo came from (its products fill the link list).
 */
export function PhotoCommentsBox({ post, draft, canEdit, templates, designOf, onChange }: {
  post: Post
  draft: Post
  canEdit: boolean
  templates: CommentTemplate[]
  designOf: (mediaId: string) => Post | undefined
  onChange: (patch: Partial<Post>) => void
}) {
  const photos = (draft.media ?? []).filter((m) => m.type === 'image')
  const list = draft.photoComments ?? []
  const [open, setOpen] = useState<Set<string>>(() => new Set(list.filter((c) => c.link).map((c) => c.media)))
  if (photos.length < 2) return null
  const get = (id: string) => list.find((c) => c.media === id) ?? { media: id, link: '', before: '', after: '' }
  const put = (id: string, c: Partial<PhotoComment>) => {
    const next = { ...get(id), ...c }
    const rest = list.filter((x) => x.media !== id)
    onChange({ photoComments: photos.map((m) => (m.id === id ? next : rest.find((x) => x.media === m.id))).filter((x): x is PhotoComment => !!x) })
  }
  const turn = (id: string, on: boolean) => {
    const next = new Set(open)
    if (on) next.add(id); else next.delete(id)
    setOpen(next)
    if (!on) onChange({ photoComments: list.filter((x) => x.media !== id) })
  }
  const ids = post.photoCommentIds ?? {}
  return (
    <fieldset className="story-box web-box">
      <legend>{t('A comment on each photo')}</legend>
      <p className="hint">{t('Each photo of the Facebook album can have its own first comment, for example the page of that colour. Instagram cannot comment on one photo of a carousel, so these go on Facebook only.')}</p>
      {photos.map((m, i) => {
        const design = designOf(m.id)
        const c = get(m.id)
        const on = open.has(m.id) || !!c.link
        return (
          <div key={m.id} className="photo-comment">
            <label className="check">
              <input type="checkbox" checked={on} disabled={!canEdit} onChange={(e) => turn(m.id, e.target.checked)} />
              <span>{tn('Photo %n', { n: i + 1 })}{design ? ` · ${titleOf(design)}` : ''}</span>
              {ids[m.id] && (post.photoCommentSent?.[m.id] ?? '') === commentMessage(c.link, c.before, c.after) && <Chip tone="good">{t('Comment posted')}</Chip>}
            </label>
            {on && (
              <CommentFields post={design ?? post} canEdit={canEdit} templates={templates} link={c.link} before={c.before} after={c.after}
                onChange={(x) => put(m.id, x)} />
            )}
          </div>
        )
      })}
      {(post.albumOf?.length ?? 0) > 0 && canEdit && <p className="hint">{t('After saving, each comment is posted on its photo a few minutes after the post goes out.')}</p>}
    </fieldset>
  )
}

/** The page addresses are all known (the ones the price list does not have were looked up). */
const canFill = (own: { url: string }[], pages: Map<number, string> | null) => own.every((l) => l.url) || pages !== null

/**
 * The website pages of the post's products (and every part of a PC build), from their confirmed links in the price list, plus the offer's own page when
 * "Also add to the website" made one. One link fills the box by itself when it is empty; several are offered in a list.
 */
function ProductLinks({ post, link, onAuto, onPick }: { post: Post; link: string; onAuto: (url: string) => void; onPick: (url: string) => void }) {
  const { cats } = usePrices()
  const [pages, setPages] = useState<Map<number, string> | null>(null)
  const { own, parts } = useMemo(() => productLinks(post, cats), [cats, post.items, post.build])
  // Links saved without their page address: the address comes from the website's product list (one read, only then).
  const needPages = [...own, ...parts].some((l) => !l.url)
  useEffect(() => {
    if (!needPages || pages) return
    loadWebProducts().then((list) => setPages(new Map(list.map((p) => [p.id, p.url]))), () => setPages(new Map()))
  }, [needPages, pages])
  const choices = useMemo(() => {
    const out: { label: string; url: string }[] = []
    if (offerPage(post)) out.push({ label: t('This offer on the website'), url: offerPage(post) })
    for (const l of [...own, ...parts]) {
      const url = l.url || pages?.get(l.id) || ''
      if (url && !out.some((o) => o.url === url)) out.push({ label: l.name, url })
    }
    return out
  }, [own, parts, pages, post.webLink, post.webAdd])
  // An empty box takes the offer's page, or the product's when there is only one. A build's other parts are only offered.
  const auto = canFill(own, pages) ? defaultLinkOf(post, own.map((l) => ({ url: l.url || pages?.get(l.id) || '' }))) : ''
  useEffect(() => {
    if (!link && auto) onAuto(auto)
  }, [auto])
  if (choices.length < 2) return null
  return (
    <label>
      <span>{t('Product link')}</span>
      <select value={choices.some((c) => c.url === link) ? link : ''} onChange={(e) => e.target.value && onPick(e.target.value)}>
        <option value="">{t('Choose a product')}</option>
        {choices.map((c) => <option key={c.url} value={c.url}>{c.label}</option>)}
      </select>
    </label>
  )
}

/** The saved texts, picked from a list: their before and after texts fill the boxes (they can still be changed for this post). */
function TemplatePicker({ templates, before, after, onPick }: { templates: CommentTemplate[]; before: string; after: string; onPick: (tp: CommentTemplate) => void }) {
  if (!templates.length) return null
  const current = templates.find((tp) => tp.before === before.trim() && tp.after === after.trim())
  return (
    <label>
      <span>{t('Template')}</span>
      <select value={current?.name ?? ''} onChange={(e) => { const tp = templates.find((x) => x.name === e.target.value); if (tp) onPick(tp) }}>
        <option value="">{t('Choose a template')}</option>
        {templates.map((tp) => <option key={tp.name} value={tp.name}>{tp.name}</option>)}
      </select>
    </label>
  )
}

/**
 * For people who may manage the templates ('comment.templates'): save the texts now in the boxes as a template (a name
 * already used is replaced), or delete the template whose texts are in the boxes.
 */
function TemplateSaver({ templates, before, after }: { templates: CommentTemplate[]; before: string; after: string }) {
  const [naming, setNaming] = useState(false)
  const [name, setName] = useState('')
  const [busy, setBusy] = useState(false)
  const current = templates.find((tp) => tp.before === before.trim() && tp.after === after.trim())
  const empty = !before.trim() && !after.trim()
  async function store(items: CommentTemplate[], message: string) {
    setBusy(true)
    try {
      await backend.saveCommentTemplates(items)
      showToast(t(message))
      setNaming(false)
      setName('')
    } catch {
      showToast(t('Could not save. Try again.'))
    } finally {
      setBusy(false)
    }
  }
  const save = () => {
    const n = name.trim().slice(0, 60)
    if (!n) return
    const item = { name: n, before: before.trim(), after: after.trim() }
    const rest = templates.filter((tp) => tp.name !== n)
    if (rest.length >= 50) return showToast(t('Up to 50 templates'))
    void store([...rest, item].sort((a, b) => a.name.localeCompare(b.name)), 'Template saved')
  }
  if (naming) {
    return (
      <div className="comment-tools">
        <input aria-label={t('Template name')} placeholder={t('Template name')} maxLength={60} value={name} onChange={(e) => setName(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); save() } }} />
        <button type="button" className="btn btn-primary" disabled={busy || !name.trim()} onClick={save}>{t('Save template')}</button>
        <button type="button" className="btn" disabled={busy} onClick={() => setNaming(false)}>{t('Cancel')}</button>
      </div>
    )
  }
  return (
    <p className="comment-tools">
      {!empty && !current && <button type="button" className="link" onClick={() => setNaming(true)}><Icon name="plus" size={16} />{t('Save as a template')}</button>}
      {current && <button type="button" className="link" disabled={busy} onClick={() => void store(templates.filter((tp) => tp !== current), 'Template deleted')}><Icon name="trash" size={16} />{t('Delete this template')}</button>}
    </p>
  )
}
