import { useMemo, useState } from 'react'
import { EQUIPMENT, EXERCISES, MUSCLES, muscleLabel } from '../data/exercises'
import { setState, useStore } from '../lib/store'
import type { Equipment, Exercise, Kind, Muscle } from '../lib/types'
import { uid } from '../lib/util'
import { Figure } from './Figure'
import { Field, Icon, Seg, Sheet } from './ui'

export function useExerciseSearch(initial: Muscle | '' = '') {
  const custom = useStore((s) => s.customExercises)
  const workouts = useStore((s) => s.workouts)
  const [q, setQ] = useState('')
  const [muscle, setMuscle] = useState<Muscle | ''>(initial)
  const [kit, setKit] = useState<Equipment | ''>('')
  const uses = useMemo(() => {
    const n = new Map<string, number>()
    for (const w of workouts) for (const e of w.exercises) n.set(e.exerciseId, (n.get(e.exerciseId) ?? 0) + 1)
    return n
  }, [workouts])
  const found = useMemo(() => {
    const words = q.toLowerCase().split(/\s+/).filter(Boolean)
    return [...custom, ...EXERCISES]
      .filter((e) => (!muscle || e.muscle === muscle || (words.length > 0 && e.secondary.includes(muscle))) && (!kit || e.equipment === kit))
      .filter((e) => {
        const hay = `${e.name} ${muscleLabel(e.muscle)} ${e.equipment}`.toLowerCase()
        return words.every((w) => hay.includes(w))
      })
      .sort((a, b) => (uses.get(b.id) ?? 0) - (uses.get(a.id) ?? 0) || a.name.localeCompare(b.name))
  }, [custom, q, muscle, kit, uses])
  return { q, setQ, muscle, setMuscle, kit, setKit, found }
}

export function ExerciseFilters({ s }: { s: ReturnType<typeof useExerciseSearch> }) {
  return (
    <div className="stack">
      <div className="search">
        <Icon name="search" />
        <input className="input" type="search" placeholder="Search exercises" aria-label="Search exercises" value={s.q} onChange={(e) => s.setQ(e.target.value)} />
      </div>
      <div className="chips" role="group" aria-label="Muscle">
        <button type="button" className="chip" aria-pressed={!s.muscle} onClick={() => s.setMuscle('')}>All muscles</button>
        {MUSCLES.map((m) => (
          <button type="button" key={m.id} className="chip" aria-pressed={s.muscle === m.id} onClick={() => s.setMuscle(s.muscle === m.id ? '' : m.id)}>{m.label}</button>
        ))}
      </div>
      <div className="chips" role="group" aria-label="Equipment">
        <button type="button" className="chip" aria-pressed={!s.kit} onClick={() => s.setKit('')}>Any equipment</button>
        {EQUIPMENT.filter((e) => e.id !== 'band').map((e) => (
          <button type="button" key={e.id} className="chip" aria-pressed={s.kit === e.id} onClick={() => s.setKit(s.kit === e.id ? '' : e.id)}>{e.label}</button>
        ))}
      </div>
    </div>
  )
}

export function ExercisePicker({ title, onPick, onClose, first }: { title: string; onPick: (e: Exercise) => void; onClose: () => void; first?: Exercise[] }) {
  const s = useExerciseSearch()
  const [making, setMaking] = useState(false)
  if (making) return <NewExercise name={s.q} onClose={onClose} onSaved={onPick} />
  const plain = !s.q && !s.muscle && !s.kit
  return (
    <Sheet title={title} onClose={onClose} tall>
      <div className="stack">
        <ExerciseFilters s={s} />
        {first && first.length > 0 && plain && (
          <>
            <h3>Good swaps</h3>
            <ExerciseRows items={first} onPick={onPick} />
            <h3>All exercises</h3>
          </>
        )}
        <ExerciseRows items={s.found} onPick={onPick} />
        {!s.found.length && <p className="muted">No exercises match that.</p>}
        <button type="button" className="btn wide" onClick={() => setMaking(true)}><Icon name="plus" />Create an exercise</button>
      </div>
    </Sheet>
  )
}

export function ExerciseRows({ items, onPick }: { items: Exercise[]; onPick: (e: Exercise) => void }) {
  if (!items.length) return null
  return (
    <ul className="list">
      {items.map((e) => (
        <li key={e.id}>
          <button type="button" className="item" onClick={() => onPick(e)}>
            <Figure exercise={e} />
            <span className="grow">
              <span style={{ fontWeight: 600 }}>{e.name}</span>
              <br />
              <span className="small muted">{muscleLabel(e.muscle)}</span>
            </span>
          </button>
        </li>
      ))}
    </ul>
  )
}

export function NewExercise({ name = '', onSaved, onClose }: { name?: string; onSaved: (e: Exercise) => void; onClose: () => void }) {
  const [title, setTitle] = useState(name)
  const [muscle, setMuscle] = useState<Muscle>('chest')
  const [equipment, setEquipment] = useState<Equipment>('machine')
  const [kind, setKind] = useState<Kind>('weight')
  return (
    <Sheet title="New exercise" onClose={onClose}>
      <form
        className="stack"
        onSubmit={(e) => {
          e.preventDefault()
          const ex: Exercise = {
            id: `c:${uid()}`, name: title.trim(), equipment, muscle, secondary: [], pattern: 'other', anim: '',
            rank: 50, kind, level: 1, steps: [], mistake: '', custom: true,
          }
          void setState((s) => ({ customExercises: [...s.customExercises, ex] }))
          onSaved(ex)
        }}
      >
        <Field label="Name"><input className="input" value={title} onChange={(e) => setTitle(e.target.value)} required /></Field>
        <Field label="Main muscle">
          <select className="input" value={muscle} onChange={(e) => setMuscle(e.target.value as Muscle)}>
            {MUSCLES.map((m) => <option key={m.id} value={m.id}>{m.label}</option>)}
          </select>
        </Field>
        <Field label="Equipment">
          <select className="input" value={equipment} onChange={(e) => setEquipment(e.target.value as Equipment)}>
            {EQUIPMENT.map((m) => <option key={m.id} value={m.id}>{m.label}</option>)}
          </select>
        </Field>
        <div className="field">
          <span>What you record</span>
          <Seg label="What you record" value={kind} onChange={setKind} options={[{ id: 'weight', label: 'Weight' }, { id: 'body', label: 'Reps' }, { id: 'time', label: 'Time' }, { id: 'cardio', label: 'Distance' }]} />
        </div>
        <button className="btn main wide" disabled={!title.trim()}>Save exercise</button>
      </form>
    </Sheet>
  )
}
