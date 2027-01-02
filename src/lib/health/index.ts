import { workoutKcal } from '../energy'
import { latestKg } from '../nutrition'
import { Health, isNative } from '../native'
import { getState, setState } from '../store'
import type { FoodEntry, HealthDay, HealthWorkout, State, WeighIn, Workout } from '../types'
import { dayKey, fromKey } from '../util'
import type { HealthImport } from './exportZip'

/** New values win, field by field, so a partial sync never wipes what's already there. */
export function mergeDays(old: HealthDay[], fresh: HealthDay[]): HealthDay[] {
  const map = new Map(old.map((d) => [d.date, d]))
  for (const d of fresh) {
    const known = Object.fromEntries(Object.entries(d).filter(([, v]) => v !== undefined && v !== null))
    const day = { ...map.get(d.date), ...known, date: d.date }
    // A full day's energy replaces one that was read partway through.
    if (d.activeKcal !== undefined && d.energyAt === undefined) delete day.energyAt
    map.set(d.date, day)
  }
  return [...map.values()].sort((a, b) => a.date.localeCompare(b.date))
}

/** Notes when today's energy was read, because the day isn't over. */
export const stampEnergy = (days: HealthDay[], at = Date.now()): HealthDay[] =>
  days.map((d) => (d.activeKcal !== undefined && d.date === dayKey(at) ? { ...d, energyAt: at } : d))

export function mergeHealth(s: State, data: HealthImport): Partial<State> {
  const haveWeight = new Set(s.weighIns.map((w) => w.id))
  const manualDays = new Set(s.weighIns.filter((w) => w.source === 'manual').map((w) => w.date))
  const weights: WeighIn[] = data.weights
    .map((w) => ({ id: w.id, at: w.at, kg: w.kg, date: dayKey(w.at), source: 'health' as const }))
    .filter((w) => !haveWeight.has(w.id) && !manualDays.has(w.date))
  const haveWorkout = new Set(s.healthWorkouts.map((w) => w.id))
  const workouts: HealthWorkout[] = data.workouts.filter((w) => !haveWorkout.has(w.id))
  return {
    healthDays: mergeDays(s.healthDays, data.days),
    weighIns: weights.length ? [...s.weighIns, ...weights].sort((a, b) => a.at - b.at) : s.weighIns,
    healthWorkouts: workouts.length ? [...s.healthWorkouts, ...workouts].sort((a, b) => a.start - b.start) : s.healthWorkouts,
  }
}

const on = () => isNative && getState().settings.healthConnected

export async function connectHealth(): Promise<void> {
  const { available } = await Health.available()
  if (!available) throw new Error("Apple Health isn't available on this device.")
  await Health.requestAccess()
  await setState((s) => ({ settings: { ...s.settings, healthConnected: true } }))
  await syncHealth(90)
}

export async function syncHealth(days = 14): Promise<void> {
  if (!on()) return
  const data = await Health.read({ days })
  await setState((s) => ({
    ...mergeHealth(s, { ...data, days: stampEnergy(data.days) }),
    settings: { ...s.settings, healthSyncedAt: Date.now() },
  }))
}

// Saving to Health runs after the entry is safe in the app, so a failure here is logged and never loses it.
const quietly = (work: Promise<void>) => void work.catch((e) => console.warn('Apple Health did not save this entry', e))

export function healthSaveWorkout(w: Workout) {
  if (!on() || !w.end) return
  const s = getState()
  quietly(Health.saveWorkout({ id: w.id, start: w.start, end: w.end, name: w.name, kcal: workoutKcal(w, latestKg(s.weighIns) ?? 75, s.customExercises) }))
}
export function healthSaveWeight(w: WeighIn) {
  if (on()) quietly(Health.saveWeight({ id: w.id, at: w.at, kg: w.kg }))
}
export function healthSaveFood(e: FoodEntry) {
  if (!on()) return
  // An entry added to an earlier day belongs to that day, at noon.
  const at = dayKey(e.at) === e.date ? e.at : fromKey(e.date).getTime()
  quietly(Health.saveFood({ id: e.id, at, kcal: e.kcal, p: e.p, c: e.c, f: e.f, fibre: e.fibre, name: e.name }))
}
export function healthSaveWater(date: string, ml: number) {
  if (!on()) return
  if (ml <= 0) return healthRemove(`water-${date}`)
  quietly(Health.saveWater({ id: `water-${date}`, at: Math.min(fromKey(date).getTime(), Date.now()), ml }))
}
export function healthRemove(id: string) {
  if (on()) quietly(Health.remove({ id }))
}
