import { EXERCISES } from '../data/exercises'
import { suits } from './program'
import type { Exercise, Kit, Level, Muscle, Routine } from './types'
import { uid } from './util'

/** Quick Blasts: short extra workouts for one area. They sit outside the weekly plan. */
export interface Area {
  id: string
  label: string
  /** The exercise in its picture. */
  pic: string
  /** Exercises grouped by what they do, so a blast takes one from each group before repeating any. Best choice first. */
  groups: string[][]
  /** For people with no equipment, in order. */
  bare: string[]
}

export const AREAS: Area[] = [
  {
    id: 'biceps', label: 'Biceps', pic: 'curl-db', bare: ['curl-towel', 'row-inv', 'chinup'],
    groups: [['curl-db', 'curl-bb', 'curl-c'], ['curl-hammer', 'curl-inc', 'curl-preacher']],
  },
  {
    id: 'triceps', label: 'Triceps', pic: 'pushdown', bare: ['pushup-close', 'benchdip', 'dip-tri'],
    groups: [['pushdown', 'skull', 'cgbench'], ['ohext-c', 'ohext-db'], ['pushup-close', 'benchdip', 'dip-tri']],
  },
  {
    id: 'arms', label: 'Arms', pic: 'skull', bare: ['pushup-close', 'curl-towel', 'benchdip', 'row-inv', 'dip-tri', 'chinup'],
    groups: [['curl-db', 'curl-bb', 'curl-c'], ['pushdown', 'ohext-db', 'skull'], ['curl-hammer', 'curl-inc', 'curl-preacher'], ['ohext-c', 'benchdip', 'pushup-close', 'dip-tri']],
  },
  {
    id: 'shoulders', label: 'Shoulders', pic: 'ohp-db', bare: ['pike', 'pushup', 'climber', 'pushup-dec', 'plank'],
    groups: [['ohp-db', 'ohp-m', 'ohp-iso', 'arnold'], ['lateral-db', 'lateral-c', 'lateral-m'], ['rear-c', 'rear-m', 'rear-db'], ['front-db', 'upright']],
  },
  {
    id: 'chest', label: 'Chest', pic: 'bench-db', bare: ['pushup', 'pushup-close', 'pushup-dec', 'dip-chest'],
    groups: [['bench-db', 'bench-m', 'floorpress'], ['fly-c', 'pecdeck', 'fly-db'], ['incline-db', 'incline-m'], ['pushup', 'dip-chest', 'pushup-dec']],
  },
  {
    id: 'back', label: 'Back', pic: 'pulldown', bare: ['row-inv', 'backext', 'pullup', 'chinup'],
    groups: [['pulldown', 'pullup', 'pulldown-cg'], ['row-c', 'row-db', 'row-cs', 'row-m', 'row-iso'], ['pullover', 'backext'], ['shrug-db', 'chinup']],
  },
  {
    id: 'abs', label: 'Abs', pic: 'crunch-c', bare: ['deadbug', 'plank', 'crunch', 'legraise', 'sideplank', 'climber', 'russian'],
    groups: [['crunch-c', 'crunch', 'legraise'], ['plank', 'sideplank'], ['deadbug', 'russian', 'climber'], ['pallof', 'abwheel']],
  },
  {
    id: 'glutes', label: 'Glutes', pic: 'hipthrust', bare: ['glutebridge', 'splitsquat', 'slbridge', 'squat-bw'],
    groups: [['hipthrust-m', 'hipthrust', 'glutebridge'], ['bulgarian', 'stepup-db', 'lunge-db'], ['kickback-c', 'abductor', 'slbridge', 'pullthrough'], ['rdl-db']],
  },
  {
    id: 'legs', label: 'Legs', pic: 'legpress', bare: ['squat-bw', 'splitsquat', 'slbridge', 'calf-bw', 'wallsit', 'slider'],
    groups: [['legpress', 'goblet', 'hacksquat'], ['rdl-db', 'legcurl-s', 'legcurl-l'], ['legext', 'lunge-db', 'stepup-db'], ['calf-s', 'calf-db', 'calf-seat']],
  },
  {
    id: 'calves', label: 'Calves', pic: 'calf-s', bare: ['calf-bw', 'rope'],
    groups: [['calf-s', 'calf-db'], ['calf-seat', 'calf-bw']],
  },
]

/** The area that covers a muscle. */
export const blastFor = (m: Muscle): string => (AREAS.some((a) => a.id === m) ? m : m === 'core' ? 'abs' : m === 'forearms' ? 'biceps' : 'legs')

export const LENGTHS = [10, 20, 30] as const
export type Length = (typeof LENGTHS)[number]

/** Sets for each exercise, in order. */
const SETS: Record<Length, number[]> = { 10: [3, 3], 20: [3, 3, 2, 2], 30: [3, 3, 3, 3, 3] }
const MOST_SETS = 5

export interface BlastFor {
  minutes: Length
  kit: Kit
  level: Level
  /** Each number up gives a different pick from the same area. */
  mix: number
}

const library = new Map(EXERCISES.map((e) => [e.id, e]))

/** Everything that suits, in the order a blast would use it. */
function pool(area: Area, { kit, level, mix }: Omit<BlastFor, 'minutes'>): Exercise[] {
  const usable = (ids: string[]) => ids.map((id) => library.get(id)!).filter((e) => suits(e, kit, level))
  const turn = (xs: Exercise[]) => xs.map((_, i) => xs[(i + mix) % xs.length])
  if (kit === 'bodyweight') return turn(usable(area.bare))
  const groups = area.groups.map((g) => turn(usable(g)))
  const rounds = Math.max(...groups.map((g) => g.length))
  return Array.from({ length: rounds }, (_, i) => groups.flatMap((g) => g[i] ?? [])).flat()
}

export function buildBlast(area: Area, want: BlastFor): Routine {
  const plan = SETS[want.minutes]
  const picks = pool(area, want).slice(0, plan.length)
  const total = plan.reduce((a, b) => a + b, 0)
  // With fewer exercises to choose from, each one gets more of the sets.
  const setsAt = (i: number) => picks.length === plan.length ? plan[i]
    : Math.min(MOST_SETS, Math.floor(total / picks.length) + (i < total % picks.length ? 1 : 0))
  return {
    id: uid(),
    name: `${area.label} Blast`,
    exercises: picks.map((e, i) => ({
      id: uid(), exerciseId: e.id, sets: setsAt(i), restSec: 45, blast: true,
      ...(e.kind === 'time' ? { repLo: 0, repHi: 0 } : e.kind === 'body' ? { repLo: 8, repHi: 15 } : { repLo: 12, repHi: 15 }),
    })),
  }
}

/** The next mix that changes which exercises you get, or null when there's nothing else to offer. */
export function nextMix(area: Area, want: BlastFor): number | null {
  const ids = (mix: number) => pool(area, { ...want, mix }).slice(0, SETS[want.minutes].length).map((e) => e.id).sort().join()
  const now = ids(want.mix)
  for (let mix = want.mix + 1; mix <= want.mix + 12; mix++) if (ids(mix) !== now) return mix
  return null
}
