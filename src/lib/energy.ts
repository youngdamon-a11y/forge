import { everyday, resting, totalOf } from './nutrition'
import { findExercise } from './training'
import type { Exercise, HealthWorkout, State, WeighIn, Workout } from './types'
import { addDays, clamp, dayKey, fromKey, sum } from './util'

/**
 * How hard each activity is, as a multiple of resting (METs), based on the 2024 Compendium of Physical Activities.
 * Resting is counted on its own, so everything here is worked out on top of it.
 */
const LIFTING = 4.5
const BLAST = 5
const CARDIO: Record<string, number> = { run: 9, treadmill: 6, walk: 4, bike: 7, rower: 7, elliptical: 5, stairs: 9.3, swim: 6, rope: 11 }
const BY_NAME: [RegExp, number][] = [
  [/aqua|water/i, 5.3],
  [/yoga|stretch|balance|flexib|tai chi|mind|cool ?down/i, 2.5],
  [/pilates|reformer|barre|core/i, 3],
  [/spin|rpm/i, 9], [/cycl|bike/i, 7],
  [/hiit|interval|tabata|boot ?camp|circuit|sprint/i, 7.5],
  [/box|combat|martial|kick/i, 7],
  [/zumba|danc|step|aerobic/i, 6.5],
  [/run/i, 9], [/walk|hik/i, 4], [/swim/i, 6], [/row/i, 7], [/ellip/i, 5], [/stair/i, 9],
  [/pump|strength|weight|lift|tone|kettle/i, LIFTING],
]
const OTHER = 5

const net = (met: number, kg: number, ms: number) => (met - 1) * kg * (ms / 3.6e6)

const classMet = (name: string) => BY_NAME.find(([re]) => re.test(name))?.[1] ?? OTHER

function cardioKcal(ex: Exercise, secs: number, metres: number, kg: number): number {
  // Distance says more than time on foot: about 1 kcal per kg per km running, and half that walking.
  if (metres && /^(run|walk|treadmill)$/.test(ex.id)) {
    const running = secs ? (metres / secs) * 3.6 >= 8 : ex.id === 'run'
    return (running ? 1 : 0.5) * kg * (metres / 1000)
  }
  return net(CARDIO[ex.id] ?? 6, kg, secs * 1000)
}

/** Calories a workout burned on top of resting. */
export function workoutKcal(w: Workout, kg: number, custom: Exercise[]): number {
  let kcal = 0
  let cardioMs = 0
  let sets = 0
  let blasts = 0
  for (const e of w.exercises) {
    const ex = findExercise(e.exerciseId, custom)
    for (const s of e.sets) {
      if (!s.done) continue
      if (ex.muscle === 'cardio') {
        kcal += cardioKcal(ex, s.secs ?? 0, s.metres ?? 0, kg)
        cardioMs += (s.secs ?? 0) * 1000
      } else {
        sets++
        if (e.blast) blasts++
      }
    }
  }
  if (sets) {
    // A workout left open all evening, or typed in afterwards, says nothing about time. The sets do.
    const ms = clamp((w.end ?? w.start) - w.start - cardioMs, sets * 60e3, sets * 300e3)
    kcal += net(LIFTING + (BLAST - LIFTING) * (blasts / sets), kg, ms)
  }
  return Math.round(kcal)
}

export interface Effort {
  id: string
  name: string
  start: number
  end: number
  kcal: number
  /** From a watch, rather than worked out here. */
  measured: boolean
  to?: string
}

type Source = Pick<State, 'profile' | 'weighIns' | 'workouts' | 'healthWorkouts' | 'healthDays' | 'customExercises'>

export function effortsOn(s: Source, date: string, kg: number): Effort[] {
  const mine: Effort[] = s.workouts.filter((w) => w.end && dayKey(w.start) === date)
    .map((w) => ({ id: w.id, name: w.name, start: w.start, end: w.end!, kcal: workoutKcal(w, kg, s.customExercises), measured: false, to: `/log/${w.id}` }))
  const other: Effort[] = s.healthWorkouts.filter((w) => dayKey(w.start) === date)
    .map((w: HealthWorkout) => ({ id: w.id, name: w.type, start: w.start, end: w.end, kcal: Math.round(w.kcal ?? net(classMet(w.type), kg, w.end - w.start)), measured: w.kcal !== undefined }))
  // The same hour can be logged here, booked as a class and recorded by a watch. Count it once, and trust the watch.
  const kept: Effort[] = []
  for (const e of [...mine, ...other].sort((a, b) => +b.measured - +a.measured)) {
    const twin = kept.find((k) => Math.min(k.end, e.end) - Math.max(k.start, e.start) > Math.min(k.end - k.start, e.end - e.start) / 2)
    if (!twin) kept.push({ ...e })
    else if (e.to && !twin.to) Object.assign(twin, { name: e.name, to: e.to })
  }
  return kept.sort((a, b) => a.start - b.start)
}

/** Your weight on a day: the last weigh-in up to then, or the first one after. */
export function kgOn(entries: WeighIn[], date: string): number | null {
  const sorted = [...entries].sort((a, b) => a.date.localeCompare(b.date) || a.at - b.at)
  return (sorted.filter((w) => w.date <= date).at(-1) ?? sorted[0])?.kg ?? null
}

/** Hours of a day that had passed at a moment, from 0 to 24. */
function hoursInto(date: string, at: number): number {
  const day = dayKey(at)
  if (day !== date) return day < date ? 0 : 24
  const t = new Date(at)
  return t.getHours() + t.getMinutes() / 60
}

/** The share of a day's pottering about that is done by an hour. People mostly move between 7 and 11. */
const moved = (hour: number) => clamp((hour - 7) / 16, 0, 1)

export interface Burn {
  resting: number
  moving: number
  efforts: Effort[]
  exercise: number
  /** Up to now when the day is today, otherwise the whole day. */
  total: number
  /** What today comes to by midnight with no more exercise. The same as the total for a day that's over. */
  whole: number
  watch: boolean
}

/** Everything a day burned: resting, everyday movement and exercise. Null until there's a profile and a weight. */
export function dayBurn(s: Source, date: string, now = Date.now()): Burn | null {
  const kg = kgOn(s.weighIns, date)
  if (!s.profile || !kg) return null
  const hour = hoursInto(date, now)
  const rest = resting(s.profile, kg, fromKey(date).getFullYear())
  const usual = everyday(s.profile, rest)
  const efforts = effortsOn(s, date, kg).filter((e) => e.start <= now)
  const exercise = sum(efforts.map((e) => e.kcal))

  const day = s.healthDays.find((d) => d.date === date)
  const active = day?.activeKcal
  // A watch number covers the day up to when it was read. It includes exercise, and the usual estimate fills in the rest.
  const seen = active === undefined ? 0 : day!.energyAt === undefined ? hour : Math.min(hour, hoursInto(date, day!.energyAt))
  const counted = sum(efforts.filter((e) => hoursInto(date, e.start) < seen).map((e) => e.kcal))
  const moving = Math.max(0, (active ?? 0) - counted) + usual * (moved(hour) - moved(seen))

  const total = rest * (hour / 24) + moving + exercise
  return {
    resting: Math.round(rest * (hour / 24)), moving: Math.round(moving), efforts, exercise, watch: active !== undefined,
    total: Math.round(total), whole: Math.round(total + rest * (1 - hour / 24) + usual * (1 - moved(hour))),
  }
}

export interface DayEnergy {
  date: string
  eaten: number
  burned: number
}

/** The last few days, oldest first. Today is measured to now. */
export function energyDays(s: Source & Pick<State, 'foodLog'>, last: string, count = 7, now = Date.now()): DayEnergy[] {
  return Array.from({ length: count }, (_, i) => addDays(last, i - count + 1)).flatMap((date) => {
    const burn = dayBurn(s, date, now)
    return burn ? [{ date, eaten: totalOf(s.foodLog.filter((e) => e.date === date)).kcal, burned: burn.total }] : []
  })
}

/** Average of eaten minus burned over finished days with a full food log. Null with fewer than three. */
export function averageGap(days: DayEnergy[], today = dayKey()): { kcal: number; days: number } | null {
  const full = days.filter((d) => d.date < today && d.eaten >= 800)
  return full.length < 3 ? null : { kcal: Math.round(sum(full.map((d) => d.eaten - d.burned)) / full.length / 10) * 10, days: full.length }
}
