import { useState } from 'react'
import { buildCaption, isBusy, titleOf } from '../data/logic'
import { backend, myName } from '../data/store'
import type { Data, Post } from '../data/types'
import { t, tn } from '../i18n'
import { Sheet } from './Sheet'
import { Icon, showToast } from './ui'

// Approving an offer on the Offers page (perm 'offers.style', "Choose the design when approving offers"): a new offer
// is only its kind, products and price. The design style, the caption layout and the poster's details line are chosen
// here, when it is approved and goes to Designer. The poster maker starts on an offer as soon as it is added (with the
// default style), so a different style here makes its design again (Redo), as an edit of the style does elsewhere.

/** An offer made on the Offers page stays listed there; a plain product sent from Prices only gets its poster. */
export const approvedToast = (p: Post) => t(p.offerType ? 'Offer approved. It went to Designer for its poster and stays under Current offers.' : 'Offer approved. It went to Designer for its poster.')

/** Approves the offers with the style, caption layout and (for one offer) details chosen in the window. */
export function ApproveOfferSheet({ posts, data, onClose }: { posts: Post[]; data: Data; onClose: () => void }) {
  const one = posts.length === 1 ? posts[0] : null
  const first = posts[0]
  const [style, setStyle] = useState(first?.style || (data.styles.includes('Static Dark') ? 'Static Dark' : data.styles[0] ?? ''))
  const [captionStyle, setCaptionStyle] = useState(first?.captionStyle ?? '')
  const [details, setDetails] = useState(one?.details ?? '')
  const [busy, setBusy] = useState(false)
  if (!first) return null
  async function approve() {
    setBusy(true)
    let done = 0
    try {
      for (const p of posts) {
        const patch: Partial<Post> = { offer: 'Approved', offerBy: myName(), offerNote: '' }
        if (style && style !== p.style) patch.style = style
        if (captionStyle !== p.captionStyle) patch.captionStyle = captionStyle
        if (one && details.trim() !== p.details) patch.details = details.trim()
        // A design already made (or being made) with another style is made again with this one.
        if ('style' in patch && (Boolean(p.posterUrl) || isBusy(p))) patch.feedback = 'Redo'
        await backend.updatePost(p.id, patch)
        done++
      }
      showToast(one ? approvedToast(one) : tn('%n offers approved. They went to Designer for their posters.', { n: done }))
      onClose()
    } catch {
      showToast(done ? tn('%n offers approved', { n: done }) + ` · ${t('not done')}: ${posts.length - done}` : t('Could not save. Check the connection.'))
      setBusy(false)
    }
  }
  const preview = one ? buildCaption({ ...one, details: details.trim(), captionStyle }, data.templates) : ''
  return (
    <Sheet title={one ? t('Approve offer') : tn('Approve %n offers', { n: posts.length })} onClose={onClose}
      footer={<button className="btn btn-primary" disabled={busy} onClick={approve}><Icon name="check" size={18} />{one ? t('Approve offer') : tn('Approve %n offers', { n: posts.length })}</button>}>
      <div className="form narrow">
        <p dir="auto"><b>{one ? titleOf(one) : posts.map((p) => titleOf(p)).join(' · ')}</b></p>
        <p className="hint">{t('Choose how its poster and caption look. It goes to Designer once approved.')}</p>
        <div className="two">
          <label><span>{t('Style')}</span>
            <select value={style} onChange={(e) => setStyle(e.target.value)} autoFocus>
              {[...new Set([style, ...data.styles])].filter(Boolean).map((s) => <option key={s}>{s}</option>)}
            </select>
          </label>
          <label><span>{t('Caption style')}</span>
            <select value={captionStyle} onChange={(e) => setCaptionStyle(e.target.value)}>
              <option value="">Default</option>
              {data.templates.filter((x) => x.name.toLowerCase() !== 'default').map((x) => <option key={x.name}>{x.name}</option>)}
            </select>
          </label>
        </div>
        {one && <label><span>{t('Details')}</span><input dir="auto" value={details} onChange={(e) => setDetails(e.target.value)} /></label>}
        {one && (
          <label>
            <span>{t('Caption preview')}</span>
            <pre className="caption-preview" dir="auto">{preview}</pre>
          </label>
        )}
      </div>
    </Sheet>
  )
}
