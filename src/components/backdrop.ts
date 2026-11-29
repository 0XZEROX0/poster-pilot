import type { MouseEvent, PointerEvent } from 'react'

/**
 * Click handlers for a pop-up's dark backdrop. The pop-up closes only when the press AND the release
 * both happen on the backdrop. Chrome sends a click to the backdrop when you select text in a box
 * and let go of the mouse outside the pop-up; that must not close it.
 */
export function backdropClose(close: () => void) {
  return {
    onPointerDown: (e: PointerEvent<HTMLElement>) => { e.currentTarget.dataset.down = e.target === e.currentTarget ? '1' : '' },
    onClick: (e: MouseEvent<HTMLElement>) => {
      const down = e.currentTarget.dataset.down === '1'
      e.currentTarget.dataset.down = ''
      if (down && e.target === e.currentTarget) close()
    },
  }
}
