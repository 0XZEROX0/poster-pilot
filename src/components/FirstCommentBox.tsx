import { useEffect, useMemo, useState } from 'react'
import { commentLinkOk, commentMessage, commentStateOf } from '../data/logic'
import { loadWebProducts, usePrices } from '../data/prices'
import { allowed, backend } from '../data/store'
import type { CommentTemplate, Post } from '../data/types'
import { t } from '../i18n'
import { Chip, Icon, showToast } from './ui'

/**
 * "Website link in the first comment": a link (normally the product's page on static-eg.com) that the engine posts as
 * the first comment on the Facebook post a few minutes after it is published. Instagram can get it too, but Instagram
 * shows links in comments as plain text (they cannot be clicked). The link is part of the editor's unsaved changes
 * and goes out with Save; a link changed after the comment went out changes the comment.
 */
export function FirstCommentBox({ post, draft, canEdit, onInstagram, templates, onChange, onRetry }: {
  post: Post
  draft: Post
  canEdit: boolean
  /** Saved texts for before and after the link, to pick from. */
  templates: CommentTemplate[]
  /** The post goes to Instagram too (a poster always does; a text, photo or video post when its places say so). */
  onInstagram: boolean
  onChange: (patch: Partial<Post>) => void
  onRetry: () => void
}) {
  const link = draft.firstComment ?? ''
  const [open, setOpen] = useState(Boolean(link))
  const before = draft.commentBefore ?? ''
  const after = draft.commentAfter ?? ''
  const saved = (post.firstComment ?? '') === link.trim() && !!post.commentIg === !!draft.commentIg
    && (post.commentBefore ?? '') === before.trim() && (post.commentAfter ?? '') === after.trim()
  const state = commentStateOf(post)
  const bad = link.trim() !== '' && !commentLinkOk(link)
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
          {canEdit && <TemplatePicker templates={templates} before={before} after={after} onPick={(tp) => onChange({ commentBefore: tp.before, commentAfter: tp.after })} />}
          <label>
            <span>{t('Text before the link')}</span>
            <textarea dir="auto" rows={2} maxLength={1000} disabled={!canEdit} value={before} onChange={(e) => onChange({ commentBefore: e.target.value })} />
          </label>
          {canEdit && <ProductLinks post={post} link={link} onPick={(url) => onChange({ firstComment: url })} />}
          <label>
            <span>{t('Link')}</span>
            <input type="url" dir="ltr" inputMode="url" placeholder="https://static-eg.com/product/..." disabled={!canEdit} value={link} onChange={(e) => onChange({ firstComment: e.target.value })} />
          </label>
          {bad && <p className="hint bad">{t('Paste a full web link that starts with https://')}</p>}
          <label>
            <span>{t('Text after the link')}</span>
            <textarea dir="auto" rows={2} maxLength={1000} disabled={!canEdit} value={after} onChange={(e) => onChange({ commentAfter: e.target.value })} />
          </label>
          {(before.trim() || after.trim()) && link.trim() && (
            <div className="note-box"><p className="muted small">{t('The comment')}</p><p dir="auto" style={{ whiteSpace: 'pre-wrap', margin: 0 }}>{commentMessage(link, before, after)}</p></div>
          )}
          {allowed('comment.templates') && <TemplateSaver templates={templates} before={before} after={after} />}
          {onInstagram && (
            <label className="check">
              <input type="checkbox" checked={!!draft.commentIg} disabled={!canEdit} onChange={(e) => onChange({ commentIg: e.target.checked })} />
              <span>{t('Also comment on Instagram (the link shows as text there and cannot be clicked)')}</span>
            </label>
          )}
          {!saved && <p className="hint">{t('After saving, the link is posted as the first comment a few minutes after the post goes out.')}</p>}
        </>
      )}
      {!open && post.commentId && !saved && <p className="hint">{t('After saving, the comment is taken off the post.')}</p>}
      {state && saved && (
        <p className="post-state"><Chip tone={state.tone}>{t(state.text)}</Chip></p>
      )}
      {post.commentNote && saved && <p className="muted small" dir="auto">{post.commentNote}</p>}
      {post.commentState === 'failed' && canEdit && saved && link && <button type="button" className="link" onClick={onRetry}><Icon name="redo" size={16} />{t('Try again')}</button>}
    </fieldset>
  )
}

const norm = (s: string) => s.replace(/\s+/g, ' ').trim().toLowerCase()

/**
 * The website pages of the post's products, from their confirmed links in the price list, plus the offer's own page when
 * "Also add to the website" made one. One link fills the box by itself when it is empty; several are offered in a list.
 */
function ProductLinks({ post, link, onPick }: { post: Post; link: string; onPick: (url: string) => void }) {
  const { cats } = usePrices()
  const [pages, setPages] = useState<Map<number, string> | null>(null)
  const linked = useMemo(() => {
    const names = new Set(post.items.map((it) => norm(it.name)))
    const out: { name: string; id: number; url: string }[] = []
    for (const c of cats) for (const it of c.items) if (it.web?.ok && names.has(norm(it.name))) out.push({ name: it.name, id: it.web.id, url: it.web.url ?? '' })
    return out
  }, [cats, post.items])
  // Links saved without their page address: the address comes from the website's product list (one read, only then).
  const needPages = linked.some((l) => !l.url)
  useEffect(() => {
    if (!needPages || pages) return
    loadWebProducts().then((list) => setPages(new Map(list.map((p) => [p.id, p.url]))), () => setPages(new Map()))
  }, [needPages, pages])
  const choices = useMemo(() => {
    const out: { label: string; url: string }[] = []
    if (post.webLink && (post.webAdd === 'live' || post.webAdd === 'scheduled')) out.push({ label: t('This offer on the website'), url: post.webLink })
    for (const l of linked) {
      const url = l.url || pages?.get(l.id) || ''
      if (url && !out.some((o) => o.url === url)) out.push({ label: l.name, url })
    }
    return out
  }, [linked, pages, post.webLink, post.webAdd])
  // An empty box takes the only link there is.
  useEffect(() => {
    if (!link && choices.length === 1) onPick(choices[0].url)
  }, [choices])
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
