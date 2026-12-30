import type { Muscle, State } from './types'
import { muscleLabel } from '../data/exercises'
import { blastFor } from './blast'
import { bestOf, findExercise, sessionsFor, weeklySets } from './training'
import { canCut, totalOf, weeklyChange } from './nutrition'
import { addDays, dayKey, daysBetween, fmtKg, mean, weekStart } from './util'

export interface Insight {
  id: string
  tone: 'good' | 'note'
  text: string
  to?: string
}

const TRACKED: Muscle[] = ['chest', 'back', 'shoulders', 'quads', 'hamstrings', 'glutes', 'biceps', 'triceps']

export function insights(s: State, today = dayKey()): Insight[] {
  const out: Insight[] = []
  const unit = s.settings.unit
  const done = s.workouts

  const sleep = s.healthDays.find((d) => d.date === today)?.sleepH
  if (sleep !== undefined && sleep > 0 && sleep < 6) {
    out.push({ id: 'sleep', tone: 'note', text: `You slept ${sleep.toFixed(1)} hours. Hold your weights steady today and save the increases for a fresher day.` })
  }

  // Last full week, so a Monday doesn't call everything undertrained.
  const lastMonday = addDays(weekStart(today), -7)
  const sets = weeklySets(done, s.customExercises, lastMonday)
  if (sets.size) {
    const low = TRACKED.map((m) => [m, sets.get(m) ?? 0] as const).sort((a, b) => a[1] - b[1])[0]
    if (low[1] < 6) {
      const n = Math.round(low[1])
      out.push({
        id: 'low-muscle', tone: 'note', to: `/blast/${blastFor(low[0])}`,
        text: `${muscleLabel(low[0])} got ${n === 0 ? 'no sets' : n === 1 ? '1 set' : `${n} sets`} last week. Around 10 is a good weekly target, and a Quick Blast would help.`,
      })
    }
  }

  const change = weeklyChange(s.weighIns, 28, today)
  const goal = s.profile?.goal
  if (change !== null && goal) {
    const rate = `${fmtKg(Math.abs(change), unit, 2)} ${unit} a week`
    const kg = s.weighIns.at(-1)?.kg ?? 80
    if (goal === 'lose' && !canCut(s.profile!, kg)) {
      // Never nudge someone to eat less when a deficit isn't right for them.
    } else if (goal === 'lose' && change > -0.1) {
      out.push({ id: 'rate', tone: 'note', to: '/targets', text: 'Your weight has been steady for a few weeks. Cut about 150 kcal a day, or add a daily walk.' })
    } else if (goal === 'lose' && change < -kg * 0.01) {
      out.push({ id: 'rate', tone: 'note', to: '/targets', text: `You're losing ${rate}, which is fast. Eat a little more to protect your muscle.` })
    } else if (goal === 'lose') {
      out.push({ id: 'rate', tone: 'good', text: `You're losing ${rate}. That's a good, steady pace.` })
    } else if (goal === 'build' && change < 0.05) {
      out.push({ id: 'rate', tone: 'note', to: '/targets', text: "Your weight isn't rising. Add about 150 kcal a day to keep building." })
    } else if (goal === 'build' && change > kg * 0.006) {
      out.push({ id: 'rate', tone: 'note', to: '/targets', text: `You're gaining ${rate}, which is quick. Trim about 150 kcal a day.` })
    } else if (goal === 'build') {
      out.push({ id: 'rate', tone: 'good', text: `You're gaining ${rate}. That's right on pace.` })
    }
  }

  if (s.targets) {
    const days = Array.from({ length: 7 }, (_, i) => addDays(today, -1 - i))
      .map((d) => totalOf(s.foodLog.filter((e) => e.date === d)))
      .filter((t) => t.kcal > 800)
    if (days.length >= 4) {
      const avg = Math.round(mean(days.map((d) => d.p)))
      if (avg < s.targets.p * 0.85) {
        out.push({ id: 'protein', tone: 'note', to: '/food', text: `You've averaged ${avg} g of protein a day this week. Your target is ${s.targets.p} g.` })
      }
    }
  }

  const recent = new Set(done.filter((w) => daysBetween(dayKey(w.start), today) <= 14).flatMap((w) => w.exercises.map((e) => e.exerciseId)))
  for (const id of recent) {
    const ex = findExercise(id, s.customExercises)
    if (ex.kind !== 'weight') continue
    const past = sessionsFor(id, done).filter((x) => !x.exercise.blast)
    if (past.length < 6) continue
    const best = past.map((x) => bestOf(x.exercise.sets).e1rm)
    if (Math.max(...best.slice(0, 4)) <= Math.max(...best.slice(4)) * 1.001) {
      out.push({ id: 'plateau', tone: 'note', to: `/exercise/${id}`, text: `${ex.name} hasn't moved in four sessions. Drop the weight 10% for a week, or swap in a close variation.` })
      break
    }
  }
  return out
}
