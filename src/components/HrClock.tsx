import { checkSpot, clock12, clockOf, clockOpen, deviceId, earlyBy, hm, hr, windowText, type HrSettings, type Person } from '../data/hr'
import { t, tn } from '../i18n'

// Clocking in and out, on its own so the clock-in prompt on the home screen does not pull the whole HR app into the first download.

/** The phone's location, asked fresh (never a remembered one). */
export function locate(): Promise<GeolocationPosition> {
  return new Promise((resolve, reject) => {
    if (!navigator.geolocation) return reject(Object.assign(new Error('none'), { code: 2 }))
    navigator.geolocation.getCurrentPosition(resolve, reject, { enableHighAccuracy: true, timeout: 20_000, maximumAge: 0 })
  })
}
export const locateError = (e: unknown) => ((e as { code?: number }).code === 1
  ? t('Location is blocked for this site. Allow location for Static OS in the browser settings, then try again.')
  : t('Could not find where you are. Turn on location (GPS) and try again.'))

// ---------- Clocking in ----------

export type PunchResult = { bad: boolean; text: string; needWhy?: boolean }
/**
 * Clocks the signed-in person in (or out of the open day): checks the hours, then the location. Says what happened.
 * Clocking out before the clock-out hours or before the shift ends needs a reason (`why`), which HR sees on that day.
 */
export async function punchNow(settings: HrSettings, open: string | null, today: string, person?: Person, why = ''): Promise<PunchResult> {
  if (!settings.places.length) return { bad: true, text: t('The shop location is not set yet. Ask the owner to set it in HR, Shop location.') }
  const kind = open ? 'out' : 'in'
  if (open && !why.trim()) {
    const early = earlyBy(person, open)
    const closed = !clockOpen(settings, 'out', clockOf(Date.now()))
    if (early > 0 || closed) return { bad: true, needWhy: true, text: early > 0 ? tn('Your shift ends in %m. To leave now, type why. HR will see it.', { m: hm(early) }) : tn('Clocking out is open %h. To clock out now, type why. HR will see it.', { h: windowText(settings.outFrom, settings.outTo) }) }
  }
  if (kind === 'in' && !clockOpen(settings, kind, clockOf(Date.now()))) {
    const hours = kind === 'in' ? windowText(settings.inFrom, settings.inTo) : windowText(settings.outFrom, settings.outTo)
    return { bad: true, text: tn(kind === 'in' ? 'Clocking in is open %h only.' : 'Clocking out is open %h only. Ask HR to fix the time if you have to leave now.', { h: hours }) }
  }
  try {
    const pos = await locate()
    const { latitude: lat, longitude: lng, accuracy } = pos.coords
    const acc = Math.round(accuracy)
    const c = checkSpot(settings, lat, lng, acc)
    if (!c.ok) {
      const place = c.place !== undefined ? settings.places[c.place] : undefined
      return {
        bad: true,
        text: c.why === 'vague' ? tn('Your location is not exact enough (±%a m, at most ±%m m). Turn on precise location or GPS, step near a window and try again.', { a: acc, m: settings.maxAcc })
          : c.why === 'far' && place ? tn('You are %d from %p. Clocking in works only within %r m of the shop.', { d: c.dist! >= 1000 ? `${(c.dist! / 1000).toFixed(1)} km` : `${Math.round(c.dist!)} m`, p: place.name, r: place.radius })
            : t('The shop location is not set yet. Ask the owner to set it in HR, Shop location.'),
      }
    }
    const p = { lat: Number(lat.toFixed(6)), lng: Number(lng.toFixed(6)), acc, place: c.place, dev: deviceId() }
    if (open) await hr.clockOut(open, p, why)
    else await hr.clockIn(today, p)
    return { bad: false, text: tn(open ? 'Clocked out at %t. %d m from %p.' : 'Clocked in at %t. %d m from %p.', { t: clock12(Date.now()), d: Math.round(c.dist), p: settings.places[c.place].name }) }
  } catch (e) {
    if (typeof (e as { code?: unknown }).code === 'number') return { bad: true, text: locateError(e) }
    console.error(e)
    return { bad: true, text: /permission/i.test(String(e)) ? t('Your role does not allow this. Make sure the latest rules are published in Firebase.') : t('Could not save. Check the connection and try again.') }
  }
}

/** The reason for leaving early, asked before clocking out early. */
export function LeaveWhy({ why, setWhy, busy, onGo }: { why: string; setWhy: (v: string) => void; busy: boolean; onGo: () => void }) {
  return (
    <div className="form hr-leave-why">
      <label><span>{t('Why are you leaving early?')}</span><input value={why} onChange={(e) => setWhy(e.target.value)} maxLength={500} placeholder={t('For example: family emergency, feeling sick')} autoFocus /></label>
      <button className="btn btn-primary" disabled={busy || !why.trim()} onClick={onGo}>{busy ? t('Checking your location…') : t('Clock out with this reason')}</button>
    </div>
  )
}
