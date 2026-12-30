import { deflateRawSync } from 'node:zlib'
import { describe, expect, it } from 'vitest'
import { EXERCISES } from '../src/data/exercises'
import { FOODS } from '../src/data/foods'
import { poseAt } from '../src/components/Figure'
import { ANIMS } from '../src/data/poses'
import { backupDue } from '../src/lib/backup'
import { AREAS, blastFor, buildBlast, LENGTHS, nextMix } from '../src/lib/blast'
import { importHevy, parseCsv, parseHevyDate, workoutsCsv } from '../src/lib/csv'
import { mergeDays, mergeHealth } from '../src/lib/health'
import { importHealthExport, unionMs } from '../src/lib/health/exportZip'
import { parseShortcut } from '../src/lib/health/shortcut'
import { autoTargets, fitsWhatsLeft, maintenance, measuredBurn, portion, weeklyChange, weightTrend } from '../src/lib/nutrition'
import { toFood } from '../src/lib/off'
import { insights } from '../src/lib/insights'
import { alternatives, buildPlan, candidates, routineMinutes, suits } from '../src/lib/program'
import { emptyState } from '../src/lib/store'
import { findExercise, isBlast, likeForLike, newRecords, newSet, nextRoutine, oneRepMax, platesFor, sessionsFor, suggestBlast, suggestNext, warmUps, weeklySets, weekStreak } from '../src/lib/training'
import type { FoodEntry, Goal, Kit, Level, Muscle, Profile, SetEntry, WeighIn, Workout } from '../src/lib/types'
import { addDays, dayKey, daysBetween, fromKey, parseClock, parseNum, toKg, toUnit, weekStart } from '../src/lib/util'

const set = (kg: number | null, reps: number, extra: Partial<SetEntry> = {}): SetEntry => ({ ...newSet(), kg, reps, done: true, ...extra })
const workout = (day: string, exerciseId: string, sets: SetEntry[], id = day + exerciseId): Workout => ({
  id, name: 'W', start: fromKey(day).getTime(), end: fromKey(day).getTime() + 36e5, notes: '',
  exercises: [{ id: 'e' + id, exerciseId, notes: '', restSec: 90, repLo: 8, repHi: 12, sets }],
})
const bench = findExercise('bench-bb', [])
const weigh = (date: string, kg: number): WeighIn => ({ id: date, date, at: fromKey(date).getTime(), kg, source: 'manual' })
const profile: Profile = { name: '', sex: 'male', birthYear: 1990, heightCm: 180, goal: 'build', level: 'some', daysPerWeek: 4, sessionMin: 60, kit: 'gym', activity: 2, goalKg: null }

describe('library', () => {
  it('has complete, unique exercises that all have a demo', () => {
    expect(new Set(EXERCISES.map((e) => e.id)).size).toBe(EXERCISES.length)
    expect(new Set(EXERCISES.map((e) => e.name)).size).toBe(EXERCISES.length)
    for (const e of EXERCISES) {
      expect(ANIMS[e.anim], e.id).toBeDefined()
      expect(e.steps.length, e.id).toBeGreaterThan(0)
      expect(e.mistake, e.id).toBeTruthy()
      expect(Number.isFinite(e.rank) && e.level >= 1 && e.level <= 3, e.id).toBe(true)
      expect(['weight', 'body', 'time', 'cardio'], e.id).toContain(e.kind)
    }
  })
  it('has foods whose calories roughly match their macros', () => {
    expect(new Set(FOODS.map((f) => f.id)).size).toBe(FOODS.length)
    for (const f of FOODS) {
      expect(Object.values(f.per100).every(Number.isFinite), f.name).toBe(true)
      expect(f.servings.every((s) => s.g > 0 && s.label), f.name).toBe(true)
      if (/beer|wine|spirit/i.test(f.name)) continue // alcohol carries its own calories
      const est = f.per100.p * 4 + f.per100.c * 4 + f.per100.f * 9
      expect(Math.abs(est - f.per100.kcal), `${f.name}: ${est} vs ${f.per100.kcal}`).toBeLessThan(Math.max(30, f.per100.kcal * 0.25))
    }
  })
})

describe('dates and numbers', () => {
  it('adds days across clock changes and years', () => {
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01')
    expect(addDays('2026-03-28', 2)).toBe('2026-03-30')
    expect(daysBetween('2026-03-01', '2026-04-01')).toBe(31)
    expect(weekStart('2026-12-27')).toBe('2026-12-21')
    expect(weekStart('2026-12-21')).toBe('2026-12-21')
  })
  it('reads typed numbers and times', () => {
    expect(parseNum('82,5')).toBe(82.5)
    expect(parseNum('')).toBeNull()
    expect(parseNum('.')).toBeNull()
    expect(parseClock('1:30')).toBe(90)
    expect(parseClock('45')).toBe(45)
    expect(toUnit(toKg(225, 'lb'), 'lb')).toBeCloseTo(225)
  })
})

describe('training', () => {
  it('estimates a one rep max', () => {
    expect(oneRepMax(100, 1)).toBe(100)
    expect(oneRepMax(100, 6)).toBeCloseTo(120)
    expect(oneRepMax(50, 30)).toBeCloseTo(oneRepMax(50, 12))
  })
  it('adds weight once every set reaches the top of the range', () => {
    const w = [workout('2026-01-05', 'bench-bb', [set(60, 12), set(60, 12), set(60, 12)])]
    expect(suggestNext(bench, sessionsFor('bench-bb', w), 8, 12, 'kg')).toMatchObject({ kg: 62.5, reps: 8 })
  })
  it('asks for one more rep in the middle of the range', () => {
    const w = [workout('2026-01-05', 'bench-bb', [set(60, 10), set(60, 9)])]
    expect(suggestNext(bench, sessionsFor('bench-bb', w), 8, 12, 'kg')).toMatchObject({ kg: 60, reps: 10 })
  })
  it('backs off after two sessions under the range', () => {
    const w = [workout('2026-01-05', 'bench-bb', [set(80, 6)]), workout('2026-01-08', 'bench-bb', [set(80, 6)])]
    expect(suggestNext(bench, sessionsFor('bench-bb', w), 8, 12, 'kg')).toMatchObject({ kg: 72.5 })
  })
  it('takes help away on the assisted pull up', () => {
    const w = [workout('2026-01-05', 'pullup-a', [set(30, 12)])]
    expect(suggestNext(findExercise('pullup-a', []), sessionsFor('pullup-a', w), 8, 12, 'kg')).toMatchObject({ kg: 27.5 })
  })
  it('ignores warm-ups and unticked sets', () => {
    const w = [workout('2026-01-05', 'bench-bb', [set(20, 12, { type: 'warmup' }), set(100, 12, { done: false }), set(60, 9)])]
    expect(suggestNext(bench, sessionsFor('bench-bb', w), 8, 12, 'kg')).toMatchObject({ kg: 60, reps: 10 })
  })
  it('finds records, but not on a first session', () => {
    const a = workout('2026-01-05', 'bench-bb', [set(60, 8)])
    const b = workout('2026-01-08', 'bench-bb', [set(65, 8)])
    expect(newRecords(a, [a], [], 'kg')).toEqual([])
    expect(newRecords(b, [a, b], [], 'kg').map((r) => r.label)).toEqual(['Heaviest weight', 'Best estimated 1RM'])
  })
  it('loads plates', () => {
    expect(platesFor(100, 20, 'kg')).toEqual({ side: [25, 15], short: 0 })
    expect(platesFor(61, 20, 'kg')).toEqual({ side: [20], short: 1 })
    expect(platesFor(225, 45, 'lb')).toEqual({ side: [45, 45], short: 0 })
    expect(platesFor(10, 20, 'kg').side).toEqual([])
  })
  it('builds rising warm-ups below the working weight', () => {
    const w = warmUps(100, bench, 20, 'kg')
    expect(w.map((x) => x.kg)).toEqual([40, 60, 80])
    expect(warmUps(22.5, bench, 20, 'kg')).toEqual([])
  })
  it('counts weekly sets, with helpers at half', () => {
    const m = weeklySets([workout('2026-01-05', 'bench-bb', [set(60, 8), set(60, 8)])], [], '2026-01-05')
    expect(m.get('chest')).toBe(2)
    expect(m.get('triceps')).toBe(1)
  })
  it('keeps a streak alive through a quiet current week', () => {
    const ws = ['2026-01-05', '2026-01-12'].map((d) => workout(d, 'bench-bb', [set(60, 8)]))
    expect(weekStreak(ws, '2026-01-20')).toBe(2)
    expect(weekStreak(ws, '2026-01-27')).toBe(0)
  })
})

describe('plans', () => {
  const goals: Goal[] = ['build', 'lose', 'strength', 'fit']
  const kits: Kit[] = ['gym', 'rack', 'dumbbells', 'bodyweight']
  const levels: Level[] = ['new', 'some', 'experienced']
  it('makes a usable plan for every answer', () => {
    for (const goal of goals) for (const kit of kits) for (const level of levels) for (const daysPerWeek of [2, 3, 4, 5, 6]) for (const sessionMin of [30, 60, 90]) {
      const plan = buildPlan({ goal, kit, level, daysPerWeek, sessionMin })
      const tag = `${goal} ${kit} ${level} ${daysPerWeek} ${sessionMin}`
      expect(plan.length, tag).toBe(daysPerWeek)
      for (const r of plan) {
        expect(r.exercises.length, `${tag} ${r.name}`).toBeGreaterThanOrEqual(3)
        expect(new Set(r.exercises.map((e) => e.exerciseId)).size, tag).toBe(r.exercises.length)
      }
    }
  })
  it('only suggests kit you have', () => {
    for (const e of candidates('hpush', 'dumbbells', 'experienced')) expect(['dumbbell', 'bodyweight']).toContain(e.equipment)
    expect(alternatives(bench, 'bodyweight', 'new').every((e) => e.equipment === 'bodyweight')).toBe(true)
    expect(alternatives(findExercise('curl-towel', []), 'gym', 'some').every((e) => e.muscle === 'biceps')).toBe(true)
  })
  it('rotates through the plan', () => {
    const plan = buildPlan({ goal: 'build', kit: 'gym', level: 'some', daysPerWeek: 3, sessionMin: 60 })
    expect(nextRoutine({ routines: plan, workouts: [] })!.id).toBe(plan[0].id)
    const w = { ...workout('2026-01-05', 'bench-bb', [set(1, 1)]), routineId: plan[2].id }
    expect(nextRoutine({ routines: plan, workouts: [w] })!.id).toBe(plan[0].id)
  })
})

describe('quick blasts', () => {
  const kits: Kit[] = ['gym', 'rack', 'dumbbells', 'bodyweight']
  const levels: Level[] = ['new', 'some', 'experienced']
  const blastOf = (w: Workout): Workout => ({ ...w, name: 'Biceps Blast', exercises: w.exercises.map((e) => ({ ...e, blast: true })) })

  it('makes a sensible blast for every area, length, kit and level', () => {
    for (const area of AREAS) for (const minutes of LENGTHS) for (const kit of kits) for (const level of levels) for (let mix = 0; mix < 7; mix++) {
      const want = { minutes, kit, level, mix }
      const b = buildBlast(area, want)
      const tag = `${area.id} ${JSON.stringify(want)}`
      const ids = b.exercises.map((e) => e.exerciseId)
      expect(ids.length, tag).toBeGreaterThanOrEqual(area.id === 'calves' && kit !== 'gym' ? 1 : 2)
      expect(new Set(ids).size, tag).toBe(ids.length)
      expect(ids.every((x) => suits(findExercise(x, []), kit, level)), tag).toBe(true)
      expect(b.exercises.every((e) => e.blast && e.sets >= 1 && e.sets <= 5), tag).toBe(true)
      expect(routineMinutes(b), tag).toBeLessThanOrEqual(minutes + 5)
      if (kit === 'gym') expect(Math.abs(routineMinutes(b) - minutes), tag).toBeLessThanOrEqual(5)
    }
  })
  it('works the area it says', () => {
    const covers: Record<string, Muscle[]> = { arms: ['biceps', 'triceps'], abs: ['core'], legs: ['quads', 'hamstrings', 'glutes', 'calves'] }
    for (const area of AREAS) for (const id of [area.pic, ...area.groups.flat(), ...area.bare]) {
      const ex = findExercise(id, [])
      expect(ex.name, id).not.toBe('Deleted exercise')
      expect([ex.muscle, ...ex.secondary].some((m) => (covers[area.id] ?? [area.id]).includes(m)), `${area.id} ${id}`).toBe(true)
    }
    for (const e of EXERCISES) expect(AREAS.some((a) => a.id === blastFor(e.muscle)), e.id).toBe(true)
  })
  it('mixes it up, and says when there is nothing else', () => {
    const chest = AREAS.find((a) => a.id === 'chest')!
    const want = { minutes: 20 as const, kit: 'gym' as const, level: 'some' as const, mix: 0 }
    const next = nextMix(chest, want)!
    expect(buildBlast(chest, { ...want, mix: next }).exercises.map((e) => e.exerciseId)).not.toEqual(buildBlast(chest, want).exercises.map((e) => e.exerciseId))
    expect(nextMix(AREAS.find((a) => a.id === 'calves')!, { ...want, kit: 'dumbbells' })).toBeNull()
  })
  it('keeps light blast weights away from your main lifts', () => {
    const heavy = workout('2026-01-05', 'curl-bb', [set(40, 8), set(40, 8)])
    const light = blastOf(workout('2026-01-07', 'curl-bb', [set(25, 15), set(25, 15)]))
    const curl = findExercise('curl-bb', [])
    const all = sessionsFor('curl-bb', [heavy, light])
    expect(suggestNext(curl, likeForLike(all, false), 8, 12, 'kg')!.kg).toBe(40)
    // 40 kg for 8 is about 50.7 kg for one, which is 33.8 for 15, less a tenth for the short rests.
    expect(suggestBlast(curl, sessionsFor('curl-bb', [heavy]), 12, 15, 'kg')).toMatchObject({ kg: 30, reps: 12 })
    expect(suggestBlast(curl, all, 12, 15, 'kg')).toMatchObject({ kg: 27.5, reps: 12 })
    expect(suggestBlast(curl, [], 12, 15, 'kg')).toBeNull()
  })
  it('is an extra, unless it was added to a workout', () => {
    const main = workout('2026-01-05', 'bench-bb', [set(60, 8)])
    const blast = blastOf(workout('2026-01-05', 'curl-db', [set(10, 12)]))
    expect(isBlast(main)).toBe(false)
    expect(isBlast(blast)).toBe(true)
    expect(isBlast({ ...main, exercises: [...main.exercises, ...blast.exercises] })).toBe(false)
    expect(isBlast({ ...main, exercises: [] })).toBe(false)
    const plan = buildPlan({ goal: 'build', kit: 'gym', level: 'some', daysPerWeek: 3, sessionMin: 60 })
    expect(nextRoutine({ routines: plan, workouts: [blast] })!.id).toBe(plan[0].id)
  })
  it('does not mistake blasts for a plateau, and points at the area that needs work', () => {
    const at = (i: number, kg: number) => workout(addDays('2026-01-01', i), 'curl-db', [set(kg, 12)])
    const rising = Array.from({ length: 6 }, (_, i) => at(i, 10 + i))
    const blasts = Array.from({ length: 4 }, (_, i) => blastOf(at(7 + i, 8)))
    const found = insights({ ...emptyState(), workouts: [...rising, ...blasts] }, '2026-01-12')
    expect(found.some((n) => n.id === 'plateau')).toBe(false)
    expect(AREAS.map((a) => `/blast/${a.id}`)).toContain(found.find((n) => n.id === 'low-muscle')!.to)
  })
})

describe('nutrition', () => {
  it('matches the Mifflin-St Jeor formula', () => {
    expect(maintenance(profile, 80, 2026)).toBe(Math.round((800 + 1125 - 180 + 5) * 1.5))
  })
  it('sets macros that add up to the calories', () => {
    for (const goal of ['build', 'lose', 'strength', 'fit'] as Goal[]) {
      const t = autoTargets({ ...profile, goal }, 80)
      expect(Math.abs(t.p * 4 + t.c * 4 + t.f * 9 - t.kcal)).toBeLessThan(40)
    }
  })
  it('never cuts calories for teens or people who are underweight', () => {
    const lose = { ...profile, goal: 'lose' as Goal }
    const near = (a: number, b: number) => expect(Math.abs(a - b)).toBeLessThan(10)
    const teen = { ...lose, birthYear: new Date().getFullYear() - 16 }
    near(autoTargets(teen, 80).kcal, maintenance(teen, 80))
    near(autoTargets(lose, 55).kcal, maintenance(lose, 55))
    expect(autoTargets(lose, 80).kcal).toBeLessThan(maintenance(lose, 80) - 300)
  })
  it('scales a portion', () => {
    expect(portion(FOODS.find((f) => f.name.startsWith('Chicken breast'))!, 200)).toMatchObject({ kcal: 330, p: 62 })
  })
  it('smooths weight and measures weekly change', () => {
    const today = '2026-02-01'
    const ws = Array.from({ length: 28 }, (_, i) => weigh(addDays(today, -27 + i), 80 - i * 0.1 + (i % 2 ? 0.4 : -0.4)))
    expect(weeklyChange(ws, 28, today)!).toBeCloseTo(-0.7, 1)
    const trend = weightTrend(ws)
    expect(trend.at(-1)!.trend).toBeGreaterThan(77)
    expect(trend.at(-1)!.trend).toBeLessThan(79)
    expect(weeklyChange(ws.slice(0, 3), 28, today)).toBeNull()
  })
  it('works out real maintenance from food and weight', () => {
    const today = '2026-02-01'
    const ws = Array.from({ length: 28 }, (_, i) => weigh(addDays(today, -27 + i), 80 - (i * 0.5) / 7))
    const log = Array.from({ length: 20 }, (_, i) => ({ id: String(i), date: addDays(today, -1 - i), kcal: 2000, p: 0, c: 0, f: 0, fibre: 0, meal: 'lunch', name: '', at: 0 }) as FoodEntry)
    expect(measuredBurn(log, ws, today)!.kcal).toBeCloseTo(2550, -1)
    expect(measuredBurn(log.slice(0, 5), ws, today)).toBeNull()
  })
  it('suggests food that fits what is left', () => {
    const picks = fitsWhatsLeft(FOODS, { kcal: 300, p: 40, c: 20, f: 10, fibre: 0 })
    expect(picks.length).toBe(4)
    for (const p of picks) expect(p.macros.kcal).toBeLessThanOrEqual(300)
    expect(picks[0].macros.p).toBeGreaterThan(20)
  })
  it('reads Open Food Facts products, including ones with gaps', () => {
    expect(toFood({ code: '1', product_name: 'Oats', nutriments: { 'energy-kcal_100g': 370, proteins_100g: '11.5' }, serving_quantity: '40' })).toMatchObject({ per100: { kcal: 370, p: 11.5, f: 0 }, servings: [{ g: 40 }, { g: 100 }] })
    expect(toFood({ code: '1', product_name: 'kJ only', nutriments: { energy_100g: 418.4 } })!.per100.kcal).toBe(100)
    expect(toFood({ code: '1', product_name: 'No energy', nutriments: {} })).toBeNull()
    const named = (brands: string | string[], serving_size: string) => {
      const f = toFood({ code: '1', product_name: 'X', brands, serving_size, serving_quantity: 150, nutriments: { 'energy-kcal_100g': 90 } })!
      return [f.brand, f.servings[0].label]
    }
    expect(named(['xx:milbona'], '1 container (150 g)')).toEqual(['Milbona', '1 container'])
    expect(named('Mars UK, Snickers', '50 g')).toEqual(['Mars UK', '1 serving'])
    expect(named([], '')).toEqual([undefined, '1 serving'])
  })
})

describe('Apple Health', () => {
  it('reads what a shortcut copies', () => {
    const got = parseShortcut('steps: 8,214\nactive energy: 540.2 kcal\nsleep: 7h 30m\nresting heart rate: 58 count/min\nweight: 82.4 kg', '2026-01-05')!
    expect(got.day).toEqual({ date: '2026-01-05', steps: 8214, activeKcal: 540, sleepH: 7.5, restingHr: 58 })
    expect(got.kg).toBe(82.4)
    expect(parseShortcut('steps: 8.214\nsleep: 7,5\nweight: 180 lb', '2026-01-05')).toMatchObject({ day: { steps: 8214, sleepH: 7.5 }, kg: expect.closeTo(81.65, 1) })
    expect(parseShortcut('steps: 812.0', '2026-01-05')!.day.steps).toBe(812)
    expect(parseShortcut('hello there')).toBeNull()
  })
  it('counts overlapping sleep once', () => {
    expect(unionMs([[0, 10], [5, 15], [20, 25], [21, 22]])).toBe(20)
  })
  it('keeps old values when a sync brings only some', () => {
    expect(mergeDays([{ date: 'a', steps: 5, sleepH: 7 }], [{ date: 'a', steps: 9, sleepH: undefined }])).toEqual([{ date: 'a', steps: 9, sleepH: 7 }])
  })
  it('prefers a weigh-in typed by hand over one from Health', () => {
    const s = { ...emptyState(), weighIns: [weigh('2026-01-05', 80)] }
    const at = fromKey('2026-01-05').getTime()
    const out = mergeHealth(s, { days: [], workouts: [], weights: [{ id: 'x', at, kg: 81 }, { id: 'y', at: at + 864e5, kg: 82 }] })
    expect(out.weighIns!.map((w) => w.kg)).toEqual([80, 82])
  })

  const xml = `<?xml version="1.0"?><!DOCTYPE HealthData [<!ELEMENT Record ANY>]><HealthData locale="en_GB">
<Record type="HKQuantityTypeIdentifierStepCount" sourceName="iPhone" unit="count" startDate="2026-01-05 08:00:00 +0000" endDate="2026-01-05 09:00:00 +0000" value="3000"/>
<Record type="HKQuantityTypeIdentifierStepCount" sourceName="Watch" unit="count" startDate="2026-01-05 08:00:00 +0000" endDate="2026-01-05 09:00:00 +0000" value="3100"/>
<Record type="HKQuantityTypeIdentifierStepCount" sourceName="Watch" unit="count" startDate="2026-01-05 10:00:00 +0000" endDate="2026-01-05 11:00:00 +0000" value="1000"><MetadataEntry key="a" value="b"/></Record>
<Record type="HKQuantityTypeIdentifierBodyMass" sourceName="Scale" unit="lb" startDate="2026-01-05 07:00:00 +0000" endDate="2026-01-05 07:00:00 +0000" value="180"/>
<Record type="HKCategoryTypeIdentifierSleepAnalysis" sourceName="Watch" startDate="2026-01-04 23:00:00 +0000" endDate="2026-01-05 03:00:00 +0000" value="HKCategoryValueSleepAnalysisAsleepCore"/>
<Record type="HKCategoryTypeIdentifierSleepAnalysis" sourceName="Watch" startDate="2026-01-05 03:00:00 +0000" endDate="2026-01-05 06:30:00 +0000" value="HKCategoryValueSleepAnalysisAsleepDeep"/>
<Record type="HKCategoryTypeIdentifierSleepAnalysis" sourceName="iPhone" startDate="2026-01-04 22:00:00 +0000" endDate="2026-01-05 07:00:00 +0000" value="HKCategoryValueSleepAnalysisInBed"/>
<Workout workoutActivityType="HKWorkoutActivityTypeTraditionalStrengthTraining" startDate="2026-01-05 18:00:00 +0000" endDate="2026-01-05 19:00:00 +0000"></Workout>
</HealthData>`

  /** Builds a real zip: an unrelated entry first, then the export, both deflated. */
  function zip(entries: [string, string][]): File {
    const locals: Buffer[] = []
    const central: Buffer[] = []
    let at = 0
    for (const [name, text] of entries) {
      const data = deflateRawSync(Buffer.from(text))
      const n = Buffer.from(name)
      const head = Buffer.alloc(30)
      head.writeUInt32LE(0x04034b50, 0)
      head.writeUInt16LE(8, 8)
      head.writeUInt32LE(data.length, 18)
      head.writeUInt32LE(text.length, 22)
      head.writeUInt16LE(n.length, 26)
      const c = Buffer.alloc(46)
      c.writeUInt32LE(0x02014b50, 0)
      c.writeUInt16LE(8, 10)
      c.writeUInt32LE(data.length, 20)
      c.writeUInt32LE(text.length, 24)
      c.writeUInt16LE(n.length, 28)
      c.writeUInt32LE(at, 42)
      locals.push(head, n, data)
      central.push(c, n)
      at += 30 + n.length + data.length
    }
    const dir = Buffer.concat(central)
    const end = Buffer.alloc(22)
    end.writeUInt32LE(0x06054b50, 0)
    end.writeUInt32LE(dir.length, 12)
    end.writeUInt32LE(at, 16)
    return new File([Buffer.concat([...locals, dir, end])], 'export.zip')
  }

  it('imports a real export zip', async () => {
    const got = await importHealthExport(zip([['apple_health_export/export_cda.xml', '<x/>'], ['apple_health_export/export.xml', xml]]), () => {})
    expect(got.days).toEqual([{ date: '2026-01-05', steps: 4100, sleepH: 7.5 }])
    expect(got.weights[0].kg).toBeCloseTo(81.65, 1)
    expect(got.workouts).toHaveLength(1)
    expect(got.workouts[0].type).toBe('Traditional Strength Training')
  })
  it('explains a wrong file', async () => {
    await expect(importHealthExport(new File(['nope, not a zip file at all'], 'x.zip'), () => {})).rejects.toThrow(/isn't a zip/)
    await expect(importHealthExport(zip([['photos/a.txt', 'x']]), () => {})).rejects.toThrow(/no Apple Health data/)
  })
})

describe('Hevy import', () => {
  const csv = [
    '"title","start_time","end_time","description","exercise_title","superset_id","exercise_notes","set_index","set_type","weight_kg","reps","distance_km","duration_seconds","rpe"',
    '"Push, heavy","28 Mar 2024, 17:29","28 Mar 2024, 18:40","","Bench Press (Barbell)",,"",0,"warmup",40,10,,,',
    '"Push, heavy","28 Mar 2024, 17:29","28 Mar 2024, 18:40","","Bench Press (Barbell)",,"",1,"normal",80,8,,,8.5',
    '"Push, heavy","28 Mar 2024, 17:29","28 Mar 2024, 18:40","","Landmine Thing",,"say ""hi""",0,"normal",30,12,,,',
  ].join('\r\n')
  it('reads quoted CSV', () => expect(parseCsv('a,"b ""c"", d"\n1,2')).toEqual([['a', 'b "c", d'], ['1', '2']]))
  it('reads Hevy dates', () => expect(new Date(parseHevyDate('5 Dec 2025, 09:05')).getMonth()).toBe(11))
  it('matches known exercises, creates the rest, and skips repeats', () => {
    const got = importHevy(csv, [], [])
    expect(got.workouts).toHaveLength(1)
    expect(got.workouts[0].name).toBe('Push, heavy')
    expect(got.workouts[0].exercises.map((e) => e.sets.length)).toEqual([2, 1])
    expect(got.workouts[0].exercises[0].exerciseId).toBe('bench-bb')
    expect(got.workouts[0].exercises[0].sets[0].type).toBe('warmup')
    expect(got.newExercises.map((e) => e.name)).toEqual(['Landmine Thing'])
    expect(importHevy(csv, got.workouts, got.newExercises).workouts).toHaveLength(0)
    expect(workoutsCsv(got.workouts, got.newExercises).split('\n')).toHaveLength(4)
  })
  it('rejects other files', () => expect(() => importHevy('a,b\n1,2', [], [])).toThrow(/isn't a Hevy export/))
})

it('reminds you to back up once a week, only when there is something new', () => {
  const state = (weighIns: WeighIn[], settings = {}) => ({ ...emptyState(), weighIns, settings: { ...emptyState().settings, ...settings } })
  expect(backupDue(emptyState(), '2026-03-20')).toBe(false)
  const first = [weigh('2026-03-02', 80)]
  expect(backupDue(state(first), '2026-03-08')).toBe(false)
  expect(backupDue(state(first), '2026-03-09')).toBe(true)
  expect(backupDue(state([{ ...first[0], source: 'health' }]), '2026-03-09')).toBe(false)
  // Backed up late one evening: due from the morning a week later, if anything has been logged since.
  const saved = { lastBackupAt: new Date(2026, 2, 9, 22).getTime() }
  expect(backupDue(state(first, saved), '2026-03-30')).toBe(false)
  const more = [...first, weigh('2026-03-12', 79)]
  expect(backupDue(state(more, saved), '2026-03-15')).toBe(false)
  expect(backupDue(state(more, saved), '2026-03-16')).toBe(true)
  expect(backupDue(state(more, { ...saved, backupSkipped: '2026-03-16' }), '2026-03-16')).toBe(false)
  expect(backupDue(state(more, { ...saved, backupSkipped: '2026-03-16' }), '2026-03-17')).toBe(true)
})

it('uses local dates for day keys', () => expect(dayKey(new Date(2026, 0, 5, 23, 59))).toBe('2026-01-05'))

describe('exercise demos', () => {
  const numbers = (x: unknown): number[] =>
    typeof x === 'number' ? [x] : x && typeof x === 'object' ? Object.values(x).flatMap(numbers) : []

  it('every exercise has a demo with a real pose all the way through', () => {
    for (const e of EXERCISES) {
      const anim = ANIMS[e.anim]
      expect(anim, e.id).toBeTruthy()
      for (let phase = -0.1; phase <= 1.1; phase += 0.05) {
        const pose = numbers(poseAt(anim, phase))
        expect(pose.length, e.id).toBeGreaterThan(5)
        expect(pose.every(Number.isFinite), `${e.id} at ${phase}`).toBe(true)
      }
    }
  })
})
