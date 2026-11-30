import { useEffect, useMemo, useRef, useState } from 'react'
import { timeline, type CostCtx, type Step, type Sums } from '../data/orderStats'
import type { Order } from '../data/orders'
import { locale, t } from '../i18n'

// Sales insights on the Orders > Sales page: sales (or orders, or profit) over the chosen period as a smooth line,
// and sales by category. One measure at a time, so there is only ever one scale. The numbers are text.

type Metric = 'sales' | 'orders' | 'profit'
const METRIC_LABEL: Record<Metric, string> = { sales: 'Sales', orders: 'Orders', profit: 'Profit' }
const money = (n: number) => `${Math.round(n).toLocaleString('en-US')} EGP`
const short = (n: number) => (Math.abs(n) >= 1e6 ? `${Math.round(n / 1e5) / 10}M` : Math.abs(n) >= 1e3 ? `${Math.round(n / 100) / 10}K` : String(Math.round(n)))
const day = (d: string, o: Intl.DateTimeFormatOptions) => new Date(`${d}T12:00:00Z`).toLocaleDateString(locale(), { ...o, timeZone: 'UTC' })

/** The label under a bar, and the longer one in its tooltip. */
function labels(step: Step, from: string, to: string): { tick: string; full: string } {
  if (step === 'month') return { tick: day(from, { month: 'short' }), full: day(from, { month: 'long', year: 'numeric' }) }
  if (step === 'week') return { tick: day(from, { day: 'numeric', month: 'short' }), full: `${day(from, { day: 'numeric', month: 'short' })} – ${day(to, { day: 'numeric', month: 'short' })}` }
  return { tick: day(from, { day: 'numeric' }), full: day(from, { weekday: 'short', day: 'numeric', month: 'short' }) }
}

/** A round top for the axis: 1 to 8 times a power of ten, in round steps. */
function niceMax(v: number): number {
  if (v <= 0) return 1
  const p = 10 ** Math.floor(Math.log10(v))
  return ([1, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10].find((m) => m * p >= v) ?? 10) * p
}

/**
 * A smooth curve through the points that never swings above or below its neighbours (monotone cubic), so a quiet
 * day between two busy ones never dips under zero.
 */
function smooth(p: readonly (readonly [number, number])[]): string {
  if (p.length < 3) return p.map(([x, y], i) => `${i ? 'L' : 'M'}${x},${y}`).join(' ')
  const n = p.length
  const d = p.slice(0, -1).map(([x, y], i) => (p[i + 1][1] - y) / (p[i + 1][0] - x))
  const m = p.map((_, i) => (i === 0 ? d[0] : i === n - 1 ? d[n - 2] : d[i - 1] * d[i] <= 0 ? 0 : (d[i - 1] + d[i]) / 2))
  for (let i = 0; i < n - 1; i++) {
    if (d[i] === 0) { m[i] = 0; m[i + 1] = 0; continue }
    const a = m[i] / d[i], b = m[i + 1] / d[i], h = a * a + b * b
    if (h > 9) { const k = 3 / Math.sqrt(h); m[i] = k * a * d[i]; m[i + 1] = k * b * d[i] }
  }
  let out = `M${p[0][0]},${p[0][1]}`
  for (let i = 0; i < n - 1; i++) {
    const [x0, y0] = p[i], [x1, y1] = p[i + 1], dx = (x1 - x0) / 3
    out += ` C${x0 + dx},${y0 + m[i] * dx} ${x1 - dx},${y1 - m[i + 1] * dx} ${x1},${y1}`
  }
  return out
}

const valueOf = (s: Sums, m: Metric) => (m === 'sales' ? s.sales : m === 'orders' ? s.orders : s.profit)
const show = (v: number, m: Metric) => (m === 'orders' ? String(v) : money(v))

/** Sales, orders or profit per day, week or month of the period, as a smooth line. Tap or point for the numbers. */
export function SalesChart({ list, ctx, days, profit }: { list: Order[]; ctx: CostCtx | null; days: { from: string; to: string }; profit: boolean }) {
  const [want, setMetric] = useState<Metric>('sales')
  const metric: Metric = want === 'profit' && !profit ? 'sales' : want
  const [hover, setHover] = useState<number | null>(null)
  const { step, buckets } = useMemo(() => timeline(list, ctx, days), [list, ctx, days])
  // Drawn at the chart's real width, so text stays its size on a phone and on a wide screen.
  const box = useRef<HTMLDivElement>(null)
  const drawn = buckets.length >= 2
  const [W, setW] = useState(600)
  useEffect(() => {
    const el = box.current
    if (!el) return
    const ro = new ResizeObserver(() => setW(Math.max(240, Math.round(el.clientWidth) - 28)))
    ro.observe(el)
    return () => ro.disconnect()
  }, [drawn])
  if (!drawn) return null
  const values = buckets.map((b) => valueOf(b.sums, metric))
  const top = niceMax(Math.max(...values, 0))
  const low = Math.min(0, ...values)
  const bottom = low < 0 ? -niceMax(-low) : 0
  const span = top - bottom
  // The y labels sit in the left 44.
  const H = 220, L = 44, T = 10, B = 24
  const plotW = W - L - 4, plotH = H - T - B
  const y = (v: number) => T + ((top - v) / span) * plotH
  const slot = plotW / buckets.length
  const px = (i: number) => L + i * slot + slot / 2
  const pts = values.map((v, i) => [px(i), y(v)] as const)
  const line = smooth(pts)
  // The soft fill under the line, down to the zero line.
  const area = `${line} L${pts[pts.length - 1][0]},${y(0)} L${pts[0][0]},${y(0)} Z`
  // As many day labels as fit, about one per 48 pixels.
  const every = Math.ceil(buckets.length / Math.max(2, Math.floor(plotW / 48)))
  const ticks = [top, top - span / 2, bottom].filter((v, i, a) => a.indexOf(v) === i)
  const h = hover !== null ? buckets[hover] : null
  const total = values.reduce((n, v) => n + v, 0)
  const name = step === 'day' ? 'per day' : step === 'week' ? 'per week' : 'per month'
  return (
    <div className="sc" ref={box}>
      <div className="sc-head">
        <h3 className="mt-h3">{t(METRIC_LABEL[metric])} <span className="muted small">· {t(name)}</span></h3>
        <div className="seg" role="group" aria-label={t('Show')}>
          {(['sales', 'orders', ...(profit ? ['profit' as const] : [])] as Metric[]).map((m) => (
            <button key={m} className={metric === m ? 'on' : ''} aria-pressed={metric === m} onClick={() => setMetric(m)}>{t(METRIC_LABEL[m])}</button>
          ))}
        </div>
      </div>
      <p className="sc-read small" aria-live="polite">
        {h ? <><b>{labels(step, h.from, h.to).full}</b> · <span dir="ltr">{show(valueOf(h.sums, metric), metric)}</span>{metric !== 'orders' && <span className="muted"> · {h.sums.completed} {t('completed')}</span>}</>
          : <><span className="muted">{t('Total')}</span> <b dir="ltr">{show(total, metric)}</b></>}
      </p>
      <svg className="sc-svg" width={W} height={H} viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`${t(METRIC_LABEL[metric])} ${t(name)}`} onPointerLeave={() => setHover(null)}>
        {ticks.map((v) => (
          <g key={v}>
            <line x1={L} x2={W - 4} y1={y(v)} y2={y(v)} className={v === 0 ? 'sc-base' : 'sc-grid'} />
            <text x={L - 6} y={y(v) + 4} textAnchor="end" className="sc-tick">{metric === 'orders' ? Math.round(v) : short(v)}</text>
          </g>
        ))}
        {bottom < 0 && <line x1={L} x2={W - 4} y1={y(0)} y2={y(0)} className="sc-base" />}
        <defs>
          <linearGradient id="sc-fill" x1="0" x2="0" y1="0" y2="1">
            <stop offset="0%" stopColor="var(--accent)" stopOpacity="0.28" />
            <stop offset="100%" stopColor="var(--accent)" stopOpacity="0" />
          </linearGradient>
        </defs>
        <path d={area} fill="url(#sc-fill)" />
        <path d={line} className="sc-line" />
        {hover !== null && (
          <g className="sc-cross">
            <line x1={pts[hover][0]} x2={pts[hover][0]} y1={T} y2={T + plotH} />
            <circle cx={pts[hover][0]} cy={pts[hover][1]} r={5} className="sc-dot" />
          </g>
        )}
        {buckets.map((b, i) => {
          const lab = labels(step, b.from, b.to)
          return (
            <g key={b.from} onPointerEnter={() => setHover(i)} onPointerDown={() => setHover(i)}>
              {/* Each day (week, month) owns its whole column, so a point is easy to hit with a finger. */}
              <rect x={L + i * slot} y={T} width={slot} height={plotH} className="sc-hit" />
              {i % every === 0 && (() => {
                // A label at the right edge is kept inside the chart.
                const cx = px(i)
                const edge = cx > W - 24
                return <text x={edge ? W - 2 : cx} y={H - 6} textAnchor={edge ? 'end' : 'middle'} className="sc-tick">{lab.tick}</text>
              })()}
              <title>{`${lab.full}: ${show(values[i], metric)}`}</title>
            </g>
          )
        })}
      </svg>
    </div>
  )
}

/** Sales per category as bars, biggest first. Tapping one filters the page to it. */
export function CategoryBars({ rows, onPick }: { rows: [string, Sums][]; onPick: (category: string) => void }) {
  const list = rows.filter(([, s]) => s.orders > 0)
  if (list.length < 2) return null
  const max = Math.max(...list.map(([, s]) => s.sales), 1)
  return (
    <div className="sc">
      <h3 className="mt-h3">{t('Sales by category')}</h3>
      <div className="sc-cats">
        {list.map(([name, s]) => (
          <button key={name} className="sc-cat" onClick={() => onPick(name)} title={t('Show only this category')}>
            <span className="sc-cat-name" dir="auto">{t(name)}</span>
            <span className="sc-cat-track"><span className="sc-cat-bar" style={{ width: `${(s.sales / max) * 100}%` }} /></span>
            <span className="sc-cat-num" dir="ltr">{money(s.sales)} <span className="muted">· {s.completed}</span></span>
          </button>
        ))}
      </div>
    </div>
  )
}
