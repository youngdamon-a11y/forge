import { EXERCISES } from '../data/exercises'
import type { Exercise, SetEntry, SetType, Workout } from './types'
import { findExercise, newSet } from './training'
import { uid } from './util'

export function parseCsv(text: string): string[][] {
  const rows: string[][] = []
  let row: string[] = []
  let cell = ''
  let quoted = false
  for (let i = 0; i < text.length; i++) {
    const ch = text[i]
    if (quoted) {
      if (ch === '"' && text[i + 1] === '"') {
        cell += '"'
        i++
      } else if (ch === '"') quoted = false
      else cell += ch
    } else if (ch === '"') quoted = true
    else if (ch === ',') {
      row.push(cell)
      cell = ''
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && text[i + 1] === '\n') i++
      row.push(cell)
      rows.push(row)
      row = []
      cell = ''
    } else cell += ch
  }
  if (cell || row.length) rows.push([...row, cell])
  return rows.filter((r) => r.some((c) => c.trim()))
}

/** "Bench Press (Barbell)" and "Barbell Bench Press" give the same key. */
const nameKey = (name: string): string =>
  name.toLowerCase().replace(/[^a-z0-9 ]+/g, ' ').split(' ').filter(Boolean).map((w) => w.replace(/s$/, '')).sort().join(' ')

const MONTHS = 'jan feb mar apr may jun jul aug sep oct nov dec'.split(' ')

/** Hevy writes "28 Mar 2024, 17:29". Safari won't parse that, so read it by hand. */
export function parseHevyDate(text: string): number {
  const m = text.match(/^(\d{1,2}) ([A-Za-z]{3})[a-z]* (\d{4}),? (\d{1,2}):(\d{2})/)
  if (!m) return Date.parse(text.replace(' ', 'T'))
  const month = MONTHS.indexOf(m[2].toLowerCase())
  return month < 0 ? NaN : new Date(+m[3], month, +m[1], +m[4], +m[5]).getTime()
}

export interface HevyImport {
  workouts: Workout[]
  newExercises: Exercise[]
  skipped: number
}

export function importHevy(text: string, have: Workout[], custom: Exercise[]): HevyImport {
  const [head, ...rows] = parseCsv(text.replace(/^﻿/, ''))
  const col = new Map(head?.map((h, i) => [h.trim().toLowerCase(), i]))
  if (!col.has('exercise_title') || !col.has('start_time')) {
    throw new Error("That isn't a Hevy export. In Hevy, go to Settings, then Export & Import Data.")
  }
  const known = new Map([...EXERCISES, ...custom].map((e) => [nameKey(e.name), e]))
  const newExercises: Exercise[] = []
  const taken = new Set(have.map((w) => w.start))
  const byStart = new Map<number, Workout>()
  let skipped = 0

  for (const r of rows) {
    const get = (name: string) => r[col.get(name) ?? -1]?.trim() ?? ''
    const num = (name: string) => (get(name) === '' || !Number.isFinite(+get(name)) ? null : +get(name))
    const start = parseHevyDate(get('start_time'))
    const title = get('exercise_title')
    if (!Number.isFinite(start) || !title) {
      skipped++
      continue
    }
    if (taken.has(start)) continue
    let w = byStart.get(start)
    if (!w) {
      const end = parseHevyDate(get('end_time'))
      w = { id: uid(), name: get('title') || 'Workout', start, end: Number.isFinite(end) ? end : start + 36e5, exercises: [], notes: get('description') }
      byStart.set(start, w)
    }
    const lb = num('weight_lbs')
    const kg = num('weight_kg') ?? (lb === null ? null : lb * 0.45359237)
    const km = num('distance_km')
    const miles = num('distance_miles')
    const metres = km !== null ? km * 1000 : miles !== null ? miles * 1609.344 : null
    const secs = num('duration_seconds')

    let ex = known.get(nameKey(title))
    if (!ex) {
      const kind = metres ? 'cardio' : secs && !num('reps') ? 'time' : kg ? 'weight' : 'body'
      ex = {
        id: `c:${uid()}`, name: title, equipment: 'other', muscle: kind === 'cardio' ? 'cardio' : guessMuscle(title), secondary: [],
        pattern: 'other', anim: '', rank: 50, kind, level: 1, steps: [], mistake: '', custom: true,
      }
      known.set(nameKey(title), ex)
      newExercises.push(ex)
    }
    let we = w.exercises.at(-1)
    if (we?.exerciseId !== ex.id) {
      we = { id: uid(), exerciseId: ex.id, notes: get('exercise_notes'), restSec: 120, repLo: 8, repHi: 12, sets: [] }
      w.exercises.push(we)
    }
    const type = ({ warmup: 'warmup', dropset: 'drop', failure: 'failure' } as Record<string, SetType>)[get('set_type')] ?? 'normal'
    we.sets.push({ ...newSet(type), kg, reps: num('reps'), secs, metres, rpe: num('rpe'), done: true })
  }
  return { workouts: [...byStart.values()], newExercises, skipped }
}

const GUESS: [RegExp, Exercise['muscle']][] = [
  [/bench|chest|fly|push up|pec/i, 'chest'],
  [/row|pull|lat |chin|shrug|back/i, 'back'],
  [/shoulder|lateral|overhead|delt|face/i, 'shoulders'],
  [/leg curl|hamstring|romanian|deadlift|nordic/i, 'hamstrings'],
  [/curl|bicep/i, 'biceps'],
  [/tricep|skull|dip|pushdown/i, 'triceps'],
  [/calf/i, 'calves'],
  [/glute|hip|kickback/i, 'glutes'],
  [/squat|leg|lunge|quad/i, 'quads'],
]
const guessMuscle = (name: string): Exercise['muscle'] => GUESS.find(([re]) => re.test(name))?.[1] ?? 'core'

const quote = (v: unknown): string => {
  const s = v === null || v === undefined ? '' : String(v)
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
}

export function workoutsCsv(workouts: Workout[], custom: Exercise[]): string {
  const out = [['date', 'workout', 'exercise', 'set', 'type', 'weight_kg', 'reps', 'seconds', 'metres', 'rpe', 'notes']]
  for (const w of [...workouts].sort((a, b) => a.start - b.start)) {
    for (const e of w.exercises) {
      e.sets.filter((s: SetEntry) => s.done).forEach((s, i) =>
        out.push([new Date(w.start).toISOString(), w.name, findExercise(e.exerciseId, custom).name, i + 1, s.type, s.kg, s.reps, s.secs, s.metres, s.rpe, i ? '' : e.notes].map(quote)),
      )
    }
  }
  return out.map((r) => r.join(',')).join('\n')
}
