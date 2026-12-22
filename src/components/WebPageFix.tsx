import { useState } from 'react'
import { allowed } from '../data/store'
import { t } from '../i18n'
import { addLinkPhotos, asMain, findLinkPhotos, moveBy, photoData, readWebPage, rewriteWebText, saveWebPhotos, saveWebSeo, uploadWebPhoto, WEB_FIX_PERMS, webFixing, type WebPageNow, type WebSeo } from '../data/webEdit'
import { Icon, showToast } from './ui'

const oops = (e: unknown) => showToast(`${t('Could not change the website page')}: ${t(String((e as Error)?.message || e))}`)

/**
 * "Fix website page" in a product's window (Website), for a product linked to a page on static-eg.com: change its
 * photos (main photo, order, remove, upload), its title and SEO, or have its text written again, without making the
 * page from the start. Each part has its own permission; every change also needs Edit prices.
 */
export function WebPageFix({ pageId, canEdit, psu }: { pageId: number; canEdit: boolean; psu?: string }) {
  const canPhotos = allowed('prices.webpage.photos')
  const canSeo = allowed('prices.webpage.seo')
  const canText = allowed('prices.webpage.text')
  const [open, setOpen] = useState(false)
  const [page, setPage] = useState<WebPageNow | null>(null)
  const [busy, setBusy] = useState('')
  const [order, setOrder] = useState<number[]>([])
  const [seo, setSeo] = useState<WebSeo | null>(null)
  const [main, setMain] = useState(true)
  const [note, setNote] = useState('')
  // Photos from a link. A combo (case + power supply) has two links: the case's page and the power supply's page.
  const [link, setLink] = useState('')
  const [link2, setLink2] = useState('')
  const [found, setFound] = useState<{ title: string; urls: string[] }[] | null>(null)
  const [ticked, setTicked] = useState<string[]>([])
  const [replace, setReplace] = useState(true)
  // the photos are put on the Static background (like every photo the page maker makes)
  const [onStatic, setOnStatic] = useState(true)
  if (!canEdit || !webFixing() || !WEB_FIX_PERMS.some((p) => allowed(p))) return null

  const show = (p: WebPageNow) => {
    setPage(p)
    setOrder(p.images.map((i) => i.id))
    setSeo({ name: p.name, slug: p.slug, focus: p.focus, seoTitle: p.seoTitle, metaDesc: p.metaDesc })
  }
  const run = async (what: string, job: () => Promise<WebPageNow>, done?: string) => {
    setBusy(what)
    let ok = false
    try {
      show(await job())
      if (done) showToast(t(done))
      ok = true
    } catch (e) {
      oops(e)
    }
    setBusy('')
    return ok
  }
  const toggle = () => {
    const next = !open
    setOpen(next)
    if (next && !page) void run('read', () => readWebPage(pageId))
  }

  const photo = (id: number) => page?.images.find((i) => i.id === id)
  const photosChanged = !!page && order.join(',') !== page.images.map((i) => i.id).join(',')
  const seoChanged = !!page && !!seo && (seo.name !== page.name || seo.slug !== page.slug || seo.focus !== page.focus || seo.seoTitle !== page.seoTitle || seo.metaDesc !== page.metaDesc)
  const pickFile = async (file: File | undefined) => {
    if (!file) return
    setBusy('upload')
    let data = ''
    try {
      data = await photoData(file)
    } catch (e) {
      setBusy('')
      return oops(e)
    }
    await run('upload', () => uploadWebPhoto(pageId, data, main), 'Photo added to the website page.')
  }
  const isLink = (v: string) => /^https?:\/\/\S+\.\S+/i.test(v.trim())
  const linkOk = (isLink(link) || (!!psu && isLink(link2))) && (!link.trim() || isLink(link)) && (!link2.trim() || isLink(link2))
  const findPhotos = async () => {
    setBusy('find')
    setFound(null)
    setTicked([])
    const asks = [
      { title: psu ? t('Case photos') : '', link: link.trim() },
      { title: t('Power supply photos'), link: psu ? link2.trim() : '' },
    ].filter((a) => a.link)
    const groups: { title: string; urls: string[] }[] = []
    for (const a of asks) {
      try {
        groups.push({ title: a.title, urls: await findLinkPhotos(pageId, a.link) })
      } catch (e) {
        showToast(`${a.title || t('Photos from a link')}: ${t(String((e as Error)?.message || e))}`)
      }
    }
    setFound(groups.length ? groups : null)
    setBusy('')
  }
  const tick = (u: string) => setTicked((x) => (x.includes(u) ? x.filter((y) => y !== u) : [...x, u]))
  const tickAll = (urls: string[]) => setTicked((x) => [...x, ...urls.filter((u) => !x.includes(u))])
  // a combo's main photo shows the case and its power supply together: the first ticked power supply photo is put
  // beside the first ticked case photo in one picture (made by n8n)
  const psuUrls = psu && found ? found.find((g) => g.title === t('Power supply photos'))?.urls || [] : []
  const caseUrls = psu && found ? found.find((g) => g.title === t('Case photos'))?.urls || [] : []
  const mix = (main || replace) && ticked.some((u) => caseUrls.includes(u) && !psuUrls.includes(u)) ? ticked.find((u) => psuUrls.includes(u) && !caseUrls.includes(u)) || '' : ''
  const addTicked = async () => {
    // in the order they were ticked: the first ticked is the main photo
    if (await run('add', () => addLinkPhotos(pageId, ticked, main || replace, replace, mix, onStatic), replace ? 'The website page now has the new photos.' : 'Photos added to the website page.')) {
      setFound(null)
      setTicked([])
      setLink('')
      setLink2('')
    }
  }
  const field = (k: keyof WebSeo, label: string, max: number, long?: boolean) => (
    <label className="web-fix-field">
      <span>{t(label)} <small className="muted">{(seo?.[k] ?? '').length}/{max}</small></span>
      {long
        ? <textarea dir="auto" rows={3} maxLength={max} value={seo?.[k] ?? ''} disabled={!!busy} onChange={(e) => seo && setSeo({ ...seo, [k]: e.target.value })} />
        : <input dir={k === 'slug' ? 'ltr' : 'auto'} maxLength={max} value={seo?.[k] ?? ''} disabled={!!busy} onChange={(e) => seo && setSeo({ ...seo, [k]: e.target.value })} />}
    </label>
  )

  return (
    <div className="web-fix">
      <button type="button" className="btn btn-ghost" aria-expanded={open} onClick={toggle}><Icon name="wrench" size={18} />{t('Fix website page')}</button>
      {open && (
        <div className="web-fix-body">
          {!page ? <p className="muted">{busy ? t('Loading…') : t('Could not read the website page.')}</p> : (
            <>
              <p className="hint">{t('Changes are saved on static-eg.com at once.')}{page.permalink ? <> <a href={page.permalink} target="_blank" rel="noreferrer">{t('Open the page')}</a></> : null}</p>

              {canPhotos && (
                <section className="web-fix-part">
                  <h4>{t('Photos')}</h4>
                  <p className="hint">{t('The first photo is the main photo. Remove the wrong ones, then save.')}</p>
                  {order.length === 0 ? <p className="muted">{t('No photos on this page.')}</p> : (
                    <ul className="web-fix-photos">
                      {order.map((id, i) => {
                        const p = photo(id)
                        return (
                          <li key={id} className={i === 0 ? 'main' : undefined}>
                            {p && <a href={p.src} target="_blank" rel="noreferrer"><img src={p.src} alt={p.alt || ''} loading="lazy" /></a>}
                            {i === 0 && <small className="web-fix-main">{t('Main photo')}</small>}
                            <div className="web-fix-photo-actions">
                              {i > 0 && <button type="button" className="btn btn-ghost" disabled={!!busy} onClick={() => setOrder(asMain(order, id))} title={t('Make main photo')}><Icon name="check" size={16} /></button>}
                              <button type="button" className="btn btn-ghost" disabled={!!busy || i === 0} onClick={() => setOrder(moveBy(order, id, -1))} title={t('Move earlier')}><Icon name="left" size={16} /></button>
                              <button type="button" className="btn btn-ghost" disabled={!!busy || i === order.length - 1} onClick={() => setOrder(moveBy(order, id, 1))} title={t('Move later')}><Icon name="right" size={16} /></button>
                              <button type="button" className="btn btn-ghost" disabled={!!busy || order.length < 2} onClick={() => setOrder(order.filter((x) => x !== id))} title={t('Remove')}><Icon name="trash" size={16} /></button>
                            </div>
                          </li>
                        )
                      })}
                    </ul>
                  )}
                  <div className="web-actions">
                    <button type="button" className="btn btn-primary" disabled={!!busy || !photosChanged} onClick={() => run('photos', () => saveWebPhotos(pageId, order), 'Photos saved on the website page.')}><Icon name="check" size={18} />{busy === 'photos' ? t('Saving…') : t('Save photos')}</button>
                    {photosChanged && <button type="button" className="btn btn-ghost" disabled={!!busy} onClick={() => setOrder(page.images.map((i) => i.id))}>{t('Undo')}</button>}
                  </div>
                  <div className="web-fix-upload">
                    <label className="btn btn-ghost">
                      <Icon name="image" size={18} />{busy === 'upload' ? t('Uploading…') : t('Upload a photo')}
                      <input type="file" accept="image/jpeg,image/png,image/webp" hidden disabled={!!busy} onChange={(e) => { void pickFile(e.target.files?.[0]); e.target.value = '' }} />
                    </label>
                    <label className="check-line"><input type="checkbox" checked={main} disabled={!!busy} onChange={(e) => setMain(e.target.checked)} /> {t('As the main photo')}</label>
                  </div>
                  <div className="web-fix-from-link">
                    <p className="hint">{psu
                      ? t('Photos from links: paste the case\'s page and the power supply\'s page (the maker\'s page or a shop page), then tick the photos to use.')
                      : t('Photos from a link: paste the product page (the maker\'s page or a shop page), then tick the photos to add.')}</p>
                    <div className="row-sub">
                      <input type="url" inputMode="url" dir="ltr" value={link} placeholder={psu ? `${t('Case page')}: https://…` : 'https://…'} aria-label={psu ? t('Case page') : t('Page with the photos')} disabled={!!busy} onChange={(e) => setLink(e.target.value)} />
                    </div>
                    {psu && (
                      <div className="row-sub">
                        <input type="url" inputMode="url" dir="ltr" value={link2} placeholder={`${t('Power supply page')}: https://…`} aria-label={t('Power supply page')} disabled={!!busy} onChange={(e) => setLink2(e.target.value)} />
                      </div>
                    )}
                    {psu && <p className="hint" dir="auto">{t('Power supply in this combo')}: {psu}</p>}
                    <div className="web-actions">
                      <button type="button" className="btn btn-ghost" disabled={!!busy || !linkOk} onClick={findPhotos}><Icon name="search" size={18} />{busy === 'find' ? t('Looking…') : t('Find photos')}</button>
                    </div>
                    {found && found.some((g) => g.urls.length > 0) && (
                      <>
                        {found.map((g) => (
                          <div key={g.title} className="web-fix-group">
                            {(g.title || g.urls.length > 1) && (
                              <div className="row-sub">
                                {g.title && <h5>{g.title}</h5>}
                                {g.urls.length > 1 && <button type="button" className="btn btn-ghost" disabled={!!busy} onClick={() => tickAll(g.urls)}>{t('Tick all')}</button>}
                              </div>
                            )}
                            {g.urls.length === 0 ? <p className="muted">{t('No product photos found on that page')}</p> : (
                              <ul className="web-fix-photos web-fix-found">
                                {g.urls.map((u) => {
                                  const n = ticked.indexOf(u)
                                  return (
                                    <li key={u} className={n >= 0 ? 'main' : undefined}>
                                      <button type="button" disabled={!!busy} onClick={() => tick(u)} aria-pressed={n >= 0} title={u}>
                                        <img src={u} alt="" loading="lazy" referrerPolicy="no-referrer" />
                                      </button>
                                      {n >= 0 && <small className="web-fix-main">{n + 1}</small>}
                                    </li>
                                  )
                                })}
                              </ul>
                            )}
                          </div>
                        ))}
                        <label className="check-line"><input type="checkbox" checked={replace} disabled={!!busy} onChange={(e) => setReplace(e.target.checked)} /> {t('Replace all the old photos')}</label>
                        <p className="hint">{replace
                          ? t('The page keeps only the photos you tick, in the order you tick them. The first one becomes the main photo. The old photos leave the page.')
                          : main ? t('The photos are added in the order you tick them. The first one becomes the main photo.') : t('The photos are added at the end, in the order you tick them.')}</p>
                        <label className="check-line"><input type="checkbox" checked={onStatic} disabled={!!busy} onChange={(e) => setOnStatic(e.target.checked)} /> {t('Put the photos on the Static background')}</label>
                        {mix && <p className="hint">{onStatic ? t('The main photo shows the case with the first power supply photo you ticked, together on the Static background.') : t('The main photo shows the case with the first power supply photo you ticked, together on white.')}</p>}
                        <div className="web-actions">
                          <button type="button" className="btn btn-primary" disabled={!!busy || ticked.length === 0} onClick={addTicked}><Icon name="plus" size={18} />{busy === 'add' ? (onStatic ? t('Adding… (about 15 seconds a photo)') : t('Adding… (the website downloads them)')) : `${replace ? t('Use the ticked photos') : t('Add the ticked photos')} (${ticked.length})`}</button>
                        </div>
                      </>
                    )}
                  </div>
                </section>
              )}

              {canSeo && seo && (
                <section className="web-fix-part">
                  <h4>{t('Title and SEO')}</h4>
                  {field('name', 'Title', 200)}
                  {field('slug', 'Link (slug)', 190)}
                  {field('focus', 'Focus keyword', 200)}
                  {field('seoTitle', 'SEO title', 200)}
                  {field('metaDesc', 'Meta description', 320, true)}
                  <div className="web-actions">
                    <button type="button" className="btn btn-primary" disabled={!!busy || !seoChanged || !seo.name.trim()} onClick={() => run('seo', () => saveWebSeo(pageId, seo), 'Title and SEO saved on the website page.')}><Icon name="check" size={18} />{busy === 'seo' ? t('Saving…') : t('Save title and SEO')}</button>
                    {seoChanged && <button type="button" className="btn btn-ghost" disabled={!!busy} onClick={() => show(page)}>{t('Undo')}</button>}
                  </div>
                </section>
              )}

              {canText && (
                <section className="web-fix-part">
                  <h4>{t('Description')}</h4>
                  <p className="hint" dir="auto">{page.text ? `${page.text}${page.words > 100 ? '…' : ''}` : t('No description on this page.')}</p>
                  <label className="web-fix-field">
                    <span>{t('What to change (optional)')}</span>
                    <textarea dir="auto" rows={2} maxLength={1000} value={note} disabled={!!busy} placeholder={t('For example: shorter, mention the warranty, fix the memory speed')} onChange={(e) => setNote(e.target.value)} />
                  </label>
                  <div className="web-actions">
                    <button type="button" className="btn btn-ghost" disabled={!!busy} onClick={() => run('rewrite', () => rewriteWebText(pageId, note.trim()), 'The description was written again on the website page.').then((ok) => ok && setNote(''))}><Icon name="redo" size={18} />{busy === 'rewrite' ? t('Writing… (about a minute)') : t('Write the description again')}</button>
                  </div>
                  <p className="hint">{t('Photos and the specs table stay as they are.')}</p>
                </section>
              )}
            </>
          )}
        </div>
      )}
    </div>
  )
}
