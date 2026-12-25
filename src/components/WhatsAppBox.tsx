import type { Post } from '../data/types'
import { t } from '../i18n'

/**
 * "WhatsApp button": on Facebook a bar with a button that opens a WhatsApp chat with the shop shows under the picture. Off by
 * default. The choice is part of the editor's unsaved changes and goes out with Save. Facebook cannot hold such a post on its
 * schedule, so the engine posts it at its time; ticked on a scheduled post, the post is taken off Facebook's schedule first.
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
      {on && <p className="hint">{t("A bar with a WhatsApp button shows under the picture and opens a chat with the shop. Facebook can't hold such a post on its schedule, so the app posts it at its time, about a minute later. Instagram stays a normal post.")}</p>}
      {on && sent === 'refused' && <p className="hint"><b className="bad">{t('Facebook did not accept the button, so this post is a normal photo post.')}</b></p>}
    </fieldset>
  )
}
