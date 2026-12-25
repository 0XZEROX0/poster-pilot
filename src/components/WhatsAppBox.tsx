import type { Post } from '../data/types'
import { t } from '../i18n'

/** Posters and photo posts can have the button; text and video posts, and designs posted together (their photos have comments of their own), cannot. */
export const mayHaveButton = (p: Pick<Post, 'kind' | 'albumOf'>) => (!p.kind || p.kind === 'image') && !p.albumOf?.length

/**
 * "WhatsApp button": on Facebook the post goes out as cards to swipe, each with the picture and a WhatsApp button that
 * opens a chat with the shop (Facebook removes the button from a normal photo post). Off by default. The choice is part of
 * the editor's unsaved changes and goes out with Save; changed on a scheduled post, the post is scheduled again.
 */
export function WhatsAppBox({ post, draft, canEdit, onChange }: { post: Post; draft: Post; canEdit: boolean; onChange: (patch: Partial<Post>) => void }) {
  const on = draft.waButton === 'yes'
  const sent = post.fbPostId ? (post as Post & { ex?: { waSent?: string } }).ex?.waSent : ''
  return (
    <fieldset className="story-box web-box">
      <legend>{t('WhatsApp button')}</legend>
      <label className="check">
        <input type="checkbox" checked={on} disabled={!canEdit} onChange={(e) => onChange({ waButton: e.target.checked ? 'yes' : '' })} />
        <span>{t('Add a WhatsApp button on Facebook')}</span>
      </label>
      {on && <p className="hint">{t('On Facebook this post shows as cards to swipe, each with the picture and a WhatsApp button. Instagram stays a normal post.')}</p>}
      {on && sent === 'refused' && <p className="hint"><b className="bad">{t('Facebook did not accept the button, so this post is a normal photo post.')}</b></p>}
    </fieldset>
  )
}
