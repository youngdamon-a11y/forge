import { healthRemove, healthSaveWorkout } from './health'
import { go } from './router'
import { getState, setState } from './store'
import { stopRest } from './timer'
import { findExercise, isWorking, newSet, sessionsFor } from './training'
import type { Exercise, Routine, SetEntry, Workout, WorkoutExercise } from './types'
import { uid } from './util'

export function makeLift(ex: Exercise, o: { sets?: number; repLo?: number; repHi?: number; restSec?: number; superset?: boolean; blast?: boolean } = {}): WorkoutExercise {
  const { workouts, settings } = getState()
  const last = sessionsFor(ex.id, workouts)[0]?.exercise
  const count = o.sets ?? (ex.kind === 'cardio' ? 1 : last?.sets.filter((s) => s.type !== 'warmup').length ?? 3)
  return {
    id: uid(),
    exerciseId: ex.id,
    notes: last?.notes ?? '',
    restSec: o.restSec ?? last?.restSec ?? (ex.kind === 'cardio' ? 0 : settings.restSec),
    repLo: o.repLo ?? last?.repLo ?? 8,
    repHi: o.repHi ?? last?.repHi ?? 12,
    superset: o.superset,
    ...(o.blast && { blast: true }),
    sets: Array.from({ length: Math.max(1, count) }, () => newSet()),
  }
}

export function startWorkout(routine?: Routine) {
  const { customExercises, active } = getState()
  if (active) return go('/workout')
  const hour = new Date().getHours()
  const w: Workout = {
    id: uid(),
    name: routine?.name ?? `${hour < 12 ? 'Morning' : hour < 17 ? 'Afternoon' : 'Evening'} workout`,
    routineId: routine?.id,
    start: Date.now(),
    end: null,
    exercises: (routine?.exercises ?? []).map((r) => makeLift(findExercise(r.exerciseId, customExercises), r)),
    notes: '',
  }
  void setState({ active: w })
  go('/workout')
}

/** Starts a blast on its own, or adds it to the end of the workout in progress. */
export function startBlast(blast: Routine) {
  if (!getState().active) return startWorkout(blast)
  updateActive((w) => ({ ...w, exercises: [...w.exercises, ...blast.exercises.map((r) => makeLift(findExercise(r.exerciseId, []), r))] }))
  go('/workout')
}

/** Starts a fresh session with the same exercises as an old one. */
export function repeatWorkout(old: Workout) {
  startWorkout({
    id: old.routineId ?? '',
    name: old.name,
    exercises: old.exercises.map((e) => ({
      id: uid(), exerciseId: e.exerciseId, sets: e.sets.filter((s) => s.type !== 'warmup').length || 1,
      repLo: e.repLo, repHi: e.repHi, restSec: e.restSec, superset: e.superset, blast: e.blast,
    })),
  })
}

export const editWorkout = (w: Workout) => {
  if (getState().active) return false
  void setState({ active: structuredClone(w) })
  go('/workout')
  return true
}

export function updateActive(fn: (w: Workout) => Workout) {
  void setState((s) => (s.active ? { active: fn(s.active) } : {}))
}

export const updateLift = (id: string, fn: (e: WorkoutExercise) => WorkoutExercise) =>
  updateActive((w) => ({ ...w, exercises: w.exercises.map((e) => (e.id === id ? fn(e) : e)) }))

export const updateSet = (liftId: string, setId: string, patch: Partial<SetEntry>) =>
  updateLift(liftId, (e) => ({ ...e, sets: e.sets.map((s) => (s.id === setId ? { ...s, ...patch } : s)) }))

export const doneSets = (w: Workout): number => w.exercises.reduce((n, e) => n + e.sets.filter((s) => s.done).length, 0)

/** Keeps ticked sets only. Returns the saved workout, or null when nothing was ticked. */
export function finishWorkout(name: string, notes: string): Workout | null {
  const { active, workouts } = getState()
  if (!active) return null
  const exercises = active.exercises
    .map((e) => ({ ...e, sets: e.sets.filter((s) => s.done) }))
    .filter((e) => e.sets.length)
  if (!exercises.length) return null
  const editing = active.end !== null
  const saved: Workout = { ...active, name: name.trim() || active.name, notes, exercises, end: active.end ?? Date.now() }
  void setState({
    active: null,
    workouts: [...workouts.filter((w) => w.id !== saved.id), saved].sort((a, b) => a.start - b.start),
  })
  stopRest()
  if (!editing) healthSaveWorkout(saved)
  return saved
}

export function discardWorkout() {
  void setState({ active: null })
  stopRest()
}

export function deleteWorkout(w: Workout) {
  void setState((s) => ({ workouts: s.workouts.filter((x) => x.id !== w.id) }))
  healthRemove(w.id)
}

export function routineFrom(w: Workout): Routine {
  return {
    id: uid(),
    name: w.name,
    exercises: w.exercises.map((e) => ({
      id: uid(), exerciseId: e.exerciseId, sets: e.sets.filter(isWorking).length || 1,
      repLo: e.repLo, repHi: e.repHi, restSec: e.restSec, superset: e.superset, blast: e.blast,
    })),
  }
}

export function saveRoutine(r: Routine) {
  void setState((s) => ({
    routines: s.routines.some((x) => x.id === r.id) ? s.routines.map((x) => (x.id === r.id ? r : x)) : [...s.routines, r],
  }))
}
