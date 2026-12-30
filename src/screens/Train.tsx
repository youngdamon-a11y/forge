import { useMemo, useState } from 'react'
import { ExerciseFilters, ExercisePicker, NewExercise, useExerciseSearch } from '../components/ExercisePicker'
import { Figure } from '../components/Figure'
import { LineChart } from '../components/Charts'
import { Confirm, Empty, Field, Icon, IconButton, NumInput, Section, Seg, Top, toast } from '../components/ui'
import { muscleLabel } from '../data/exercises'
import { alternatives, buildPlan, routineMinutes } from '../lib/program'
import { go, goBack, type Route } from '../lib/router'
import { setState, useStore } from '../lib/store'
import { bestOf, findExercise, isWorking, newRecords, nextRoutine, sessionsFor, workoutSets, workoutVolume } from '../lib/training'
import type { Muscle, Routine, RoutineExercise, Workout } from '../lib/types'
import { clock, dayKey, dayLabel, duration, fmtKg, plural, toUnit, trim, uid } from '../lib/util'
import { deleteWorkout, editWorkout, repeatWorkout, routineFrom, saveRoutine, startWorkout } from '../lib/workout'
import { BlastChips } from './Blast'
import { showSet, Stat } from './Workout'

export function TrainScreen() {
  const routines = useStore((s) => s.routines)
  const workouts = useStore((s) => s.workouts)
  const active = useStore((s) => s.active)
  const profile = useStore((s) => s.profile)
  const custom = useStore((s) => s.customExercises)
  const next = useMemo(() => nextRoutine({ routines, workouts }), [routines, workouts])
  const plan = routines.filter((r) => r.planOrder !== undefined).sort((a, b) => a.planOrder! - b.planOrder!)
  const own = routines.filter((r) => r.planOrder === undefined)
  const recent = workouts.slice(-3).reverse()

  const row = (r: Routine) => (
    <li key={r.id}>
      <button type="button" className="item" onClick={() => go(`/routine/${r.id}`)}>
        <span className="grow">
          <span style={{ fontWeight: 620 }}>{r.name}</span>
          {next?.id === r.id && plan.length > 1 && <span className="small" style={{ color: 'var(--green)', fontWeight: 640 }}> · up next</span>}
          <br />
          <span className="small muted clip" style={{ display: 'block' }}>{r.exercises.map((e) => findExercise(e.exerciseId, custom).name.replace(/ \(.*\)/, '')).join(', ') || 'No exercises yet'}</span>
        </span>
        <Icon name="right" />
      </button>
    </li>
  )

  return (
    <main className="screen">
      <Top title="Train" />
      <button type="button" className="btn main wide" onClick={() => startWorkout()}>{active ? 'Resume workout' : <><Icon name="plus" />Start an empty workout</>}</button>
      <div className="cols2" style={{ marginTop: 10 }}>
        <button type="button" className="btn" style={{ background: 'var(--surface)' }} onClick={() => go('/exercises')}><Icon name="search" />Exercises</button>
        <button type="button" className="btn" style={{ background: 'var(--surface)' }} onClick={() => go('/tools')}><Icon name="train" />Calculators</button>
      </div>
      {plan.length > 0 && (
        <Section title="Your plan" action={<button type="button" className="link" onClick={() => go('/plan')}>Change</button>}>
          <ul className="list">{plan.map(row)}</ul>
        </Section>
      )}
      {!plan.length && (
        <Section title="Your plan">
          <Empty>
            <p>Answer a few questions and get a weekly plan built around your goal and equipment.</p>
            <button type="button" className="btn main" onClick={() => go(profile ? '/plan' : '/start')}>Build my plan</button>
          </Empty>
        </Section>
      )}
      <BlastChips />
      <Section title="Your routines" action={<button type="button" className="link" onClick={() => go('/routine/new')}>New</button>}>
        {own.length ? <ul className="list">{own.map(row)}</ul> : <Empty><p>Save any set of exercises as a routine to start it in one tap.</p></Empty>}
      </Section>
      {recent.length > 0 && (
        <Section title="Recent workouts" action={<button type="button" className="link" onClick={() => go('/history')}>See all</button>}>
          <WorkoutRows items={recent} />
        </Section>
      )}
    </main>
  )
}

export function WorkoutRows({ items }: { items: Workout[] }) {
  const unit = useStore((s) => s.settings.unit)
  return (
    <ul className="list">
      {items.map((w) => (
        <li key={w.id}>
          <button type="button" className="item" onClick={() => go(`/log/${w.id}`)}>
            <span className="grow">
              <span style={{ fontWeight: 620 }}>{w.name}</span><br />
              <span className="small muted">
                {dayLabel(dayKey(w.start))} · {duration((w.end ?? w.start) - w.start)} · {plural(workoutSets(w), 'set')}
                {workoutVolume(w) > 0 && ` · ${Math.round(toUnit(workoutVolume(w), unit)).toLocaleString()} ${unit}`}
              </span>
            </span>
            <Icon name="right" />
          </button>
        </li>
      ))}
    </ul>
  )
}

export function HistoryScreen() {
  const workouts = useStore((s) => s.workouts)
  const months = useMemo(() => {
    const out = new Map<string, Workout[]>()
    for (const w of [...workouts].reverse()) {
      const key = new Date(w.start).toLocaleDateString(undefined, { month: 'long', year: 'numeric' })
      out.set(key, [...(out.get(key) ?? []), w])
    }
    return [...out]
  }, [workouts])
  return (
    <main className="screen">
      <Top title="Workout history" back="/train" />
      {!months.length && <Empty><p>Finished workouts show up here. If you use Hevy, bring your history over.</p><button type="button" className="btn" onClick={() => go('/data')}>Import from Hevy</button></Empty>}
      {months.map(([m, ws]) => <Section key={m} title={m} action={<span className="small muted">{plural(ws.length, 'workout')}</span>}><WorkoutRows items={ws} /></Section>)}
    </main>
  )
}

export function LogScreen({ id, route }: { id: string; route: Route }) {
  const workouts = useStore((s) => s.workouts)
  const custom = useStore((s) => s.customExercises)
  const unit = useStore((s) => s.settings.unit)
  const [confirm, setConfirm] = useState(false)
  const w = workouts.find((x) => x.id === id)
  const records = useMemo(() => (w ? newRecords(w, workouts, custom, unit) : []), [w, workouts, custom, unit])
  if (!w) return <main className="screen"><Top title="Workout" back="/train" /><Empty><p>This workout isn't here any more.</p></Empty></main>
  const fresh = route.query.has('new')
  return (
    <main className="screen">
      <Top title={fresh ? 'Workout saved' : w.name} back={fresh ? '/' : '/history'} />
      <p className="muted">{fresh && `${w.name}, `}{new Date(w.start).toLocaleString(undefined, { weekday: 'long', day: 'numeric', month: 'long', hour: 'numeric', minute: '2-digit' })}</p>
      <div className="card cols3" style={{ marginTop: 14 }}>
        <Stat label="Time" value={duration((w.end ?? w.start) - w.start)} />
        <Stat label="Sets" value={String(workoutSets(w))} />
        <Stat label="Volume" value={`${Math.round(toUnit(workoutVolume(w), unit)).toLocaleString()} ${unit}`} />
      </div>
      {records.length > 0 && (
        <Section title={records.length === 1 ? 'New record' : `${records.length} new records`}>
          <ul className="list">
            {records.map((r) => (
              <li className="item" key={r.exerciseId + r.label}>
                <span style={{ color: 'var(--yellow)' }}><Icon name="trophy" /></span>
                <span className="grow"><span style={{ fontWeight: 620 }}>{findExercise(r.exerciseId, custom).name}</span><br /><span className="small muted">{r.label}</span></span>
                <span className="num">{r.value}</span>
              </li>
            ))}
          </ul>
        </Section>
      )}
      <Section title="Exercises">
        <div className="stack">
          {w.exercises.map((e) => {
            const ex = findExercise(e.exerciseId, custom)
            let n = 0
            return (
              <div className="card" key={e.id}>
                <button type="button" style={{ fontWeight: 650, minHeight: 32 }} onClick={() => go(`/exercise/${ex.id}`)}>{ex.name}</button>
                {e.notes && <p className="small muted">{e.notes}</p>}
                <ul className="tnum" style={{ marginTop: 4 }}>
                  {e.sets.map((s) => (
                    <li key={s.id} className="row" style={{ minHeight: 28 }}>
                      <span className="muted" style={{ width: 70 }}>{s.type === 'warmup' ? 'Warm-up' : `Set ${++n}`}</span>
                      <span className="grow">{showSet(s, ex, unit)}</span>
                      <span className="small muted">{[s.type === 'drop' && 'Drop set', s.type === 'failure' && 'To failure', s.rpe && `RPE ${s.rpe}`].filter(Boolean).join(' · ')}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )
          })}
        </div>
      </Section>
      {w.notes && <Section title="Notes"><p className="card">{w.notes}</p></Section>}
      <div className="stack" style={{ marginTop: 24 }}>
        {fresh && <button type="button" className="btn main wide" onClick={() => go('/', true)}>Done</button>}
        {!fresh && <button type="button" className="btn main wide" onClick={() => repeatWorkout(w)}>Do this workout again</button>}
        <div className="cols2">
          <button type="button" className="btn" onClick={() => { saveRoutine(routineFrom(w)); toast('Saved to your routines.') }}>Save as routine</button>
          <button type="button" className="btn" onClick={() => editWorkout(w) || toast('Finish your current workout first.')}>Edit</button>
        </div>
        <button type="button" className="btn danger wide" style={{ background: 'none' }} onClick={() => setConfirm(true)}>Delete workout</button>
      </div>
      {confirm && <Confirm title="Delete this workout?" text="It comes out of your history, records and charts." action="Delete workout" onClose={() => setConfirm(false)} onYes={() => { deleteWorkout(w); goBack('/history') }} />}
    </main>
  )
}

export function ExercisesScreen({ route }: { route: Route }) {
  const s = useExerciseSearch((route.query.get('muscle') as Muscle) ?? '')
  const [making, setMaking] = useState(false)
  return (
    <main className="screen">
      <Top title="Exercises" back="/train"><IconButton name="plus" label="Create an exercise" className="fill" onClick={() => setMaking(true)} /></Top>
      <ExerciseFilters s={s} />
      <p className="small muted" style={{ margin: '14px 0 8px' }}>{plural(s.found.length, 'exercise')}</p>
      {s.found.length > 0 && (
        <ul className="list">
          {s.found.map((e) => (
            <li key={e.id}>
              <button type="button" className="item" onClick={() => go(`/exercise/${e.id}`)}>
                <Figure exercise={e} />
                <span className="grow"><span style={{ fontWeight: 600 }}>{e.name}</span><br /><span className="small muted">{[e.muscle, ...e.secondary].map(muscleLabel).join(', ')}</span></span>
                <Icon name="right" />
              </button>
            </li>
          ))}
        </ul>
      )}
      {making && <NewExercise name={s.q} onClose={() => setMaking(false)} onSaved={(e) => { setMaking(false); go(`/exercise/${e.id}`) }} />}
    </main>
  )
}

export function ExerciseScreen({ id }: { id: string }) {
  const custom = useStore((s) => s.customExercises)
  const workouts = useStore((s) => s.workouts)
  const profile = useStore((s) => s.profile)
  const { unit } = useStore((s) => s.settings)
  const active = useStore((s) => s.active)
  const ex = findExercise(id, custom)
  const past = useMemo(() => sessionsFor(id, workouts), [id, workouts])
  const best = useMemo(() => bestOf(past.flatMap((s) => s.exercise.sets)), [past])
  const points = useMemo(() => {
    const byDay = new Map<string, number>()
    for (const s of [...past].reverse()) {
      const b = bestOf(s.exercise.sets)
      const v = ex.kind === 'weight' ? toUnit(b.e1rm, unit) : ex.kind === 'body' ? b.reps : ex.kind === 'time' ? b.secs : b.metres / 1000
      const day = dayKey(s.workout.start)
      if (v > 0) byDay.set(day, Math.max(byDay.get(day) ?? 0, v))
    }
    return [...byDay].map(([date, value]) => ({ date, value }))
  }, [past, ex.kind, unit])
  const measure = { weight: ['Estimated one rep max', unit], body: ['Most reps in a set', 'reps'], time: ['Longest hold', 'sec'], cardio: ['Distance', 'km'] }[ex.kind]
  const others = ex.custom ? [] : alternatives(ex, profile?.kit ?? 'gym', profile?.level ?? 'some').slice(0, 4)
  const video = `https://www.youtube.com/results?search_query=${encodeURIComponent(`how to ${ex.name.replace(/[()]/g, '')} proper form`)}`

  return (
    <main className="screen">
      <Top title={ex.name} back="/exercises" />
      <p className="muted" style={{ marginBottom: 12 }}>{muscleLabel(ex.muscle)}{ex.secondary.length > 0 && `, helped by ${ex.secondary.map((m) => muscleLabel(m).toLowerCase()).join(', ')}`}</p>
      {ex.anim && <div className="card"><Figure exercise={ex} moving /></div>}
      {ex.steps.length > 0 && (
        <Section title="How to do it">
          <div className="card stack">
            <ol className="steps">{ex.steps.map((s) => <li key={s}><span>{s}</span></li>)}</ol>
            <p className="tip" style={{ background: 'var(--red-wash)', padding: '10px 12px', borderRadius: 10 }}><strong>Watch out for:</strong> {ex.mistake.charAt(0).toLowerCase() + ex.mistake.slice(1)}</p>
          </div>
        </Section>
      )}
      <a className="btn wide" style={{ marginTop: 12 }} href={video} target="_blank" rel="noreferrer"><Icon name="play" />Watch videos on YouTube</a>
      <Section title="Your progress">
        {points.length ? (
          <div className="card stack">
            <div className="cols3">
              {ex.kind === 'weight' && <><Stat label="Best weight" value={`${fmtKg(best.kg, unit)} ${unit}`} /><Stat label="Est. 1RM" value={`${fmtKg(best.e1rm, unit)} ${unit}`} /></>}
              {ex.kind === 'body' && <><Stat label="Most reps" value={String(best.reps)} />{best.kg > 0 && <Stat label="Most added" value={`${fmtKg(best.kg, unit)} ${unit}`} />}</>}
              {ex.kind === 'time' && <Stat label="Longest" value={clock(best.secs)} />}
              {ex.kind === 'cardio' && <Stat label="Furthest" value={`${trim(best.metres / 1000, 2)} km`} />}
              <Stat label="Sessions" value={String(past.length)} />
            </div>
            <h3>{measure[0]}</h3>
            <LineChart points={points} unit={measure[1]} label={measure[0]} dp={ex.kind === 'cardio' ? 2 : 1} />
          </div>
        ) : <Empty><p>Log this exercise and your progress shows up here.</p></Empty>}
      </Section>
      {past.length > 0 && (
        <Section title="Last sessions">
          <ul className="list">
            {past.slice(0, 5).map((s) => (
              <li key={s.exercise.id}>
                <button type="button" className="item" onClick={() => go(`/log/${s.workout.id}`)}>
                  <span className="grow"><span className="small muted">{dayLabel(dayKey(s.workout.start))}</span><br /><span className="tnum">{s.exercise.sets.filter(isWorking).map((x) => showSet(x, ex, unit)).join(', ')}</span></span>
                  <Icon name="right" />
                </button>
              </li>
            ))}
          </ul>
        </Section>
      )}
      {others.length > 0 && !active && (
        <Section title="Try instead">
          <ul className="list">
            {others.map((e) => (
              <li key={e.id}><button type="button" className="item" onClick={() => go(`/exercise/${e.id}`)}><Figure exercise={e} /><span className="grow" style={{ fontWeight: 600 }}>{e.name}</span><Icon name="right" /></button></li>
            ))}
          </ul>
        </Section>
      )}
    </main>
  )
}

export function RoutineRows({ exercises }: { exercises: RoutineExercise[] }) {
  const custom = useStore((s) => s.customExercises)
  return (
    <ul className="list">
      {exercises.map((e) => {
        const ex = findExercise(e.exerciseId, custom)
        return (
          <li key={e.id}>
            <button type="button" className="item" onClick={() => go(`/exercise/${ex.id}`)}>
              <Figure exercise={ex} />
              <span className="grow"><span style={{ fontWeight: 620 }}>{ex.name}</span><br /><span className="small muted">{plural(e.sets, 'set')}{e.repHi > 0 && ` of ${e.repLo === e.repHi ? e.repLo : `${e.repLo} to ${e.repHi}`}`}{e.superset && ' · superset with next'}</span></span>
              <Icon name="right" />
            </button>
          </li>
        )
      })}
    </ul>
  )
}

export function RoutineScreen({ id }: { id: string }) {
  const routines = useStore((s) => s.routines)
  const custom = useStore((s) => s.customExercises)
  const profile = useStore((s) => s.profile)
  const saved = routines.find((r) => r.id === id)
  const [draft, setDraft] = useState<Routine>(() => saved ?? { id: uid(), name: '', exercises: [] })
  const [editing, setEditing] = useState(!saved)
  const [picking, setPicking] = useState<'add' | string | null>(null)
  const [confirm, setConfirm] = useState(false)
  if (id !== 'new' && !saved && !confirm) return <main className="screen"><Top title="Routine" back="/train" /><Empty><p>This routine isn't here any more.</p></Empty></main>

  const patch = (rid: string, p: Partial<RoutineExercise>) => setDraft((d) => ({ ...d, exercises: d.exercises.map((e) => (e.id === rid ? { ...e, ...p } : e)) }))
  const move = (i: number, by: number) => setDraft((d) => {
    const xs = [...d.exercises]
    const [x] = xs.splice(i, 1)
    xs.splice(i + by, 0, x)
    return { ...d, exercises: xs }
  })

  if (!editing) {
    return (
      <main className="screen">
        <Top title={draft.name} back="/train"><button type="button" className="btn slim" onClick={() => setEditing(true)}>Edit</button></Top>
        <p className="muted">{plural(draft.exercises.length, 'exercise')}, about {routineMinutes(draft)} minutes</p>
        <button type="button" className="btn main wide" style={{ margin: '14px 0' }} onClick={() => startWorkout(draft)}><Icon name="play" />Start workout</button>
        <RoutineRows exercises={draft.exercises} />
      </main>
    )
  }

  const target = draft.exercises.find((e) => e.id === picking)
  return (
    <main className="screen">
      <Top title={saved ? 'Edit routine' : 'New routine'} back="/train">
        <button type="button" className="btn main slim" disabled={!draft.name.trim() || !draft.exercises.length} onClick={() => {
          saveRoutine({ ...draft, name: draft.name.trim() })
          toast('Routine saved.')
          saved ? setEditing(false) : go(`/routine/${draft.id}`, true)
        }}>Save</button>
      </Top>
      <Field label="Name"><input className="input" value={draft.name} placeholder="Push day" onChange={(e) => setDraft({ ...draft, name: e.target.value })} /></Field>
      <div className="stack" style={{ marginTop: 14 }}>
        {draft.exercises.map((e, i) => {
          const ex = findExercise(e.exerciseId, custom)
          const reps = ex.kind === 'weight' || ex.kind === 'body'
          return (
            <section className="card stack" key={e.id} aria-label={ex.name}>
              <div className="between">
                <h3>{ex.name}</h3>
                <div className="row" style={{ gap: 0, marginRight: -10 }}>
                  {i > 0 && <IconButton name="up" label={`Move ${ex.name} up`} onClick={() => move(i, -1)} />}
                  <IconButton name="swap" label={`Swap ${ex.name}`} onClick={() => setPicking(e.id)} />
                  <IconButton name="trash" label={`Remove ${ex.name}`} onClick={() => {
                    const old = draft
                    setDraft({ ...draft, exercises: draft.exercises.filter((x) => x.id !== e.id) })
                    toast(`${ex.name} removed.`, () => setDraft(old))
                  }} />
                </div>
              </div>
              <div className="cols3">
                <Field label="Sets"><NumInput whole value={e.sets} onChange={(n) => patch(e.id, { sets: Math.min(20, Math.max(1, n ?? 1)) })} /></Field>
                {reps && <Field label="Reps from"><NumInput whole value={e.repLo} onChange={(n) => patch(e.id, { repLo: n ?? 1, repHi: Math.max(n ?? 1, e.repHi) })} /></Field>}
                {reps && <Field label="Reps to"><NumInput whole value={e.repHi} onChange={(n) => patch(e.id, { repHi: n ?? e.repLo })} /></Field>}
                {!reps && <Field label="Rest, seconds"><NumInput whole value={e.restSec} onChange={(n) => patch(e.id, { restSec: n ?? 0 })} /></Field>}
              </div>
              {reps && (
                <div className="between">
                  <span className="small muted">Rest</span>
                  <div style={{ flex: 1, maxWidth: 300 }}>
                    <Seg label="Rest" value={e.restSec} options={[...new Set([60, 90, 120, 180, e.restSec])].sort((a, b) => a - b).map((r) => ({ id: r, label: clock(r) }))} onChange={(r) => patch(e.id, { restSec: r })} />
                  </div>
                </div>
              )}
              {i < draft.exercises.length - 1 && (
                <label className="between"><span className="small muted">Superset with the next exercise</span><input type="checkbox" className="switch" checked={!!e.superset} onChange={(x) => patch(e.id, { superset: x.target.checked })} /></label>
              )}
            </section>
          )
        })}
        <button type="button" className="btn wide" onClick={() => setPicking('add')}><Icon name="plus" />Add exercise</button>
        {saved && <button type="button" className="btn danger wide" style={{ background: 'none' }} onClick={() => setConfirm(true)}>Delete routine</button>}
      </div>
      {picking && (
        <ExercisePicker
          title={target ? 'Swap exercise' : 'Add exercise'} onClose={() => setPicking(null)}
          first={target && alternatives(findExercise(target.exerciseId, custom), profile?.kit ?? 'gym', profile?.level ?? 'some')}
          onPick={(ex) => {
            if (target) patch(target.id, { exerciseId: ex.id })
            else {
              const lifts = ex.kind === 'weight' || ex.kind === 'body'
              setDraft((d) => ({ ...d, exercises: [...d.exercises, { id: uid(), exerciseId: ex.id, sets: ex.kind === 'cardio' ? 1 : 3, repLo: lifts ? 8 : 0, repHi: lifts ? 12 : 0, restSec: ex.kind === 'cardio' ? 0 : 90 }] }))
            }
            setPicking(null)
          }}
        />
      )}
      {confirm && <Confirm title="Delete this routine?" text="Workouts you've already logged with it stay in your history." action="Delete routine" onClose={() => setConfirm(false)} onYes={() => {
        void setState((s) => ({ routines: s.routines.filter((r) => r.id !== id) }))
        go('/train', true)
      }} />}
    </main>
  )
}

export function PlanScreen() {
  const profile = useStore((s) => s.profile)
  const custom = useStore((s) => s.customExercises)
  const [plan, setPlan] = useState(() => (profile ? buildPlan(profile) : []))
  if (!profile) return <main className="screen"><Top title="Your plan" back="/train" /><Empty><p>Set your goal first, then get a plan to match.</p><button type="button" className="btn main" onClick={() => go('/start')}>Set my goal</button></Empty></main>
  return (
    <main className="screen">
      <Top title="Suggested plan" back="/train" />
      <p className="muted">{plural(profile.daysPerWeek, 'day')} a week, about {profile.sessionMin} minutes each. You can edit every workout later.</p>
      <button type="button" className="link" onClick={() => go('/start')}>Change my goal, days or equipment</button>
      <div className="stack" style={{ margin: '14px 0' }}>
        {plan.map((r) => (
          <section className="card" key={r.id}>
            <h3>{r.name}</h3>
            <p className="small muted" style={{ marginBottom: 6 }}>About {routineMinutes(r)} minutes</p>
            <ul>
              {r.exercises.map((e) => (
                <li key={e.id} className="between" style={{ minHeight: 30 }}>
                  <span className="clip">{findExercise(e.exerciseId, custom).name}</span>
                  <span className="small muted tnum" style={{ flex: 'none' }}>{e.repHi ? `${e.sets} × ${e.repLo} to ${e.repHi}` : e.sets > 1 ? plural(e.sets, 'set') : '15 min'}</span>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
      <button type="button" className="btn main wide" onClick={() => {
        void setState((s) => ({ routines: [...plan, ...s.routines.filter((r) => r.planOrder === undefined)] }))
        toast('Your plan is ready.')
        setPlan(plan)
        go('/train', true)
      }}>Use this plan</button>
      <p className="small muted" style={{ marginTop: 10 }}>This replaces your current plan. Your own routines and history stay.</p>
    </main>
  )
}
