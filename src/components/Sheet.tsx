import { useEffect, useRef, type ReactNode } from 'react'
import { t } from '../i18n'
import { Icon } from './ui'
import { backdropClose } from './backdrop'

/** A panel over the app: full screen on a phone, a centred dialog on a wide screen. */
export function Sheet({ title, onClose, children, footer, wide }: { title: string; onClose: () => void; children: ReactNode; footer?: ReactNode; wide?: boolean }) {
  const back = useRef<HTMLDivElement>(null)
  useEffect(() => {
    // Escape closes only the window on top (a picker opened from another window closes alone).
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      const all = document.querySelectorAll('.sheet-back')
      if (!back.current || all[all.length - 1] === back.current) onClose()
    }
    document.addEventListener('keydown', onKey)
    document.body.classList.add('no-scroll')
    return () => {
      document.removeEventListener('keydown', onKey)
      // Another window still open keeps the page from scrolling.
      if (document.querySelectorAll('.sheet-back').length <= 1) document.body.classList.remove('no-scroll')
    }
  }, [onClose])
  return (
    <div ref={back} className="sheet-back" {...backdropClose(onClose)}>
      <div className={`sheet${wide ? ' sheet-wide' : ''}`} role="dialog" aria-modal="true" aria-label={title}>
        <header className="sheet-head">
          <h2>{title}</h2>
          <button className="icon-btn" onClick={onClose} aria-label={t('Close')}><Icon name="close" /></button>
        </header>
        <div className="sheet-body">{children}</div>
        {footer && <footer className="sheet-foot">{footer}</footer>}
      </div>
    </div>
  )
}
