import { setState } from './store'
import type { GymClass, HealthWorkout, State } from './types'
import { addDays, dayKey, fromKey } from './util'

/** One session of a class on one day. */
export interface Session {
  id: string
  name: string
  date: string
  start: number
  end: number
}

const onDay = (date: string, like: number) => {
  const [d, t] = [fromKey(date), new Date(like)]
  d.setHours(t.getHours(), t.getMinutes(), 0, 0)
  return d.getTime()
}

/** Every session between two days, both included. Weekly classes repeat at the same time of day, even when clocks change. */
export function sessions(classes: GymClass[], from: string, to: string): Session[] {
  const out: Session[] = []
  for (const c of classes) {
    const first = dayKey(c.start)
    const add = (date: string) => {
      const start = onDay(date, c.start)
      out.push({ id: `class:${c.id}:${date}`, name: c.name, date, start, end: start + c.mins * 60e3 })
    }
    if (!c.weekly) {
      if (first >= from && first <= to) add(first)
      continue
    }
    const weekday = fromKey(first).getDay()
    for (let d = from > first ? from : first; d <= to; d = addDays(d, 1)) if (fromKey(d).getDay() === weekday) add(d)
  }
  return out.sort((a, b) => a.start - b.start)
}

export const went = (s: Pick<State, 'healthWorkouts'>, x: Session) => s.healthWorkouts.some((w) => w.id === x.id)

/** A class you went to is kept with the workouts from your watch, so it counts towards your week. */
export function setWent(x: Session, yes: boolean) {
  const done: HealthWorkout = { id: x.id, start: x.start, end: x.end, type: x.name }
  void setState((s) => {
    const rest = s.healthWorkouts.filter((w) => w.id !== x.id)
    return { healthWorkouts: yes ? [...rest, done].sort((a, b) => a.start - b.start) : rest }
  })
}

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec']

/** Reads the ways an iPhone writes a date and time: "2026-12-29 18:00", "29 Dec 2026 at 18:00", "Dec 29, 2026 at 6:00 PM", "29/12/2026, 18:00". */
export function readWhen(text: string): number | null {
  if (/\d{4}-\d{2}-\d{2}T\d{2}:\d{2}.*(Z|[+-]\d{2}:?\d{2})$/.test(text.trim())) {
    const t = Date.parse(text.trim())
    return Number.isFinite(t) ? t : null
  }
  const time = text.match(/(\d{1,2})[:.](\d{2})(?::\d{2})?\s*([ap])?\.?m?/i)
  const iso = text.match(/(\d{4})-(\d{1,2})-(\d{1,2})/)
  const slash = text.match(/(\d{1,2})[/.](\d{1,2})[/.](\d{4})/)
  const dayFirst = text.match(/(\d{1,2})(?:st|nd|rd|th)?\s+([a-z]{3})[a-z]*\.?,?\s+(\d{4})/i)
  const monthFirst = text.match(/([a-z]{3})[a-z]*\.?\s+(\d{1,2})(?:st|nd|rd|th)?,?\s+(\d{4})/i)
  const [y, m, d] = iso ? [+iso[1], +iso[2], +iso[3]]
    : slash ? [+slash[3], +slash[2], +slash[1]]
    : dayFirst ? [+dayFirst[3], MONTHS.indexOf(dayFirst[2].toLowerCase()) + 1, +dayFirst[1]]
    : monthFirst ? [+monthFirst[3], MONTHS.indexOf(monthFirst[1].toLowerCase()) + 1, +monthFirst[2]] : [0, 0, 0]
  // The time comes after the date, so look there first: "29.12.2026, 18:00" has two things shaped like a time.
  const after = text.slice(Math.max(...[iso, slash, dayFirst, monthFirst].map((x) => (x ? x.index! + x[0].length : 0)))).match(/(\d{1,2})[:.](\d{2})(?::\d{2})?\s*([ap])?\.?m?/i) ?? time
  if (!y || !m || m > 12 || !d || d > 31 || !after) return null
  let h = +after[1]
  if (after[3]) h = (h % 12) + (after[3].toLowerCase() === 'p' ? 12 : 0)
  if (h > 23 || +after[2] > 59) return null
  return new Date(y, m - 1, d, h, +after[2]).getTime()
}

/** Reads what the calendar shortcut copies: one class per line, "Spin | 29 Dec 2026 at 18:00 | 29 Dec 2026 at 18:45". */
export function readClasses(text: string): GymClass[] {
  const out = new Map<string, GymClass>()
  for (const line of text.split(/\r?\n/)) {
    const parts = line.split(/\s*[|\t]\s*/).map((p) => p.trim()).filter(Boolean)
    if (parts.length < 2) continue
    const at = parts.findIndex((p) => readWhen(p) !== null)
    const name = parts.find((_, i) => i !== at)!.replace(/^class\s*:\s*/i, '').slice(0, 60)
    if (at < 0 || readWhen(name) !== null || !name) continue
    const start = readWhen(parts[at])!
    const rest = parts.slice(at + 1).join(' ')
    const end = rest ? readWhen(rest) : null
    const length = end ? (end - start) / 60e3 : Number(rest.match(/^(\d{1,3})\s*(m|min|mins|minutes)?$/i)?.[1] ?? 60)
    const id = `cal-${start.toString(36)}-${name.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 30)}`
    out.set(id, { id, name, start, mins: length >= 5 && length <= 300 ? Math.round(length) : 60, weekly: false, source: 'calendar' })
  }
  return [...out.values()].sort((a, b) => a.start - b.start)
}

/** Brings in a fresh list from the calendar. Upcoming ones that are no longer on it were cancelled. Classes added by hand stay. */
export function mergeClasses(have: GymClass[], fresh: GymClass[], now = Date.now()): GymClass[] {
  const ids = new Set(fresh.map((c) => c.id))
  const keep = have.filter((c) => !ids.has(c.id) && (c.source === 'manual' || (c.start < now && c.start > now - 90 * 864e5)))
  return [...keep, ...fresh].sort((a, b) => a.start - b.start)
}
