import { EXERCISES } from '../data/exercises'
import type { Exercise, Muscle, SetEntry, State, Unit, Workout, WorkoutExercise } from './types'
import { addDays, dayKey, toKg, toUnit, trim, uid, weekStart } from './util'

const builtIn = new Map(EXERCISES.map((e) => [e.id, e]))

export function findExercise(id: string, custom: Exercise[]): Exercise {
  return (
    builtIn.get(id) ??
    custom.find((e) => e.id === id) ?? {
      id, name: 'Deleted exercise', equipment: 'other', muscle: 'core', secondary: [], pattern: 'other',
      anim: '', rank: 99, kind: 'weight', level: 1, steps: [], mistake: '', custom: true,
    }
  )
}

/** Epley estimate. Past 12 reps it overshoots, so longer sets count as 12. */
export function oneRepMax(kg: number, reps: number): number {
  if (kg <= 0 || reps <= 0) return 0
  return reps === 1 ? kg : kg * (1 + Math.min(reps, 12) / 30)
}

export const isWorking = (s: SetEntry): boolean => s.done && s.type !== 'warmup'

export const setVolume = (s: SetEntry): number => (isWorking(s) ? (s.kg ?? 0) * (s.reps ?? 0) : 0)

export const workoutVolume = (w: Workout): number =>
  w.exercises.reduce((t, e) => t + e.sets.reduce((n, s) => n + setVolume(s), 0), 0)

export const workoutSets = (w: Workout): number =>
  w.exercises.reduce((t, e) => t + e.sets.filter(isWorking).length, 0)

export const newSet = (type: SetEntry['type'] = 'normal'): SetEntry => ({
  id: uid(), type, kg: null, reps: null, secs: null, metres: null, rpe: null, done: false,
})

export interface Session {
  workout: Workout
  exercise: WorkoutExercise
}

/** Finished sessions that included this exercise, newest first. */
export function sessionsFor(exerciseId: string, workouts: Workout[]): Session[] {
  const out: Session[] = []
  for (const workout of workouts) {
    for (const exercise of workout.exercises) {
      if (exercise.exerciseId === exerciseId && exercise.sets.some(isWorking)) out.push({ workout, exercise })
    }
  }
  return out.sort((a, b) => b.workout.start - a.workout.start)
}

export interface Best {
  e1rm: number
  kg: number
  reps: number
  secs: number
  metres: number
}

export function bestOf(sets: SetEntry[]): Best {
  const best: Best = { e1rm: 0, kg: 0, reps: 0, secs: 0, metres: 0 }
  for (const s of sets) {
    if (!isWorking(s)) continue
    best.e1rm = Math.max(best.e1rm, oneRepMax(s.kg ?? 0, s.reps ?? 0))
    if (s.reps) best.kg = Math.max(best.kg, s.kg ?? 0)
    best.reps = Math.max(best.reps, s.reps ?? 0)
    best.secs = Math.max(best.secs, s.secs ?? 0)
    best.metres = Math.max(best.metres, s.metres ?? 0)
  }
  return best
}

export interface Record_ {
  exerciseId: string
  label: string
  value: string
}

/** Records this workout set, against everything done before it. A first-ever session sets none. */
export function newRecords(w: Workout, earlier: Workout[], custom: Exercise[], unit: Unit): Record_[] {
  const out: Record_[] = []
  const ids = [...new Set(w.exercises.map((e) => e.exerciseId))]
  for (const id of ids) {
    const past = sessionsFor(id, earlier.filter((x) => x.id !== w.id && x.start < w.start))
    if (!past.length) continue
    const before = bestOf(past.flatMap((s) => s.exercise.sets))
    const now = bestOf(w.exercises.filter((e) => e.exerciseId === id).flatMap((e) => e.sets))
    const ex = findExercise(id, custom)
    const weight = (kg: number) => `${trim(toUnit(kg, unit))} ${unit}`
    if (ex.kind === 'weight') {
      if (now.kg > before.kg) out.push({ exerciseId: id, label: 'Heaviest weight', value: weight(now.kg) })
      if (now.e1rm > before.e1rm + 0.01) out.push({ exerciseId: id, label: 'Best estimated 1RM', value: weight(now.e1rm) })
    } else if (ex.kind === 'body') {
      if (now.reps > before.reps) out.push({ exerciseId: id, label: 'Most reps', value: String(now.reps) })
      if (now.kg > before.kg) out.push({ exerciseId: id, label: 'Most added weight', value: weight(now.kg) })
    } else if (ex.kind === 'time') {
      if (now.secs > before.secs) out.push({ exerciseId: id, label: 'Longest hold', value: `${now.secs} s` })
    } else if (now.metres > before.metres) {
      out.push({ exerciseId: id, label: 'Longest distance', value: `${trim(now.metres / 1000, 2)} km` })
    }
  }
  return out
}

const lowerBody = new Set<Muscle>(['quads', 'hamstrings', 'glutes', 'calves'])

/** The smallest sensible jump, in the unit the plates come in. */
export function increment(ex: Exercise, unit: Unit): number {
  const big = ex.equipment === 'barbell' && lowerBody.has(ex.muscle)
  const step = unit === 'lb' ? (big ? 10 : 5) : big ? 5 : ex.equipment === 'dumbbell' ? 2 : 2.5
  return toKg(step, unit)
}

export const roundTo = (kg: number, step: number): number => Math.round(kg / step) * step

export interface Suggestion {
  kg: number | null
  reps: number
  why: string
}

/**
 * Double progression: add reps until every working set reaches the top of the range, then add weight.
 * Two sessions in a row that miss the bottom of the range drop the weight by 10%.
 */
export function suggestNext(
  ex: Exercise, sessions: Session[], repLo: number, repHi: number, unit: Unit,
): Suggestion | null {
  if (ex.kind === 'time' || ex.kind === 'cardio' || !sessions.length) return null
  const working = (s: Session) => s.exercise.sets.filter((x) => isWorking(x) && x.type === 'normal' && x.reps)
  const last = working(sessions[0])
  if (!last.length) return null
  const top = Math.max(...last.map((s) => s.kg ?? 0))
  const atTop = last.filter((s) => (s.kg ?? 0) >= top - 0.01)
  const low = Math.min(...atTop.map((s) => s.reps ?? 0))
  const weighted = ex.kind === 'weight' || top > 0
  const step = increment(ex, unit)
  const show = (kg: number) => `${trim(toUnit(kg, unit))} ${unit}`

  if (low >= repHi) {
    // On an assisted machine the stack helps you, so harder means less of it.
    if (ex.id === 'pullup-a') {
      const kg = Math.max(0, top - step)
      return { kg, reps: repLo, why: `You hit ${repHi} reps on every set. Use less help: ${show(kg)}.` }
    }
    if (weighted) {
      const kg = top + step
      return { kg, reps: repLo, why: `You hit ${repHi} reps on every set. Go up to ${show(kg)}.` }
    }
    return { kg: null, reps: low + 1, why: `You're past ${repHi} reps. Slow each rep down or add weight.` }
  }

  const before = sessions[1] && working(sessions[1])
  const missed = (sets: SetEntry[]) => sets.length > 0 && Math.min(...sets.map((s) => s.reps ?? 0)) < repLo
  if (weighted && ex.id !== 'pullup-a' && low < repLo && before && missed(before)) {
    const kg = Math.max(step, roundTo(top * 0.9, step))
    if (kg < top) {
      return { kg, reps: repHi, why: `Two sessions under ${repLo} reps. Drop to ${show(kg)} and build back up.` }
    }
  }
  const reps = Math.min(repHi, Math.max(low + 1, repLo))
  return {
    kg: weighted ? top : null,
    reps,
    why: weighted ? `Stay at ${show(top)} and aim for ${reps} reps on every set.` : `Aim for ${reps} reps on every set.`,
  }
}

/**
 * A blast compares itself with earlier blasts, and everything else with everything else. Otherwise a light, short-rest set
 * of curls would lower the weight suggested for the next heavy day.
 */
export function likeForLike(sessions: Session[], blast: boolean): Session[] {
  const same = sessions.filter((s) => !!s.exercise.blast === blast)
  return same.length ? same : sessions
}

/** What to try in a blast. The first time, it works back from your usual weight to something you can do for more reps. */
export function suggestBlast(ex: Exercise, sessions: Session[], repLo: number, repHi: number, unit: Unit): Suggestion | null {
  const same = likeForLike(sessions, true)
  const best = same[0] && !same[0].exercise.blast && ex.kind === 'weight' && ex.id !== 'pullup-a' ? bestOf(same[0].exercise.sets).e1rm : 0
  if (!best) return suggestNext(ex, same, repLo, repHi, unit)
  const step = increment(ex, unit)
  const kg = Math.max(step, Math.floor((best / (1 + repHi / 30)) * 0.9 / step + 1e-6) * step)
  return { kg, reps: repLo, why: `Rests are short, so try ${trim(toUnit(kg, unit))} ${unit} for ${repLo} to ${repHi} reps.` }
}

export interface WarmUp {
  kg: number
  reps: number
}

export function warmUps(workKg: number, ex: Exercise, barKg: number, unit: Unit): WarmUp[] {
  const step = toKg(unit === 'lb' ? 5 : 2.5, unit)
  const floor = ex.equipment === 'barbell' ? barKg : step
  if (workKg <= floor * 1.3) return []
  const plan: [number, number][] = [[0.4, 8], [0.6, 5], [0.8, 3]]
  const out: WarmUp[] = []
  for (const [share, reps] of plan) {
    const kg = Math.max(floor, roundTo(workKg * share, step))
    if (kg < workKg && kg > (out.at(-1)?.kg ?? 0)) out.push({ kg, reps })
  }
  return out
}

export interface PlateLoad {
  /** One side of the bar, heaviest first, in the display unit. */
  side: number[]
  /** What the plates could not make up, in the display unit. */
  short: number
}

const PLATES: Record<Unit, number[]> = { kg: [25, 20, 15, 10, 5, 2.5, 1.25], lb: [45, 35, 25, 10, 5, 2.5] }

export function platesFor(total: number, bar: number, unit: Unit): PlateLoad {
  let left = (total - bar) / 2
  const side: number[] = []
  for (const p of PLATES[unit]) {
    while (left >= p - 1e-6) {
      side.push(p)
      left -= p
    }
  }
  return { side, short: Math.max(0, +(left * 2).toFixed(2)) }
}

/** A Quick Blast done on its own is an extra. One added to the end of a workout doesn't change what that workout is. */
export const isBlast = (w: Workout): boolean => !!w.exercises[0]?.blast

/** Hard sets per muscle for the week starting on this Monday. Helper muscles count as half a set. */
export function weeklySets(workouts: Workout[], custom: Exercise[], monday: string): Map<Muscle, number> {
  const end = addDays(monday, 7)
  const out = new Map<Muscle, number>()
  for (const w of workouts) {
    const day = dayKey(w.start)
    if (day < monday || day >= end) continue
    for (const we of w.exercises) {
      const ex = findExercise(we.exerciseId, custom)
      const n = we.sets.filter(isWorking).length
      if (!n || ex.kind === 'cardio') continue
      out.set(ex.muscle, (out.get(ex.muscle) ?? 0) + n)
      for (const m of ex.secondary) out.set(m, (out.get(m) ?? 0) + n / 2)
    }
  }
  return out
}

/** Weeks in a row, up to this one, with at least one workout. A quiet current week doesn't break it. */
export function weekStreak(workouts: Workout[], today = dayKey()): number {
  const weeks = new Set(workouts.map((w) => weekStart(dayKey(w.start))))
  let week = weekStart(today)
  if (!weeks.has(week)) week = addDays(week, -7)
  let n = 0
  while (weeks.has(week)) {
    n++
    week = addDays(week, -7)
  }
  return n
}

/** The next routine in the plan's rotation. */
export function nextRoutine(s: Pick<State, 'routines' | 'workouts'>) {
  const plan = s.routines.filter((r) => r.planOrder !== undefined).sort((a, b) => a.planOrder! - b.planOrder!)
  if (!plan.length) return s.routines[0] ?? null
  const last = s.workouts
    .filter((w) => plan.some((r) => r.id === w.routineId))
    .reduce<Workout | null>((a, b) => (!a || b.start > a.start ? b : a), null)
  const at = last ? plan.findIndex((r) => r.id === last.routineId) : -1
  return plan[(at + 1) % plan.length]
}

/** Rough energy cost, for workouts saved without a watch: 5 METs for lifting. */
export const estimateKcal = (ms: number, bodyKg: number): number => Math.round((ms / 3.6e6) * 5 * bodyKg)
