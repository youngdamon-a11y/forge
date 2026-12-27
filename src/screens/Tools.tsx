import { useState } from 'react'
import { Field, NumInput, Seg, Sheet, Top } from '../components/ui'
import { setState, useStore } from '../lib/store'
import { oneRepMax, platesFor } from '../lib/training'
import type { Unit } from '../lib/types'
import { toKg, toUnit, trim } from '../lib/util'

// Competition colours, so the picture matches the rack.
const LOOK: Record<Unit, Record<string, { h: number; w: number; bg: string; ink: string }>> = {
  kg: {
    25: { h: 108, w: 26, bg: '#d5393a', ink: '#fff' }, 20: { h: 108, w: 23, bg: '#1f6fd0', ink: '#fff' },
    15: { h: 92, w: 21, bg: '#f2b61c', ink: '#15171b' }, 10: { h: 74, w: 20, bg: '#12833a', ink: '#fff' },
    5: { h: 56, w: 18, bg: '#f3f2ee', ink: '#15171b' }, 2.5: { h: 46, w: 18, bg: '#d5393a', ink: '#fff' },
    1.25: { h: 38, w: 18, bg: '#9aa0aa', ink: '#15171b' },
  },
  lb: {
    45: { h: 108, w: 25, bg: '#1f6fd0', ink: '#fff' }, 35: { h: 94, w: 22, bg: '#f2b61c', ink: '#15171b' },
    25: { h: 78, w: 20, bg: '#12833a', ink: '#fff' }, 10: { h: 60, w: 18, bg: '#f3f2ee', ink: '#15171b' },
    5: { h: 48, w: 18, bg: '#d5393a', ink: '#fff' }, 2.5: { h: 40, w: 18, bg: '#9aa0aa', ink: '#15171b' },
  },
}

export function PlateCalc({ kg }: { kg: number | null }) {
  const { unit, barKg } = useStore((s) => s.settings)
  const [total, setTotal] = useState<number | null>(+(kg === null ? (unit === 'lb' ? 135 : 60) : toUnit(kg, unit)).toFixed(2))
  const bars = unit === 'lb' ? [45, 35, 15] : [20, 15, 10]
  const bar = bars.reduce((a, b) => (Math.abs(b - toUnit(barKg, unit)) < Math.abs(a - toUnit(barKg, unit)) ? b : a))
  const load = platesFor(total ?? 0, bar, unit)
  const counts = [...new Set(load.side)].map((p) => `${load.side.filter((x) => x === p).length} × ${p}`)
  return (
    <div className="stack">
      <Field label="Total weight"><NumInput value={total} onChange={setTotal} unit={unit} /></Field>
      <div className="field">
        <span>Bar</span>
        <Seg label="Bar weight" value={bar} options={bars.map((b) => ({ id: b, label: `${b} ${unit}` }))} onChange={(b) => void setState((s) => ({ settings: { ...s.settings, barKg: toKg(b, unit) } }))} />
      </div>
      <div className="barviz" aria-hidden="true">
        <span className="sleeve" style={{ width: 46 }} />
        <span className="sleeve" style={{ width: 9, height: 26, marginRight: 3, borderRadius: 3 }} />
        {load.side.map((p, i) => {
          const l = LOOK[unit][p]
          return <span key={i} className="plate" style={{ height: l.h, width: l.w, background: l.bg, color: l.ink }}>{p}</span>
        })}
        <span className="sleeve" style={{ flex: '1 0 30px', borderRadius: '0 4px 4px 0' }} />
      </div>
      <p role="status">
        {(total ?? 0) < bar ? `That's lighter than the bar.` : load.side.length ? <><strong>Each side:</strong> {counts.join(', ')}</> : 'Just the bar.'}
        {load.short > 0 && (total ?? 0) > bar && <span className="muted"> You'll be {trim(load.short, 2)} {unit} short with standard plates.</span>}
      </p>
    </div>
  )
}

export const PlateSheet = ({ kg, onClose }: { kg: number | null; onClose: () => void }) => (
  <Sheet title="Which plates?" onClose={onClose}><PlateCalc kg={kg} /></Sheet>
)

export function ToolsScreen() {
  const unit = useStore((s) => s.settings.unit)
  const [w, setW] = useState<number | null>(null)
  const [r, setR] = useState<number | null>(null)
  const max = w && r ? oneRepMax(w, r) : 0
  return (
    <main className="screen">
      <Top title="Calculators" back="/train" />
      <section className="card">
        <h2 style={{ marginBottom: 12 }}>Plates</h2>
        <PlateCalc kg={null} />
      </section>
      <section className="card" style={{ marginTop: 12 }}>
        <h2 style={{ marginBottom: 12 }}>One rep max</h2>
        <div className="cols2">
          <Field label="Weight"><NumInput value={w} onChange={setW} unit={unit} /></Field>
          <Field label="Reps"><NumInput value={r} onChange={setR} whole /></Field>
        </div>
        {max > 0 ? (
          <>
            <p style={{ margin: '14px 0 8px' }}>Your best single is about <strong>{trim(max)} {unit}</strong>.</p>
            <table className="table">
              <thead><tr><th>Reps</th><th>Weight</th><th>Of your max</th></tr></thead>
              <tbody>
                {[1, 3, 5, 8, 10, 12].map((n) => {
                  const kg = n === 1 ? max : max / (1 + n / 30)
                  return <tr key={n}><td>{n}</td><td>{trim(kg)} {unit}</td><td>{Math.round((kg / max) * 100)}%</td></tr>
                })}
              </tbody>
            </table>
            <p className="small muted" style={{ marginTop: 8 }}>An estimate. It's most accurate from sets of 10 reps or fewer.</p>
          </>
        ) : <p className="small muted" style={{ marginTop: 10 }}>Enter a recent hard set.</p>}
      </section>
    </main>
  )
}
