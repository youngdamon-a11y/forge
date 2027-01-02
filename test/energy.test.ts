import { describe, expect, it } from 'vitest'
import { averageGap, dayBurn, effortsOn, energyDays, kgOn, workoutKcal } from '../src/lib/energy'
import { mergeDays, stampEnergy } from '../src/lib/health'
import { maintenance } from '../src/lib/nutrition'
import { emptyState } from '../src/lib/store'
import type { FoodEntry, HealthWorkout, Profile, State, Workout, WorkoutExercise } from '../src/lib/types'

const DAY = '2026-06-10'
const at = (h: number, m = 0, day = 10) => new Date(2026, 5, day, h, m).getTime()
const NEXT = at(9, 0, 12)
const profile: Profile = { name: '', sex: 'male', birthYear: 1990, heightCm: 180, goal: 'fit', level: 'some', daysPerWeek: 4, sessionMin: 60, kit: 'gym', activity: 2, goalKg: null }
const REST = 800 + 1125 - 180 + 5

const lift = (sets: number, over: Partial<WorkoutExercise> = {}): WorkoutExercise => ({
  id: 'e', exerciseId: 'bench-bb', notes: '', restSec: 120, repLo: 6, repHi: 10,
  sets: Array.from({ length: sets }, (_, i) => ({ id: String(i), type: 'normal', kg: 60, reps: 8, secs: null, metres: null, rpe: null, done: true })), ...over,
})
const cardio = (exerciseId: string, secs: number | null, metres: number | null): WorkoutExercise => ({
  ...lift(1), exerciseId, sets: [{ id: 'c', type: 'normal', kg: null, reps: null, secs, metres, rpe: null, done: true }],
})
const workout = (exercises: WorkoutExercise[], from = at(18), to = at(19), id = 'w'): Workout => ({ id, name: 'Upper A', start: from, end: to, exercises, notes: '' })
const state = (over: Partial<State> = {}): State => ({
  ...emptyState(), profile, weighIns: [{ id: 'k', date: '2026-06-01', at: at(7, 0, 1), kg: 80, source: 'manual' }], ...over,
})
const spin = (over: Partial<HealthWorkout> = {}): HealthWorkout => ({ id: 'hk:1', start: at(18), end: at(19), type: 'Cycling', ...over })

describe('calories burned', () => {
  it('knows nothing without a profile or a weight', () => {
    expect(dayBurn(state({ profile: null }), DAY, NEXT)).toBeNull()
    expect(dayBurn(state({ weighIns: [] }), DAY, NEXT)).toBeNull()
  })
  it('adds resting to everyday movement', () => {
    const b = dayBurn(state(), DAY, NEXT)!
    expect(b.resting).toBe(REST)
    expect(b.moving).toBe(Math.round(REST * 0.35))
    expect(b.total).toBe(Math.round(REST * 1.35))
    expect(b.whole).toBe(b.total)
  })
  it('comes to about the same as the average day behind the food target, over a normal training week', () => {
    const w = state({ workouts: [workout([lift(18)])] })
    const week = 3 * dayBurn(state(), DAY, NEXT)!.total + 4 * dayBurn(w, DAY, NEXT)!.total
    expect(Math.abs(week / 7 - maintenance(profile, 80, 2026))).toBeLessThan(120)
  })
  it('counts up through the day and looks ahead to midnight', () => {
    const noon = dayBurn(state(), DAY, at(12))!
    expect(noon.resting).toBe(Math.round(REST / 2))
    expect(noon.total).toBeLessThan(noon.whole)
    expect(noon.whole).toBe(dayBurn(state(), DAY, NEXT)!.total)
    expect(dayBurn(state(), DAY, at(0))!.total).toBe(0)
  })
  it('uses the weight from that day', () => {
    const s = state({ weighIns: [{ id: 'a', date: '2026-06-05', at: at(7, 0, 5), kg: 90, source: 'manual' }, { id: 'b', date: '2026-06-11', at: at(7, 0, 11), kg: 70, source: 'manual' }] })
    expect([kgOn(s.weighIns, DAY), kgOn(s.weighIns, '2026-06-01'), kgOn(s.weighIns, '2026-07-01')]).toEqual([90, 90, 70])
  })
})

describe('calories from exercise', () => {
  it('works out an hour of lifting on top of resting', () => expect(workoutKcal(workout([lift(20)]), 80, [])).toBe(280))
  it('ignores sets that were not done', () => {
    const e = lift(3)
    e.sets.forEach((s) => { s.done = false })
    expect(workoutKcal(workout([e]), 80, [])).toBe(0)
  })
  it('does not believe a workout that was left open', () => {
    expect(workoutKcal(workout([lift(12)], at(8), at(20)), 80, [])).toBe(workoutKcal(workout([lift(12)], at(8), at(9)), 80, []))
    expect(workoutKcal(workout([lift(12)], at(8), at(8)), 80, [])).toBeGreaterThan(50)
  })
  it('goes by distance on foot, and by time for other cardio', () => {
    expect(workoutKcal(workout([cardio('run', 1800, 5000)]), 80, [])).toBe(400)
    expect(workoutKcal(workout([cardio('treadmill', 3600, 5000)]), 80, [])).toBe(200)
    expect(workoutKcal(workout([cardio('run', null, 5000)]), 80, [])).toBe(400)
    expect(workoutKcal(workout([cardio('rower', 1800, null)]), 80, [])).toBe(240)
  })
  it('does not count the same minutes as lifting and cardio', () => {
    const both = workoutKcal(workout([lift(15), cardio('rower', 1800, null)]), 80, [])
    expect(both).toBe(240 + 140)
  })
  it('estimates a class from its name', () => {
    const kcal = (type: string) => effortsOn(state({ healthWorkouts: [spin({ type })] }), DAY, 80)[0].kcal
    expect(kcal('Spin')).toBeGreaterThan(kcal('Body Pump'))
    expect(kcal('Body Pump')).toBeGreaterThan(kcal('Yoga'))
    expect(kcal('Body Balance')).toBe(kcal('Yoga'))
    expect(kcal('Aqua Aerobics')).toBeLessThan(kcal('Aerobics'))
  })
  it('counts one session once, and trusts the watch', () => {
    const s = state({ workouts: [workout([lift(20)])], healthWorkouts: [spin({ start: at(18, 5), end: at(18, 55), type: 'Traditional Strength Training', kcal: 333 })] })
    expect(effortsOn(s, DAY, 80)).toMatchObject([{ name: 'Upper A', kcal: 333, measured: true, to: '/log/w' }])
    s.healthWorkouts = [spin({ start: at(7), end: at(8), kcal: 500 })]
    expect(effortsOn(s, DAY, 80).map((e) => e.kcal)).toEqual([500, 280])
  })
})

describe('Apple Watch numbers', () => {
  const day = (activeKcal: number, energyAt?: number) => [{ date: DAY, activeKcal, energyAt }]
  it('take the place of the estimate, with exercise already inside', () => {
    const b = dayBurn(state({ healthDays: day(900), workouts: [workout([lift(20)])] }), DAY, NEXT)!
    expect(b).toMatchObject({ resting: REST, moving: 620, exercise: 280, total: REST + 900, watch: true })
  })
  it('never lose a workout the watch missed', () => {
    const b = dayBurn(state({ healthDays: day(100), workouts: [workout([lift(20)])] }), DAY, NEXT)!
    expect(b).toMatchObject({ moving: 0, exercise: 280, total: REST + 280 })
  })
  it('read at lunch still count the evening', () => {
    const b = dayBurn(state({ healthDays: day(300, at(13)), workouts: [workout([lift(20)])] }), DAY, NEXT)!
    expect(b.exercise).toBe(280)
    expect(b.moving).toBe(Math.round(300 + REST * 0.35 * (10 / 16)))
  })
  it('remember when today was read, and forget it once the full day comes in', () => {
    const noon = stampEnergy([{ date: DAY, activeKcal: 300 }, { date: '2026-06-09', activeKcal: 500 }, { date: DAY, steps: 5 }], at(12))
    expect(noon.map((d) => d.energyAt)).toEqual([at(12), undefined, undefined])
    const half = mergeDays([], [noon[0]])
    expect(mergeDays(half, [{ date: DAY, steps: 9000 }])[0]).toMatchObject({ activeKcal: 300, energyAt: at(12), steps: 9000 })
    expect(mergeDays(half, [{ date: DAY, activeKcal: 700 }])).toEqual([{ date: DAY, activeKcal: 700 }])
  })
})

describe('eaten against burned', () => {
  const food = (date: string, kcal: number) => ({ id: date, date, kcal, p: 0, c: 0, f: 0, fibre: 0, meal: 'lunch', name: '', at: 0 }) as FoodEntry
  it('averages finished days with a full food log only', () => {
    const s = state({ foodLog: [food('2026-06-07', 2000), food('2026-06-08', 2000), food('2026-06-09', 2000), food('2026-06-10', 300), food('2026-06-12', 2500)] })
    const days = energyDays(s, '2026-06-12', 7, NEXT)
    expect(days.map((d) => d.date)).toEqual(['2026-06-06', '2026-06-07', '2026-06-08', '2026-06-09', '2026-06-10', '2026-06-11', '2026-06-12'])
    expect(averageGap(days, '2026-06-12')).toEqual({ kcal: -360, days: 3 })
    expect(averageGap(days.slice(0, 3), '2026-06-12')).toBeNull()
  })
})
