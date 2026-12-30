import { useEffect, useMemo, useState } from 'react'
import { Figure } from '../components/Figure'
import { ExercisePicker } from '../components/ExercisePicker'
import { MusicBar } from '../components/Music'
import { RestBar, useNow } from '../components/Rest'
import { Confirm, Empty, Field, Icon, IconButton, NumInput, Seg, Sheet, toast } from '../components/ui'
import { alternatives } from '../lib/program'
import { go } from '../lib/router'
import { setState, useStore } from '../lib/store'
import { primeSound, startRest, tick } from '../lib/timer'
import { findExercise, isWorking, likeForLike, newSet, sessionsFor, suggestBlast, suggestNext, warmUps, workoutVolume, type Suggestion } from '../lib/training'
import type { Exercise, SetEntry, SetType, Unit, WorkoutExercise } from '../lib/types'
import { clock, duration, fmtKg, parseClock, plural, toKg, toUnit, trim } from '../lib/util'
import { discardWorkout, doneSets, finishWorkout, makeLift, updateActive, updateLift, updateSet } from '../lib/workout'
import { PlateSheet } from './Tools'

function useWakeLock() {
  useEffect(() => {
    let lock: WakeLockSentinel | null = null
    let live = true
    const take = () => {
      if (document.visibilityState !== 'visible' || !navigator.wakeLock) return
      navigator.wakeLock.request('screen').then((l) => (live ? (lock = l) : void l.release()), () => {})
    }
    take()
    document.addEventListener('visibilitychange', take)
    return () => {
      live = false
      document.removeEventListener('visibilitychange', take)
      void lock?.release()
    }
  }, [])
}

export function WorkoutScreen() {
  const active = useStore((s) => s.active)
  const custom = useStore((s) => s.customExercises)
  const [adding, setAdding] = useState(false)
  const [finishing, setFinishing] = useState(false)
  const [dropping, setDropping] = useState(false)
  useWakeLock()
  const editing = active !== null && active.end !== null
  const now = useNow(active !== null && !editing, 1000)

  useEffect(() => {
    if (!active) go('/train', true)
  }, [active])
  if (!active) return null
  const done = doneSets(active)

  return (
    <>
      <main className="screen docked">
        <header className="top">
          <IconButton name="down" label="Hide workout" className="edge" onClick={() => go('/')} />
          <div className="grow">
            <div className="clip" style={{ fontWeight: 680, fontSize: 18, fontStretch: '112%' }}>{active.name}</div>
            <div className="small muted tnum">{editing ? 'Editing a saved workout' : clock((now - active.start) / 1000)} · {plural(done, 'set')} done</div>
          </div>
          <button type="button" className="btn main slim" onClick={() => (done ? setFinishing(true) : setDropping(true))}>{editing ? 'Save' : 'Finish'}</button>
        </header>
        <div className="stack">
          {!editing && <MusicBar />}
          {!active.exercises.length && <Empty><p>No exercises yet. Add your first one to start logging sets.</p></Empty>}
          {active.exercises.map((e, i) => (
            <Lift key={e.id} lift={e} ex={findExercise(e.exerciseId, custom)} index={i} last={i === active.exercises.length - 1} />
          ))}
          <button type="button" className="btn wide" onClick={() => setAdding(true)}><Icon name="plus" />Add exercise</button>
          <button type="button" className="btn danger wide" style={{ background: 'none' }} onClick={() => setDropping(true)}>{editing ? 'Discard changes' : 'Discard workout'}</button>
        </div>
      </main>
      <div className="dock"><RestBar /></div>
      {adding && (
        <ExercisePicker title="Add exercise" onClose={() => setAdding(false)} onPick={(ex) => {
          updateActive((w) => ({ ...w, exercises: [...w.exercises, makeLift(ex)] }))
          setAdding(false)
        }} />
      )}
      {finishing && <Finish onClose={() => setFinishing(false)} />}
      {dropping && (
        <Confirm
          title={editing ? 'Discard your changes?' : 'Discard this workout?'}
          text={editing ? 'The saved workout stays as it was.' : done ? `You'll lose the ${plural(done, 'set')} you've logged.` : "You haven't ticked off any sets, so there's nothing to save."}
          action={editing ? 'Discard changes' : 'Discard workout'}
          onYes={() => { discardWorkout(); go('/train', true) }}
          onClose={() => setDropping(false)}
        />
      )}
    </>
  )
}

function Finish({ onClose }: { onClose: () => void }) {
  const active = useStore((s) => s.active)!
  const unit = useStore((s) => s.settings.unit)
  const [name, setName] = useState(active.name)
  const [notes, setNotes] = useState(active.notes)
  const open = active.exercises.reduce((n, e) => n + e.sets.filter((s) => !s.done).length, 0)
  return (
    <Sheet title={active.end ? 'Save changes' : 'Finish workout'} onClose={onClose}>
      <form className="stack" onSubmit={(e) => {
        e.preventDefault()
        const fresh = active.end === null
        const saved = finishWorkout(name, notes)
        if (saved) go(`/log/${saved.id}${fresh ? '?new=1' : ''}`, true)
      }}>
        <div className="cols3">
          <Stat label="Time" value={duration((active.end ?? Date.now()) - active.start)} />
          <Stat label="Sets" value={String(doneSets(active))} />
          <Stat label="Volume" value={`${Math.round(toUnit(workoutVolume(active), unit)).toLocaleString()} ${unit}`} />
        </div>
        {open > 0 && <p className="small muted">{plural(open, 'set')} without a tick won't be saved.</p>}
        <Field label="Name"><input className="input" value={name} onChange={(e) => setName(e.target.value)} /></Field>
        <Field label="Notes"><textarea className="input" rows={3} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="How did it feel?" /></Field>
        <button className="btn done wide">Save workout</button>
      </form>
    </Sheet>
  )
}

export const Stat = ({ label, value }: { label: string; value: string }) => (
  <div>
    <div className="small muted">{label}</div>
    <div className="num" style={{ fontSize: 20 }}>{value}</div>
  </div>
)

const showSet = (s: SetEntry, ex: Exercise, unit: Unit): string => {
  if (ex.kind === 'time') return s.secs ? clock(s.secs) : '–'
  if (ex.kind === 'cardio') return [s.metres && `${trim(s.metres / 1000, 2)} km`, s.secs && clock(s.secs)].filter(Boolean).join(' ') || '–'
  if (!s.reps) return '–'
  return s.kg ? `${fmtKg(s.kg, unit)} × ${s.reps}` : `${s.reps} reps`
}
export { showSet }

const MARK: Record<SetType, string> = { normal: '', warmup: 'W', drop: 'D', failure: 'F' }

function Lift({ lift, ex, index, last }: { lift: WorkoutExercise; ex: Exercise; index: number; last: boolean }) {
  const { unit } = useStore((s) => s.settings)
  const workouts = useStore((s) => s.workouts)
  const activeId = useStore((s) => s.active?.id)
  const [menu, setMenu] = useState(false)
  const [setMenuFor, setSetMenuFor] = useState<string | null>(null)
  const past = useMemo(() => likeForLike(sessionsFor(ex.id, workouts.filter((w) => w.id !== activeId)), !!lift.blast), [ex.id, workouts, activeId, lift.blast])
  const tip = useMemo(() => (lift.blast ? suggestBlast : suggestNext)(ex, past, lift.repLo, lift.repHi, unit), [ex, past, lift.repLo, lift.repHi, lift.blast, unit])
  const before = past[0]?.exercise.sets.filter(isWorking) ?? []
  const lifting = ex.kind === 'weight' || ex.kind === 'body'
  let n = 0

  return (
    <section className={`lift${lift.superset && !last ? ' linked' : ''}`} aria-label={ex.name}>
      <header>
        <button type="button" className="row grow" style={{ flex: 1, minWidth: 0, minHeight: 48, gap: 10 }} onClick={() => go(`/exercise/${ex.id}`)}>
          <Figure exercise={ex} />
          <span style={{ minWidth: 0 }}>
            <span style={{ fontWeight: 660, lineHeight: 1.25, display: 'block' }}>{ex.name}</span>
            <span className="small muted">
              {lifting ? `${lift.repLo === lift.repHi ? lift.repLo : `${lift.repLo} to ${lift.repHi}`} reps` : ex.kind === 'time' ? 'Hold for time' : 'Distance and time'}
              {lift.superset && !last ? ' · superset with next' : lift.restSec ? ` · rest ${clock(lift.restSec)}` : ''}
            </span>
          </span>
        </button>
        <IconButton name="dots" label={`Options for ${ex.name}`} onClick={() => setMenu(true)} />
      </header>
      {tip && <p className="tip">{tip.why}</p>}
      {!tip && lifting && !past.length && (
        <p className="tip">First time. Pick a weight you could do about {lift.repHi + 2} times.</p>
      )}
      {lift.notes && <p className="tip"><strong>Note:</strong> {lift.notes}</p>}
      <table className="sets">
        <thead>
          <tr>
            <th>Set</th>
            <th>Last</th>
            {lifting && <><th>{ex.kind === 'body' ? `+${unit}` : unit}</th><th>Reps</th></>}
            {ex.kind === 'cardio' && <th>km</th>}
            {!lifting && <th>Time</th>}
            <th><span className="ico" /></th>
          </tr>
        </thead>
        <tbody>
          {lift.sets.map((s) => {
            const slot = s.type === 'warmup' ? -1 : n++
            return (
              <SetRow
                key={s.id} set={s} ex={ex} lift={lift} number={slot + 1} prev={slot >= 0 ? before[slot] : undefined}
                tip={s.type === 'normal' ? tip : null} onMenu={() => setSetMenuFor(s.id)} isLastLift={last}
              />
            )
          })}
        </tbody>
      </table>
      <div style={{ padding: '6px 10px 0' }}>
        <button type="button" className="btn wide slim" onClick={() => updateLift(lift.id, (e) => {
          const from = e.sets.at(-1)
          return { ...e, sets: [...e.sets, { ...newSet(), kg: from?.type === 'normal' ? from.kg : null }] }
        })}><Icon name="plus" />Add set</button>
      </div>
      {menu && <LiftMenu lift={lift} ex={ex} index={index} last={last} tip={tip} onClose={() => setMenu(false)} />}
      {setMenuFor && <SetMenu lift={lift} setId={setMenuFor} onClose={() => setSetMenuFor(null)} />}
    </section>
  )
}

interface RowProps {
  set: SetEntry
  ex: Exercise
  lift: WorkoutExercise
  number: number
  prev?: SetEntry
  tip: Suggestion | null
  isLastLift: boolean
  onMenu: () => void
}

function SetRow({ set: s, ex, lift, number, prev, tip, isLastLift, onMenu }: RowProps) {
  const { unit, autoRest } = useStore((st) => st.settings)
  const guess = { kg: tip ? tip.kg : prev?.kg ?? null, reps: tip?.reps ?? prev?.reps ?? null, secs: prev?.secs ?? null, metres: prev?.metres ?? null }
  const patch = (p: Partial<SetEntry>) => updateSet(lift.id, s.id, p)
  const which = s.type === 'warmup' ? 'warm-up set' : `set ${number}`

  const toggle = () => {
    primeSound()
    if (s.done) return patch({ done: false })
    // An empty box takes the number shown in grey, so repeating last time is one tap.
    const next = { kg: s.kg ?? guess.kg, reps: s.reps ?? guess.reps, secs: s.secs ?? guess.secs, metres: s.metres ?? guess.metres }
    if ((ex.kind === 'weight' || ex.kind === 'body') && !next.reps) return toast('Add your reps first.')
    if (ex.kind === 'weight' && next.kg === null) return toast('Add the weight first.')
    if (ex.kind === 'time' && !next.secs) return toast('Add your time first.')
    if (ex.kind === 'cardio' && !next.secs && !next.metres) return toast('Add a distance or time first.')
    patch({ ...next, done: true })
    tick()
    const linked = lift.superset && !isLastLift
    if (autoRest && !linked && lift.restSec > 0) startRest(s.type === 'warmup' ? Math.min(60, lift.restSec) : lift.restSec)
  }

  return (
    <tr className={s.done ? 'done' : ''}>
      <td>
        <button type="button" className="setno" onClick={onMenu} aria-label={`Options for ${which}`} style={{ color: s.type === 'normal' ? undefined : 'var(--text-2)' }}>
          {MARK[s.type] || number}
        </button>
      </td>
      <td className="prev">{prev ? showSet(prev, ex, unit) : '–'}</td>
      {(ex.kind === 'weight' || ex.kind === 'body') && (
        <>
          <td>
            <NumInput label={`Weight, ${which}`} value={s.kg === null ? null : toUnit(s.kg, unit)} placeholder={guess.kg === null ? (ex.kind === 'body' ? '0' : '') : fmtKg(guess.kg, unit)} onChange={(v) => patch({ kg: v === null ? null : toKg(v, unit) })} />
          </td>
          <td><NumInput whole label={`Reps, ${which}`} value={s.reps} placeholder={guess.reps ? String(guess.reps) : ''} onChange={(reps) => patch({ reps })} /></td>
        </>
      )}
      {ex.kind === 'cardio' && (
        <td><NumInput label={`Distance, ${which}`} value={s.metres === null ? null : s.metres / 1000} placeholder={guess.metres ? trim(guess.metres / 1000, 2) : ''} onChange={(v) => patch({ metres: v === null ? null : v * 1000 })} /></td>
      )}
      {(ex.kind === 'cardio' || ex.kind === 'time') && (
        <td><TimeInput label={`Time, ${which}`} secs={s.secs} minutes={ex.kind === 'cardio'} placeholder={guess.secs ? clock(guess.secs) : ex.kind === 'cardio' ? 'min' : 'sec'} onChange={(secs) => patch({ secs })} /></td>
      )}
      <td>
        <button type="button" className="tickbox" aria-pressed={s.done} aria-label={`Done, ${which}`} onClick={toggle}><Icon name="check" /></button>
      </td>
    </tr>
  )
}

/** Takes "20:30". A plain number means minutes for cardio and seconds for holds. */
function TimeInput({ secs, onChange, label, placeholder, minutes }: { secs: number | null; onChange: (s: number | null) => void; label: string; placeholder: string; minutes: boolean }) {
  const [draft, setDraft] = useState<string | null>(null)
  return (
    <input
      className="input" type="text" inputMode="numeric" aria-label={label} placeholder={placeholder}
      value={draft ?? (secs === null ? '' : clock(secs))}
      onFocus={(e) => { setDraft(secs === null ? '' : clock(secs)); const el = e.currentTarget; requestAnimationFrame(() => el.select()) }}
      onChange={(e) => {
        const text = e.target.value.replace(/[.,]/g, ':').replace(/[^\d:]/g, '')
        setDraft(text)
        const n = parseClock(text)
        onChange(n === null ? null : minutes && !text.includes(':') ? n * 60 : n)
      }}
      onBlur={() => setDraft(null)}
    />
  )
}

function SetMenu({ lift, setId, onClose }: { lift: WorkoutExercise; setId: string; onClose: () => void }) {
  const s = lift.sets.find((x) => x.id === setId)
  if (!s) return null
  return (
    <Sheet title="Set options" onClose={onClose}>
      <div className="stack">
        <Seg<SetType> label="Set type" value={s.type} onChange={(type) => updateSet(lift.id, s.id, { type })} options={[
          { id: 'normal', label: 'Normal' }, { id: 'warmup', label: 'Warm-up' }, { id: 'drop', label: 'Drop' }, { id: 'failure', label: 'Failure' },
        ]} />
        <div className="field">
          <span>Effort (RPE). 10 means nothing left, 8 means two more reps in the tank.</span>
          <div className="chips" style={{ margin: '0 -18px', padding: '2px 18px' }}>
            {[6, 7, 7.5, 8, 8.5, 9, 9.5, 10].map((r) => (
              <button type="button" key={r} className="chip" aria-pressed={s.rpe === r} onClick={() => updateSet(lift.id, s.id, { rpe: s.rpe === r ? null : r })}>{r}</button>
            ))}
          </div>
        </div>
        <button type="button" className="btn danger wide" onClick={() => {
          onClose()
          updateLift(lift.id, (e) => ({ ...e, sets: e.sets.filter((x) => x.id !== s.id) }))
        }}><Icon name="trash" />Delete set</button>
      </div>
    </Sheet>
  )
}

function LiftMenu({ lift, ex, index, last, tip, onClose }: { lift: WorkoutExercise; ex: Exercise; index: number; last: boolean; tip: Suggestion | null; onClose: () => void }) {
  const profile = useStore((s) => s.profile)
  const settings = useStore((s) => s.settings)
  const [view, setView] = useState<'menu' | 'swap' | 'plates'>('menu')
  const kg = lift.sets.find((s) => s.type === 'normal' && s.kg)?.kg ?? tip?.kg ?? null
  const move = (by: number) => {
    updateActive((w) => {
      const xs = [...w.exercises]
      const [x] = xs.splice(index, 1)
      xs.splice(index + by, 0, x)
      return { ...w, exercises: xs }
    })
    onClose()
  }
  if (view === 'swap') {
    return (
      <ExercisePicker title="Swap exercise" first={alternatives(ex, profile?.kit ?? 'gym', profile?.level ?? 'some')} onClose={onClose} onPick={(next) => {
        updateLift(lift.id, (e) => ({ ...makeLift(next, { sets: e.sets.length, repLo: e.repLo, repHi: e.repHi, restSec: e.restSec, superset: e.superset, blast: e.blast }), id: e.id }))
        onClose()
      }} />
    )
  }
  if (view === 'plates') return <PlateSheet kg={kg} onClose={onClose} />
  const warm = kg ? warmUps(kg, ex, settings.barKg, settings.unit) : []
  return (
    <Sheet title={ex.name} onClose={onClose}>
      <div className="stack">
        <div className="field">
          <span>Rest between sets</span>
          <div className="chips" style={{ margin: '0 -18px', padding: '2px 18px' }}>
            {[0, 30, 60, 90, 120, 150, 180, 240].map((r) => (
              <button type="button" key={r} className="chip" aria-pressed={lift.restSec === r} onClick={() => updateLift(lift.id, (e) => ({ ...e, restSec: r }))}>{r ? clock(r) : 'Off'}</button>
            ))}
          </div>
        </div>
        <Field label="Note for next time">
          <input className="input" value={lift.notes} placeholder="Seat 4, narrow grip" onChange={(e) => updateLift(lift.id, (x) => ({ ...x, notes: e.target.value }))} />
        </Field>
        <div className="list">
          <button type="button" className="item" onClick={() => setView('swap')}><Icon name="swap" /><span className="grow">Swap for something else</span></button>
          {ex.kind === 'weight' && (
            <button type="button" className="item" disabled={!warm.length} style={warm.length ? undefined : { opacity: 0.5 }} onClick={() => {
              updateLift(lift.id, (e) => ({ ...e, sets: [...warm.map((w) => ({ ...newSet('warmup'), kg: w.kg, reps: w.reps })), ...e.sets.filter((s) => s.type !== 'warmup' || s.done)] }))
              onClose()
            }}>
              <Icon name="up" />
              <span className="grow">Add warm-up sets<br /><span className="small muted">{warm.length ? warm.map((w) => `${fmtKg(w.kg, settings.unit)} × ${w.reps}`).join(', ') : 'Enter your working weight first'}</span></span>
            </button>
          )}
          {ex.equipment === 'barbell' && <button type="button" className="item" onClick={() => setView('plates')}><Icon name="train" /><span className="grow">Which plates?</span></button>}
          {!last && (
            <button type="button" className="item" onClick={() => { updateLift(lift.id, (e) => ({ ...e, superset: !e.superset })); onClose() }}>
              <Icon name="link" /><span className="grow">{lift.superset ? 'Remove superset' : 'Superset with next exercise'}</span>
            </button>
          )}
          {index > 0 && <button type="button" className="item" onClick={() => move(-1)}><Icon name="up" /><span className="grow">Move up</span></button>}
          {!last && <button type="button" className="item" onClick={() => move(1)}><Icon name="down" /><span className="grow">Move down</span></button>}
          <button type="button" className="item" style={{ color: 'var(--danger)' }} onClick={() => {
            onClose()
            updateActive((w) => ({ ...w, exercises: w.exercises.filter((e) => e.id !== lift.id) }))
            toast(`${ex.name} removed.`, () => void setState((s) => {
              if (!s.active) return {}
              const xs = [...s.active.exercises]
              xs.splice(index, 0, lift)
              return { active: { ...s.active, exercises: xs } }
            }))
          }}><Icon name="trash" /><span className="grow">Remove exercise</span></button>
        </div>
      </div>
    </Sheet>
  )
}
