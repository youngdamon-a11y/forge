import { useEffect, useRef, useState } from 'react'
import { clamp, daysBetween, shortDate, trim } from '../lib/util'

function useWidth() {
  const ref = useRef<HTMLDivElement>(null)
  const [width, setWidth] = useState(320)
  useEffect(() => {
    const ro = new ResizeObserver(([e]) => setWidth(Math.max(200, e.contentRect.width)))
    ro.observe(ref.current!)
    return () => ro.disconnect()
  }, [])
  return [ref, width] as const
}

function ticks(lo: number, hi: number, count = 4): number[] {
  const raw = (hi - lo) / count || 1
  const mag = 10 ** Math.floor(Math.log10(raw))
  const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => s >= raw)!
  const out: number[] = []
  for (let v = Math.floor(lo / step) * step; v < hi + step; v += step) out.push(+v.toFixed(6))
  return out
}

export interface Point {
  date: string
  value: number
  /** The raw reading behind a smoothed value, drawn as a quiet dot. */
  raw?: number
}

interface LineProps {
  points: Point[]
  unit: string
  label: string
  rawLabel?: string
  goal?: number | null
  dp?: number
}

export function LineChart({ points, unit, label, rawLabel, goal, dp = 1 }: LineProps) {
  const [ref, width] = useWidth()
  const [at, setAt] = useState<number | null>(null)
  const H = 190
  const pad = { l: 36, r: 46, t: 22, b: 24 }
  const all = points.flatMap((p) => (p.raw === undefined ? [p.value] : [p.value, p.raw]))
  // A goal far from the data would squash the line, so only draw it when it's close.
  const span = Math.max(...all) - Math.min(...all)
  const showGoal = goal != null && Math.min(...all.map((v) => Math.abs(v - goal))) <= Math.max(span * 1.2, Math.max(...all) * 0.04)
  if (showGoal) all.push(goal)
  const ys = ticks(Math.min(...all) - 0.001, Math.max(...all) + 0.001)
  const [lo, hi] = [ys[0], ys.at(-1)!]
  const total = Math.max(1, daysBetween(points[0].date, points.at(-1)!.date))
  const x = (p: Point) => pad.l + (points.length === 1 ? 0.5 : daysBetween(points[0].date, p.date) / total) * (width - pad.l - pad.r)
  const y = (v: number) => pad.t + (1 - (v - lo) / (hi - lo)) * (H - pad.t - pad.b)
  const pick = (clientX: number) => {
    const box = ref.current!.getBoundingClientRect()
    const px = clientX - box.left
    let best = 0
    points.forEach((p, i) => Math.abs(x(p) - px) < Math.abs(x(points[best]) - px) && (best = i))
    setAt(best)
  }
  const last = points.at(-1)!
  const hit = at === null ? null : points[Math.min(at, points.length - 1)]
  const hasRaw = rawLabel && points.some((p) => p.raw !== undefined)

  return (
    <div className="stack-s">
      {hasRaw && (
        <div className="legend">
          <span><i style={{ width: 16, height: 2.5, background: 'var(--blue)', borderRadius: 2 }} />{label}</span>
          <span><i style={{ width: 7, height: 7, background: 'var(--text-3)', borderRadius: 9 }} />{rawLabel}</span>
        </div>
      )}
      <div
        className="chart" ref={ref} tabIndex={0} role="img"
        aria-label={`${label}, ${points.length} points, latest ${trim(last.value, dp)} ${unit}. Use the arrow keys to read values.`}
        onPointerMove={(e) => pick(e.clientX)} onPointerDown={(e) => pick(e.clientX)} onPointerLeave={() => setAt(null)} onBlur={() => setAt(null)}
        onKeyDown={(e) => {
          const step = e.key === 'ArrowLeft' ? -1 : e.key === 'ArrowRight' ? 1 : 0
          if (step) {
            e.preventDefault()
            setAt((i) => clamp((i ?? points.length - 1) + (i === null ? 0 : step), 0, points.length - 1))
          }
        }}
      >
        <svg height={H} viewBox={`0 0 ${width} ${H}`}>
          {ys.map((v) => (
            <g key={v}>
              <line className="grid" x1={pad.l} x2={width - pad.r} y1={y(v)} y2={y(v)} />
              <text x={pad.l - 8} y={y(v) + 4} textAnchor="end">{trim(v, 1)}</text>
            </g>
          ))}
          <text x={pad.l} y={H - 4}>{shortDate(points[0].date)}</text>
          {points.length > 1 && <text x={width - pad.r} y={H - 4} textAnchor="end">{shortDate(last.date)}</text>}
          {points.map((p) => p.raw !== undefined && <circle key={p.date} cx={x(p)} cy={y(p.raw)} r={2.4} fill="var(--text-3)" />)}
          {points.length > 1 && (
            <path d={'M' + points.map((p) => `${x(p).toFixed(1)} ${y(p.value).toFixed(1)}`).join('L')} fill="none" stroke="var(--blue)" strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
          )}
          {showGoal && (
            <g>
              <line x1={pad.l} x2={width - pad.r} y1={y(goal)} y2={y(goal)} stroke="var(--text-2)" strokeWidth={1.5} strokeDasharray="6 4" />
              <text x={pad.l + 4} y={y(goal) - 6}>Goal {trim(goal, dp)}</text>
            </g>
          )}
          {hit && <line className="grid" x1={x(hit)} x2={x(hit)} y1={pad.t} y2={H - pad.b} style={{ stroke: 'var(--text-3)' }} />}
          <circle cx={x(hit ?? last)} cy={y((hit ?? last).value)} r={4.5} fill="var(--blue)" stroke="var(--surface)" strokeWidth={2} />
          {!hit && <text x={x(last) + 9} y={y(last.value) + 4} style={{ fill: 'var(--text)', fontWeight: 700, fontSize: 14 }}>{trim(last.value, dp)}</text>}
        </svg>
        {hit && (
          <div className="tipbox" style={{ left: clamp(x(hit), 62, width - 62) }}>
            {trim(hit.value, dp)} {unit}{hit.raw !== undefined && `, weighed ${trim(hit.raw, dp)}`}
            <br />{shortDate(hit.date)}
          </div>
        )}
      </div>
      <details>
        <summary>Show as a table</summary>
        <table className="table">
          <thead><tr><th>Date</th>{hasRaw && <th>{rawLabel}</th>}<th>{label}</th></tr></thead>
          <tbody>
            {[...points].reverse().slice(0, 60).map((p) => (
              <tr key={p.date}><td>{shortDate(p.date)}</td>{hasRaw && <td>{p.raw === undefined ? '' : trim(p.raw, dp)}</td>}<td>{trim(p.value, dp)} {unit}</td></tr>
            ))}
          </tbody>
        </table>
      </details>
    </div>
  )
}

/** Weekly columns. The current, unfinished week is the last one. */
export function Columns({ data, goal, label }: { data: { date: string; value: number }[]; goal?: number; label: string }) {
  const [ref, width] = useWidth()
  const [at, setAt] = useState<number | null>(null)
  const H = 150
  const pad = { l: 22, r: 4, t: 20, b: 22 }
  const max = Math.max(goal ?? 0, ...data.map((d) => d.value), 3)
  const band = (width - pad.l - pad.r) / data.length
  const bw = Math.min(24, band - 4)
  const y = (v: number) => pad.t + (1 - v / max) * (H - pad.t - pad.b)
  const cx = (i: number) => pad.l + band * (i + 0.5)
  const lines = [...new Set([0, Math.ceil(max / 2), max])]
  return (
    <div className="chart" ref={ref} onPointerLeave={() => setAt(null)}>
      <svg height={H} viewBox={`0 0 ${width} ${H}`} role="img" aria-label={`${label}: ${data.map((d) => `${shortDate(d.date)} ${d.value}`).join(', ')}`}>
        {lines.map((v) => (
          <g key={v}>
            <line className="grid" x1={pad.l} x2={width - pad.r} y1={y(v)} y2={y(v)} />
            <text x={pad.l - 8} y={y(v) + 4} textAnchor="end">{v}</text>
          </g>
        ))}
        {data.map((d, i) => {
          const [t, b, l, r] = [y(d.value), y(0), cx(i) - bw / 2, cx(i) + bw / 2]
          const c = Math.min(4, b - t)
          return (
            <g key={d.date} onPointerEnter={() => setAt(i)} onPointerDown={() => setAt(i)}>
              <rect x={pad.l + band * i} y={0} width={band} height={H} fill="transparent" />
              {d.value > 0 && <path d={`M${l} ${b}V${t + c}Q${l} ${t} ${l + c} ${t}H${r - c}Q${r} ${t} ${r} ${t + c}V${b}Z`} fill="var(--blue)" />}
              {(i === 0 || i === data.length - 1) && <text x={i ? width - pad.r : pad.l} y={H - 3} textAnchor={i ? 'end' : 'start'}>{i ? 'This week' : shortDate(d.date)}</text>}
            </g>
          )
        })}
        {goal !== undefined && (
          <g>
            <line x1={pad.l} x2={width - pad.r} y1={y(goal)} y2={y(goal)} stroke="var(--text-2)" strokeWidth={1.5} strokeDasharray="6 4" />
            <text x={pad.l + 2} y={y(goal) - 6}>Plan {goal}</text>
          </g>
        )}
      </svg>
      {at !== null && (
        <div className="tipbox" style={{ left: clamp(cx(at), 60, width - 60) }}>{data[at].value} · week of {shortDate(data[at].date)}</div>
      )}
    </div>
  )
}

export function HBars({ rows, max, unit }: { rows: { label: string; value: number }[]; max: number; unit: string }) {
  return (
    <ul>
      {rows.map((r) => (
        <li className="hbar" key={r.label}>
          <span className="clip">{r.label}</span>
          <span className="trackline">{r.value > 0 && <i style={{ width: `${Math.min(100, (r.value / max) * 100)}%` }} />}</span>
          <span className="tnum" aria-label={`${trim(r.value)} ${unit}`}>{trim(r.value)}</span>
        </li>
      ))}
    </ul>
  )
}
