import { sessions, went } from './classes'
import { weightTrend } from './nutrition'
import { isBlast } from './training'
import type { CheckIn, State } from './types'
import { addDays, dayKey, weekStart } from './util'

export const MOODS: { id: CheckIn['mood']; label: string }[] = [{ id: 1, label: 'Great' }, { id: 2, label: 'Good' }, { id: 3, label: 'OK' }, { id: 4, label: 'Tough' }]

/** From Monday until it's done. Someone who joined midweek starts the Monday after. */
export function checkInDue(s: Pick<State, 'group' | 'checkIns'>, today = dayKey()): boolean {
  const monday = weekStart(today)
  return !!s.group && monday >= s.group.joined && !s.checkIns.some((c) => c.id === monday)
}

/** The Monday to Sunday before this week's check-in. */
export function lastWeek(s: State, today = dayKey()) {
  const monday = weekStart(today)
  const from = addDays(monday, -7)
  const inside = (ms: number) => dayKey(ms) >= from && dayKey(ms) < monday
  const classes = sessions(s.classes, from, addDays(monday, -1))
  const trend = weightTrend(s.weighIns)
  const end = trend.filter((t) => t.date < monday).at(-1)
  const start = trend.filter((t) => t.date < from).at(-1)
  return {
    monday, from,
    workouts: s.workouts.filter((w) => inside(w.start) && !isBlast(w)).length,
    planned: s.profile?.daysPerWeek ?? null,
    classes,
    /** Everything on top of the plan: classes and Quick Blasts. */
    attended: [...classes.filter((c) => went(s, c)).map((c) => c.name), ...s.workouts.filter((w) => inside(w.start) && isBlast(w)).map((w) => w.name)],
    change: end && start && end.date >= from ? Math.round((end.trend - start.trend) * 100) / 100 : null,
  }
}
