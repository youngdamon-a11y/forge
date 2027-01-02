import type { Food, FoodEntry, Goal, Macros, Profile, Targets, WeighIn } from './types'
import { addDays, clamp, dayKey, daysBetween, mean } from './util'

const ACTIVITY = { 1: 1.35, 2: 1.5, 3: 1.65, 4: 1.8 } as const

export const ACTIVITIES = [
  { id: 1, label: 'Mostly sitting', blurb: 'Desk job, little walking' },
  { id: 2, label: 'Lightly active', blurb: 'On your feet some of the day' },
  { id: 3, label: 'Active', blurb: 'Moving most of the day' },
  { id: 4, label: 'Very active', blurb: 'Physical job' },
] as const

/** What a body burns in a day at complete rest (Mifflin-St Jeor). */
export function resting(p: Profile, kg: number, year = new Date().getFullYear()): number {
  const age = clamp(year - p.birthYear, 14, 100)
  return 10 * kg + 6.25 * p.heightCm - 5 * age + (p.sex === 'male' ? 5 : -161)
}

/** Resting burn scaled by daily activity. This is an average day, so it already allows for regular training. */
export const maintenance = (p: Profile, kg: number, year?: number): number => Math.round(resting(p, kg, year) * ACTIVITY[p.activity])

/** The part of the activity scale that stands for regular training, rather than moving around day to day. */
const TRAINING = 0.15

/** Everyday movement in a day, without exercise. */
export const everyday = (p: Profile, rest: number): number => rest * (ACTIVITY[p.activity] - 1 - TRAINING)

const ADJUST: Record<Goal, number> = { build: 1.1, lose: 0.8, strength: 1.05, fit: 1 }
const PROTEIN: Record<Goal, number> = { build: 1.8, lose: 2, strength: 1.8, fit: 1.6 }

export const MIN_KCAL = { male: 1500, female: 1200 } as const

/** No calorie deficit for under-18s, or for anyone already below a healthy weight for their height. */
export const canCut = (p: Profile, kg: number, year = new Date().getFullYear()): boolean =>
  year - p.birthYear >= 18 && kg / (p.heightCm / 100) ** 2 >= 18.5

export function autoTargets(p: Profile, kg: number, burn = maintenance(p, kg)): Targets {
  const adjust = p.goal === 'lose' && !canCut(p, kg) ? 1 : ADJUST[p.goal]
  const kcal = Math.max(MIN_KCAL[p.sex], Math.round((burn * adjust) / 10) * 10)
  // Above a BMI of 27, base protein on the weight at that BMI so the target stays realistic.
  const refKg = Math.min(kg, 27 * (p.heightCm / 100) ** 2)
  const protein = Math.round((refKg * PROTEIN[p.goal]) / 5) * 5
  const fat = Math.round((kcal * 0.27) / 9 / 5) * 5
  const carbs = Math.max(0, Math.round((kcal - protein * 4 - fat * 9) / 4 / 5) * 5)
  return { kcal, p: protein, c: carbs, f: fat, fibre: Math.round((kcal / 1000) * 14), custom: false }
}

export const ZERO: Macros = { kcal: 0, p: 0, c: 0, f: 0, fibre: 0 }

export const addMacros = (a: Macros, b: Macros): Macros => ({
  kcal: a.kcal + b.kcal, p: a.p + b.p, c: a.c + b.c, f: a.f + b.f, fibre: a.fibre + b.fibre,
})

export const totalOf = (xs: Macros[]): Macros => xs.reduce(addMacros, ZERO)

export function portion(food: Food, grams: number): Macros {
  const k = grams / 100
  const r = (n: number) => Math.round(n * k * 10) / 10
  const m = food.per100
  return { kcal: Math.round(m.kcal * k), p: r(m.p), c: r(m.c), f: r(m.f), fibre: r(m.fibre) }
}

export interface TrendPoint {
  date: string
  kg: number
  trend: number
}

/** One point per weighed day, with a smoothed trend that ignores day-to-day water swings. */
export function weightTrend(entries: WeighIn[]): TrendPoint[] {
  const byDay = new Map<string, WeighIn>()
  for (const w of entries) {
    const held = byDay.get(w.date)
    if (!held || w.at >= held.at) byDay.set(w.date, w)
  }
  const days = [...byDay.values()].sort((a, b) => a.date.localeCompare(b.date))
  let trend = 0
  return days.map((w, i) => {
    const gap = i ? daysBetween(days[i - 1].date, w.date) : 0
    trend = i ? trend + (w.kg - trend) * (1 - 0.9 ** gap) : w.kg
    return { date: w.date, kg: w.kg, trend }
  })
}

export const latestKg = (entries: WeighIn[]): number | null =>
  entries.length ? entries.reduce((a, b) => (b.at > a.at ? b : a)).kg : null

/** Kilograms a week, from a straight line through the last `days` of weigh-ins. */
export function weeklyChange(entries: WeighIn[], days = 28, today = dayKey()): number | null {
  const pts = weightTrend(entries).filter((p) => daysBetween(p.date, today) < days)
  if (pts.length < 4 || daysBetween(pts[0].date, pts.at(-1)!.date) < 10) return null
  const xs = pts.map((p) => daysBetween(pts[0].date, p.date))
  const mx = mean(xs)
  const my = mean(pts.map((p) => p.kg))
  const top = pts.reduce((t, p, i) => t + (xs[i] - mx) * (p.kg - my), 0)
  const bottom = xs.reduce((t, x) => t + (x - mx) ** 2, 0)
  return bottom ? (top / bottom) * 7 : null
}

export interface MeasuredBurn {
  kcal: number
  loggedDays: number
}

/** Real maintenance, worked out from what you ate and how your weight moved over four weeks. */
export function measuredBurn(log: FoodEntry[], weighIns: WeighIn[], today = dayKey()): MeasuredBurn | null {
  const from = addDays(today, -28)
  const days = new Map<string, number>()
  for (const e of log) if (e.date >= from && e.date < today) days.set(e.date, (days.get(e.date) ?? 0) + e.kcal)
  const full = [...days.values()].filter((k) => k >= 800)
  const change = weeklyChange(weighIns, 28, today)
  if (full.length < 14 || change === null) return null
  const kcal = Math.round((mean(full) - (change / 7) * 7700) / 10) * 10
  return kcal > 1000 && kcal < 6000 ? { kcal, loggedDays: full.length } : null
}

export interface Pick {
  food: Food
  grams: number
  label: string
  macros: Macros
}

/** Foods whose usual serving fits the calories left, best protein match first. */
export function fitsWhatsLeft(foods: Food[], left: Macros, count = 4): Pick[] {
  if (left.kcal < 60) return []
  const needP = Math.max(0, left.p)
  return foods
    .flatMap((food) => {
      const s = food.servings[0]
      if (!s) return []
      const macros = portion(food, s.g)
      if (macros.kcal > left.kcal || macros.kcal < 40 || macros.f > Math.max(5, left.f)) return []
      const protein = needP > 10 ? Math.min(macros.p, needP) / needP : 0
      const density = (macros.p * 4) / macros.kcal
      const over = Math.max(0, macros.c - Math.max(0, left.c)) / 50
      return [{ food, grams: s.g, label: s.label, macros, score: protein * 2 + density * (needP > 10 ? 1 : 0) + macros.fibre / 20 - over }]
    })
    .sort((a, b) => b.score - a.score)
    .slice(0, count)
}
