// A short sound made in the browser (no sound file to load), to alert someone that a request or an answer came in.
// Browsers only let a page make sound after the person has clicked or typed in it once, so the sound is made ready
// on the first click or key press. On phones that can, it also vibrates.

let ctx: AudioContext | null = null
const make = () => {
  if (ctx) return ctx
  const C = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
  if (!C) return null
  try { ctx = new C() } catch { ctx = null }
  return ctx
}
const unlock = () => { const c = make(); if (c?.state === 'suspended') void c.resume().catch(() => {}) }
if (typeof document !== 'undefined') {
  document.addEventListener('pointerdown', unlock, { passive: true })
  document.addEventListener('keydown', unlock)
}

/** 'ask': three rising notes, louder, for the managers. 'answer': two soft notes for the person who asked. */
export function chime(kind: 'ask' | 'answer' = 'ask') {
  try { navigator.vibrate?.(kind === 'ask' ? [200, 100, 200] : 150) } catch { /* not on this device */ }
  const c = make()
  if (!c) return
  if (c.state === 'suspended') void c.resume().catch(() => {})
  const notes = kind === 'ask' ? [784, 988, 1319] : [880, 1175]
  const loud = kind === 'ask' ? 0.35 : 0.22
  const t0 = c.currentTime + 0.02
  notes.forEach((f, i) => {
    const o = c.createOscillator()
    const g = c.createGain()
    o.type = 'sine'
    o.frequency.value = f
    const s = t0 + i * 0.16
    g.gain.setValueAtTime(0.0001, s)
    g.gain.exponentialRampToValueAtTime(loud, s + 0.02)
    g.gain.exponentialRampToValueAtTime(0.0001, s + 0.45)
    o.connect(g).connect(c.destination)
    o.start(s)
    o.stop(s + 0.5)
  })
}
