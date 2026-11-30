import { useEffect, useMemo, useRef, useState } from 'react'
import { timeline, type CostCtx, type Step, type Sums } from '../data/orderStats'
import type { Order } from '../data/orders'
import { locale, t } from '../i18n'

// Sales insights on the Orders > Sales page: sales (or orders, or profit) over the chosen period, and sales by
// category. One measure at a time, so there is only ever one scale. Bars are the accent colour; the numbers are text.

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

/** A round top for the axis: 1, 2, 2.5 or 5 times a power of ten. */
function niceMax(v: number): number {
  if (v <= 0) return 1
  const p = 10 ** Math.floor(Math.log10(v))
  return ([1, 2, 2.5, 5, 10].find((m) => m * p >= v) ?? 10) * p
}

const valueOf = (s: Sums, m: Metric) => (m === 'sales' ? s.sales : m === 'orders' ? s.orders : s.profit)
const show = (v: number, m: Metric) => (m === 'orders' ? String(v) : money(v))

/** Sales, orders or profit per day, week or month of the period. Tap or point at a bar for its numbers. */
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
  const barW = Math.max(2, Math.min(28, slot - 2))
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
        {buckets.map((b, i) => {
          const v = values[i]
          const x = L + i * slot + (slot - barW) / 2
          const y0 = y(0), y1 = y(v)
          const hgt = Math.abs(y0 - y1)
          const lab = labels(step, b.from, b.to)
          return (
            <g key={b.from} onPointerEnter={() => setHover(i)} onPointerDown={() => setHover(i)}>
              {/* The hit area is the whole slot, taller and wider than the bar. */}
              <rect x={L + i * slot} y={T} width={slot} height={plotH} className="sc-hit" />
              {hgt > 0 && <rect x={x} y={Math.min(y0, y1)} width={barW} height={Math.max(1, hgt)} rx={Math.min(4, barW / 2)} className={`sc-bar${v < 0 ? ' sc-neg' : ''}${hover === i ? ' sc-on' : ''}`} />}
              {i % every === 0 && (() => {
                // A label at the right edge is kept inside the chart.
                const cx = L + i * slot + slot / 2
                const edge = cx > W - 24
                return <text x={edge ? W - 2 : cx} y={H - 6} textAnchor={edge ? 'end' : 'middle'} className="sc-tick">{lab.tick}</text>
              })()}
              <title>{`${lab.full}: ${show(v, metric)}`}</title>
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
