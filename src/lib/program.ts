import { EXERCISES } from '../data/exercises'
import type { Equipment, Exercise, Goal, Kit, Level, Pattern, Profile, Routine, RoutineExercise } from './types'
import { uid } from './util'

const KIT: Record<Kit, Equipment[]> = {
  gym: ['barbell', 'dumbbell', 'machine', 'cable', 'bodyweight', 'kettlebell', 'other'],
  rack: ['barbell', 'dumbbell', 'bodyweight'],
  dumbbells: ['dumbbell', 'bodyweight'],
  bodyweight: ['bodyweight'],
}

const LEVEL: Record<Level, number> = { new: 1, some: 2, experienced: 3 }

// Listed by priority, so shorter sessions keep the lifts that matter most.
const DAYS: Record<string, Pattern[]> = {
  'Full Body A': ['squat', 'hpush', 'hpull', 'hams', 'sidedelt', 'core', 'biceps', 'calves'],
  'Full Body B': ['hinge', 'vpush', 'vpull', 'lunge', 'chestiso', 'triceps', 'core', 'reardelt'],
  'Full Body C': ['squat', 'incline', 'hpull', 'glutes', 'sidedelt', 'biceps', 'triceps', 'core'],
  'Upper A': ['hpush', 'hpull', 'vpush', 'vpull', 'triceps', 'biceps', 'sidedelt', 'reardelt'],
  'Lower A': ['squat', 'hinge', 'quads', 'hams', 'calves', 'core', 'glutes'],
  'Upper B': ['vpull', 'incline', 'hpull', 'sidedelt', 'chestiso', 'biceps', 'triceps', 'reardelt'],
  'Lower B': ['hinge', 'lunge', 'glutes', 'hams', 'calves', 'core', 'quads'],
  Push: ['hpush', 'vpush', 'incline', 'sidedelt', 'triceps', 'chestiso', 'triceps'],
  Pull: ['vpull', 'hpull', 'reardelt', 'biceps', 'hpull', 'biceps', 'traps'],
  Legs: ['squat', 'hinge', 'lunge', 'hams', 'quads', 'calves', 'core'],
}

/** Used to round out a day when your equipment can't cover some of its movements. */
const FILL = (day: string): Pattern[] =>
  /Lower|Legs/.test(day) ? ['lunge', 'glutes', 'squat', 'core', 'calves']
    : /Full/.test(day) ? ['lunge', 'hpush', 'hpull', 'core', 'glutes']
      : ['hpush', 'incline', 'hpull', 'triceps', 'core']

const SPLIT: Record<number, string[]> = {
  1: ['Full Body A'],
  2: ['Full Body A', 'Full Body B'],
  3: ['Full Body A', 'Full Body B', 'Full Body C'],
  4: ['Upper A', 'Lower A', 'Upper B', 'Lower B'],
  5: ['Upper A', 'Lower A', 'Push', 'Pull', 'Legs'],
  6: ['Push', 'Pull', 'Legs', 'Push', 'Pull', 'Legs'],
}

const COMPOUND = new Set<Pattern>(['squat', 'hinge', 'lunge', 'hpush', 'incline', 'vpush', 'hpull', 'vpull'])

interface Dose {
  sets: number
  repLo: number
  repHi: number
  restSec: number
}

const DOSE: Record<Goal, { main: Dose; second: Dose; small: Dose }> = {
  build: {
    main: { sets: 4, repLo: 6, repHi: 10, restSec: 150 },
    second: { sets: 3, repLo: 8, repHi: 12, restSec: 120 },
    small: { sets: 3, repLo: 10, repHi: 15, restSec: 75 },
  },
  strength: {
    main: { sets: 5, repLo: 3, repHi: 5, restSec: 210 },
    second: { sets: 4, repLo: 5, repHi: 8, restSec: 150 },
    small: { sets: 3, repLo: 8, repHi: 12, restSec: 90 },
  },
  lose: {
    main: { sets: 3, repLo: 6, repHi: 10, restSec: 120 },
    second: { sets: 3, repLo: 8, repHi: 12, restSec: 90 },
    small: { sets: 3, repLo: 12, repHi: 15, restSec: 60 },
  },
  fit: {
    main: { sets: 3, repLo: 8, repHi: 12, restSec: 120 },
    second: { sets: 3, repLo: 10, repHi: 12, restSec: 90 },
    small: { sets: 2, repLo: 12, repHi: 15, restSec: 60 },
  },
}

export const GOALS: { id: Goal; label: string; blurb: string }[] = [
  { id: 'build', label: 'Build muscle', blurb: 'Moderate reps, plenty of sets, a small calorie surplus.' },
  { id: 'lose', label: 'Lose fat', blurb: 'Keep your strength while eating a little less, plus some cardio.' },
  { id: 'strength', label: 'Get stronger', blurb: 'Heavier sets, fewer reps, longer rests.' },
  { id: 'fit', label: 'Stay fit', blurb: 'Balanced lifting and cardio at a steady weight.' },
]

export const KITS: { id: Kit; label: string }[] = [
  { id: 'gym', label: 'Full gym' },
  { id: 'rack', label: 'Barbell, rack and dumbbells' },
  { id: 'dumbbells', label: 'Dumbbells and a bench' },
  { id: 'bodyweight', label: 'Bodyweight only' },
]

export const suits = (e: Exercise, kit: Kit, level: Level): boolean => KIT[kit].includes(e.equipment) && e.level <= LEVEL[level]

export function candidates(pattern: Pattern, kit: Kit, level: Level): Exercise[] {
  return EXERCISES.filter((e) => e.pattern === pattern && suits(e, kit, level)).sort((a, b) => a.rank - b.rank)
}

/** Same movement, best choices first, for when a machine is taken or a lift doesn't suit you. */
export function alternatives(ex: Exercise, kit: Kit, level: Level): Exercise[] {
  // 'other' is a mixed bag, not a movement.
  const same = ex.pattern === 'other' ? [] : candidates(ex.pattern, kit, level).filter((e) => e.id !== ex.id)
  const muscle = EXERCISES.filter(
    (e) => e.id !== ex.id && e.pattern !== ex.pattern && e.muscle === ex.muscle && e.kind !== 'cardio' && suits(e, kit, level),
  ).sort((a, b) => a.rank - b.rank)
  return [...same, ...muscle].slice(0, 8)
}

const slotsFor = (minutes: number): number =>
  minutes <= 30 ? 4 : minutes <= 45 ? 5 : minutes <= 60 ? 6 : 8

export function buildPlan(p: Pick<Profile, 'goal' | 'level' | 'daysPerWeek' | 'sessionMin' | 'kit'>): Routine[] {
  const days = SPLIT[Math.min(6, Math.max(1, p.daysPerWeek))]
  const cardio = p.goal === 'lose' || p.goal === 'fit'
  const slots = slotsFor(p.sessionMin) - (cardio && p.sessionMin > 30 ? 1 : 0)
  const used = new Map<string, number>()

  return days.map((day, i) => {
    const today = new Set<string>()
    const exercises: RoutineExercise[] = []
    const add = (ex: Exercise, dose: Dose) => {
      today.add(ex.id)
      used.set(ex.id, (used.get(ex.id) ?? 0) + 1)
      const timed = ex.kind === 'time' || ex.kind === 'cardio'
      exercises.push({
        id: uid(), exerciseId: ex.id, sets: ex.kind === 'cardio' ? 1 : dose.sets,
        repLo: timed ? 0 : dose.repLo, repHi: timed ? 0 : dose.repHi, restSec: ex.kind === 'cardio' ? 0 : dose.restSec,
      })
    }

    const wanted = [...DAYS[day], ...FILL(day), ...FILL(day)]
    for (const [at, pattern] of wanted.entries()) {
      if (exercises.length >= (at < DAYS[day].length ? slots : Math.min(slots, 5))) break
      const free = candidates(pattern, p.kit, p.level).filter((e) => !today.has(e.id))
      if (!free.length) continue
      // Timed holds can't get heavier, so outside core work they only fill in when nothing can be loaded.
      const loaded = pattern === 'core' ? [] : free.filter((e) => e.kind === 'weight')
      const options = loaded.length ? free.filter((e) => e.kind !== 'time') : free
      // Least used this week first, so repeat days bring variety. Sort is stable, so rank breaks ties.
      const pick = [...options].sort((a, b) => (used.get(a.id) ?? 0) - (used.get(b.id) ?? 0))[0]
      const dose = DOSE[p.goal]
      const compound = COMPOUND.has(pattern)
      const level = compound ? (exercises.length < 2 ? dose.main : dose.second) : dose.small
      add(pick, p.level === 'new' ? { ...level, sets: Math.min(3, level.sets), repLo: Math.max(5, level.repLo), repHi: Math.max(8, level.repHi) } : level)
    }

    if (cardio && p.sessionMin > 30) {
      const pick = EXERCISES.find((e) => e.id === (p.kit === 'gym' ? 'treadmill' : 'walk'))!
      add(pick, DOSE[p.goal].small)
    }

    const again = days.indexOf(day) !== i
    return { id: uid(), name: again ? `${day} 2` : day, exercises, planOrder: i }
  })
}

/** Lifting time plus rests, with 40 seconds a set and two minutes to set up each exercise. */
export function routineMinutes(r: { exercises: RoutineExercise[] }): number {
  const secs = r.exercises.reduce(
    (t, e) => t + (e.repHi === 0 && e.restSec === 0 ? 15 * 60 : e.sets * (40 + (e.superset ? 0 : e.restSec)) + 90),
    0,
  )
  return Math.max(5, Math.round(secs / 300) * 5)
}
