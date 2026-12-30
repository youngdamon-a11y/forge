import { useEffect, useMemo, useRef, useState } from 'react'
import { Columns, HBars, LineChart } from '../components/Charts'
import { Confirm, Empty, Field, Icon, NumInput, Section, Seg, Sheet, Top, toast } from '../components/ui'
import { MUSCLES } from '../data/exercises'
import { weeklyChange, weightTrend } from '../lib/nutrition'
import { go } from '../lib/router'
import { deletePhoto, listPhotos, savePhoto, setState, useStore, type Photo } from '../lib/store'
import { bestOf, findExercise, isBlast, sessionsFor, weeklySets } from '../lib/training'
import type { Measurement } from '../lib/types'
import { addDays, dayKey, dayLabel, daysBetween, fmtKg, toUnit, trim, uid, weekStart } from '../lib/util'
import { deleteWeight, WeightSheet } from './Today'

const RANGES = [{ id: 30, label: '1 month' }, { id: 90, label: '3 months' }, { id: 365, label: '1 year' }, { id: 9999, label: 'All' }]

export function ProgressScreen() {
  const workouts = useStore((s) => s.workouts)
  const weighIns = useStore((s) => s.weighIns)
  const custom = useStore((s) => s.customExercises)
  const profile = useStore((s) => s.profile)
  const { unit } = useStore((s) => s.settings)
  const [range, setRange] = useState(90)
  const [weigh, setWeigh] = useState(false)
  const [week, setWeek] = useState<0 | 1>(0)
  const [liftId, setLiftId] = useState('')
  const today = dayKey()
  const monday = weekStart(today)
  const from = addDays(today, -range)

  const weight = useMemo(
    () => weightTrend(weighIns).filter((p) => p.date >= from).map((p) => ({ date: p.date, value: toUnit(p.trend, unit), raw: toUnit(p.kg, unit) })),
    [weighIns, from, unit],
  )
  const change = weeklyChange(weighIns)
  const sets = useMemo(() => weeklySets(workouts, custom, addDays(monday, -7 * week)), [workouts, custom, monday, week])
  const rows = MUSCLES.filter((m) => m.id !== 'cardio').map((m) => ({ label: m.label, value: sets.get(m.id) ?? 0 }))
  const weeks = useMemo(() => {
    const n = new Map<string, number>()
    for (const w of workouts) {
      if (isBlast(w)) continue
      const k = weekStart(dayKey(w.start))
      n.set(k, (n.get(k) ?? 0) + 1)
    }
    return Array.from({ length: 12 }, (_, i) => addDays(monday, -7 * (11 - i))).map((date) => ({ date, value: n.get(date) ?? 0 }))
  }, [workouts, monday])

  const lifts = useMemo(() => {
    const n = new Map<string, number>()
    for (const w of workouts) for (const e of w.exercises) if (findExercise(e.exerciseId, custom).kind === 'weight') n.set(e.exerciseId, (n.get(e.exerciseId) ?? 0) + 1)
    return [...n].sort((a, b) => b[1] - a[1]).slice(0, 12).map(([id]) => findExercise(id, custom))
  }, [workouts, custom])
  const lift = lifts.find((l) => l.id === liftId) ?? lifts[0]
  const strength = useMemo(() => {
    if (!lift) return []
    const byDay = new Map<string, number>()
    for (const s of sessionsFor(lift.id, workouts).reverse()) {
      const v = bestOf(s.exercise.sets).e1rm
      if (v) byDay.set(dayKey(s.workout.start), Math.max(byDay.get(dayKey(s.workout.start)) ?? 0, toUnit(v, unit)))
    }
    return [...byDay].map(([date, value]) => ({ date, value })).filter((p) => p.date >= from)
  }, [lift, workouts, from, unit])

  return (
    <main className="screen">
      <Top title="Progress" />
      <Seg label="Time range" value={range} onChange={setRange} options={RANGES} />

      <Section title="Weight" action={<button type="button" className="link" onClick={() => setWeigh(true)}>Log weight</button>}>
        {weight.length ? (
          <div className="card stack">
            {change !== null && <p>{Math.abs(change) < 0.05 ? 'Holding steady over the last four weeks.' : <>{change < 0 ? 'Down' : 'Up'} <strong>{fmtKg(Math.abs(change), unit, 2)} {unit} a week</strong> over the last four weeks.</>}</p>}
            <LineChart points={weight} unit={unit} label="Trend" rawLabel="Weigh-in" goal={profile?.goalKg ? toUnit(profile.goalKg, unit) : null} />
            <button type="button" className="link" onClick={() => go('/weights')}>Edit weigh-ins</button>
          </div>
        ) : <Empty><p>{weighIns.length ? 'No weigh-ins in this time range.' : 'Log your weight a few times a week and the trend shows up here.'}</p></Empty>}
      </Section>

      <Section title="Strength">
        {lift ? (
          <div className="card stack">
            <select className="input" aria-label="Exercise" value={lift.id} onChange={(e) => setLiftId(e.target.value)}>
              {lifts.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
            </select>
            {strength.length ? <><p className="small muted">Estimated one rep max, {unit}</p><LineChart points={strength} unit={unit} label="Estimated 1RM" /></> : <p className="muted">No sessions in this time range.</p>}
          </div>
        ) : <Empty><p>Log a few lifts to see your strength climb.</p></Empty>}
      </Section>

      {workouts.length > 0 && (
        <>
          <Section title="Workouts per week"><div className="card"><Columns data={weeks} goal={profile?.daysPerWeek} label="Workouts per week" />{workouts.some(isBlast) && <p className="small muted" style={{ marginTop: 8 }}>Quick Blasts are extras, so they aren't counted here. Their sets are counted below.</p>}</div></Section>
          <Section title="Hard sets per muscle">
            <div className="card stack">
              <Seg label="Week" value={week} onChange={setWeek} options={[{ id: 0, label: 'This week' }, { id: 1, label: 'Last week' }]} />
              <HBars rows={rows} max={Math.max(20, ...rows.map((r) => r.value))} unit="sets" />
              <p className="small muted">10 to 20 a week suits most people building muscle. Muscles that help on a lift count as half a set.</p>
            </div>
          </Section>
        </>
      )}
      <Measurements />
      <Photos />
      {weigh && <WeightSheet onClose={() => setWeigh(false)} />}
    </main>
  )
}

export function WeightsScreen() {
  const weighIns = useStore((s) => s.weighIns)
  const { unit } = useStore((s) => s.settings)
  return (
    <main className="screen">
      <Top title="Weigh-ins" back="/progress" />
      {weighIns.length ? (
        <ul className="list">
          {[...weighIns].reverse().slice(0, 200).map((w) => (
            <li className="item" key={w.id}>
              <span className="grow">{dayLabel(w.date)}{w.source === 'health' && <span className="small muted"> · Apple Health</span>}</span>
              <span className="num">{fmtKg(w.kg, unit)} {unit}</span>
              <button type="button" className="iconbtn" aria-label={`Delete weigh-in from ${dayLabel(w.date)}`} onClick={() => {
                deleteWeight(w)
                toast('Weigh-in deleted.', () => void setState((s) => ({ weighIns: [...s.weighIns, w].sort((a, b) => a.at - b.at) })))
              }}><Icon name="trash" /></button>
            </li>
          ))}
        </ul>
      ) : <Empty><p>No weigh-ins yet.</p></Empty>}
    </main>
  )
}

const PARTS = [['waist', 'Waist'], ['chest', 'Chest'], ['hips', 'Hips'], ['arm', 'Upper arm'], ['thigh', 'Thigh']] as const

function Measurements() {
  const all = useStore((s) => s.measurements)
  const { unit } = useStore((s) => s.settings)
  const inches = unit === 'lb'
  const show = (cm: number) => `${trim(inches ? cm / 2.54 : cm)} ${inches ? 'in' : 'cm'}`
  const [open, setOpen] = useState(false)
  const [draft, setDraft] = useState<Partial<Record<(typeof PARTS)[number][0], number | null>>>({})
  const latest = PARTS.map(([k, label]) => {
    const seen = all.filter((m) => m[k] !== undefined)
    return { label, first: seen[0], last: seen.at(-1), k }
  }).filter((r) => r.last)
  return (
    <Section title="Measurements" action={<button type="button" className="link" onClick={() => { setDraft({}); setOpen(true) }}>Add</button>}>
      {latest.length ? (
        <ul className="list">
          {latest.map((r) => {
            const diff = r.last![r.k]! - r.first![r.k]!
            return (
              <li className="item" key={r.k}>
                <span className="grow">{r.label}</span>
                {r.first !== r.last && Math.abs(diff) >= 0.05 && <span className="small muted">{diff > 0 ? 'up' : 'down'} {show(Math.abs(diff))}</span>}
                <span className="num">{show(r.last![r.k]!)}</span>
              </li>
            )
          })}
        </ul>
      ) : <Empty><p>A tape measure often shows change before the scale does.</p></Empty>}
      {open && (
        <Sheet title="Add measurements" onClose={() => setOpen(false)}>
          <form className="stack" onSubmit={(e) => {
            e.preventDefault()
            const m: Measurement = { id: uid(), date: dayKey() }
            for (const [k] of PARTS) if (draft[k]) m[k] = inches ? draft[k]! * 2.54 : draft[k]!
            void setState((s) => ({ measurements: [...s.measurements, m] }))
            setOpen(false)
            toast('Measurements saved.')
          }}>
            <p className="muted">Fill in the ones you track.</p>
            <div className="cols2">{PARTS.map(([k, label]) => <Field key={k} label={label}><NumInput value={draft[k] ?? null} onChange={(n) => setDraft({ ...draft, [k]: n })} unit={inches ? 'in' : 'cm'} dp={1} /></Field>)}</div>
            <button className="btn main wide" disabled={!Object.values(draft).some(Boolean)}>Save</button>
          </form>
        </Sheet>
      )}
    </Section>
  )
}

/** Shrinks a photo so a year of them doesn't fill the phone. */
async function shrink(file: File): Promise<Blob> {
  const img = await createImageBitmap(file, { imageOrientation: 'from-image' })
  const k = Math.min(1, 1400 / Math.max(img.width, img.height))
  const c = document.createElement('canvas')
  c.width = Math.round(img.width * k)
  c.height = Math.round(img.height * k)
  c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height)
  return new Promise((ok, bad) => c.toBlob((b) => (b ? ok(b) : bad(new Error('no image'))), 'image/jpeg', 0.85))
}

function Photos() {
  const [photos, setPhotos] = useState<Photo[]>([])
  const [urls, setUrls] = useState<Record<string, string>>({})
  const [open, setOpen] = useState<Photo | null>(null)
  const [drop, setDrop] = useState<Photo | null>(null)
  const pick = useRef<HTMLInputElement>(null)
  const refresh = () => listPhotos().then(setPhotos, () => toast("Couldn't load your photos."))
  useEffect(() => void refresh(), [])
  useEffect(() => {
    const next = Object.fromEntries(photos.map((p) => [p.id, URL.createObjectURL(p.blob)]))
    setUrls(next)
    return () => Object.values(next).forEach((u) => URL.revokeObjectURL(u))
  }, [photos])
  const first = photos[0]
  return (
    <Section title="Progress photos" action={<button type="button" className="link" onClick={() => pick.current!.click()}>Add photo</button>}>
      <input ref={pick} type="file" accept="image/*" hidden onChange={async (e) => {
        const file = e.target.files?.[0]
        e.target.value = ''
        if (!file) return
        try {
          await savePhoto({ id: uid(), date: dayKey(), blob: await shrink(file) })
          await refresh()
        } catch {
          toast("That photo couldn't be saved. Try another one.")
        }
      }} />
      {photos.length ? (
        <div className="photos">
          {[...photos].reverse().map((p) => <button type="button" key={p.id} onClick={() => setOpen(p)}><img src={urls[p.id]} alt={`Progress photo from ${dayLabel(p.date)}`} /><span>{dayLabel(p.date)}</span></button>)}
        </div>
      ) : <Empty><p>Take one every few weeks in the same light. Photos stay on this phone.</p></Empty>}
      {open && (
        <Sheet title={dayLabel(open.date)} onClose={() => setOpen(null)}>
          <div className="stack">
            {first && first.id !== open.id ? (
              <div className="compare">
                {[first, open].map((p) => <figure key={p.id}><img src={urls[p.id]} alt="" /><figcaption>{dayLabel(p.date)}</figcaption></figure>)}
              </div>
            ) : <img src={urls[open.id]} alt="" style={{ width: '100%', borderRadius: 12 }} />}
            {first && first.id !== open.id && <p className="muted">{Math.max(1, Math.round(daysBetween(first.date, open.date) / 7))} weeks apart.</p>}
            <button type="button" className="btn danger wide" onClick={() => { setDrop(open); setOpen(null) }}><Icon name="trash" />Delete photo</button>
          </div>
        </Sheet>
      )}
      {drop && <Confirm title="Delete this photo?" text="It can't be brought back." action="Delete photo" onClose={() => setDrop(null)} onYes={() => void deletePhoto(drop.id).then(refresh)} />}
    </Section>
  )
}
