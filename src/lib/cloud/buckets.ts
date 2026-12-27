import type { Settings, State } from '../types'

// An account holds the same data as the phone, cut into small pieces: a month of workouts, a day of food, the list of
// routines. Only pieces that changed are sent, and two devices can change different pieces without getting in each
// other's way. Everything here is plain data in, plain data out.

/** Piece name, such as "workouts.2026-12", to its contents as text. */
export type Pieces = Record<string, string>

type ListKey = 'workouts' | 'healthWorkouts' | 'foodLog' | 'weighIns' | 'measurements' | 'healthDays' | 'checkIns' | 'classes' | 'routines' | 'customExercises' | 'foods' | 'savedMeals' | 'music'
type SingleKey = 'profile' | 'targets' | 'settings' | 'group'
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Item = any

interface ListRule {
  piece: (x: Item) => string
  id: (x: Item) => string
  /** Lists without this keep the order the person put them in. */
  order?: (x: Item) => number | string
}

// Months of a timestamp are counted in UTC, so that travelling doesn't move a workout to another piece.
const monthOf = (ms: number) => new Date(ms).toISOString().slice(0, 7)
const id = (x: Item): string => x.id
const all = () => 'all'

const LISTS: Record<ListKey, ListRule> = {
  workouts: { piece: (w) => monthOf(w.start), id, order: (w) => w.start },
  healthWorkouts: { piece: (w) => monthOf(w.start), id, order: (w) => w.start },
  foodLog: { piece: (e) => e.date, id, order: (e) => e.at },
  weighIns: { piece: (w) => w.date.slice(0, 7), id, order: (w) => w.at },
  measurements: { piece: (m) => m.date.slice(0, 7), id, order: (m) => m.date },
  healthDays: { piece: (d) => d.date.slice(0, 7), id: (d) => d.date, order: (d) => d.date },
  checkIns: { piece: all, id, order: (c) => c.id },
  classes: { piece: all, id, order: (c) => c.start },
  routines: { piece: all, id },
  customExercises: { piece: all, id },
  foods: { piece: all, id },
  savedMeals: { piece: all, id },
  music: { piece: all, id },
}
const SINGLES: SingleKey[] = ['profile', 'targets', 'settings', 'group']

/** These describe one phone, not the person. The workout in progress and its rest timer also stay on the phone. */
const PHONE_ONLY: (keyof Settings)[] = ['healthConnected', 'healthSyncedAt', 'lastBackupAt', 'backupSkipped']

/** JSON with sorted keys, so the same contents always give the same text on every device. */
export function stable(x: unknown): string {
  if (Array.isArray(x)) return `[${x.map((v) => (v === undefined ? 'null' : stable(v))).join()}]`
  if (x && typeof x === 'object') {
    const o = x as Record<string, unknown>
    return `{${Object.keys(o).filter((k) => o[k] !== undefined).sort().map((k) => `${JSON.stringify(k)}:${stable(o[k])}`).join()}}`
  }
  return JSON.stringify(x) ?? 'null'
}

/** A short fingerprint (cyrb53). Not for security, only to notice changes. */
export function print(text: string): string {
  let a = 0xdeadbeef
  let b = 0x41c6ce57
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i)
    a = Math.imul(a ^ c, 2654435761)
    b = Math.imul(b ^ c, 1597334677)
  }
  a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909)
  b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909)
  return (4294967296 * (2097151 & b) + (a >>> 0)).toString(36)
}

const kindOf = (piece: string) => piece.slice(0, piece.indexOf('.'))
export const emptyPiece = (piece: string): string => (kindOf(piece) in LISTS ? '[]' : kindOf(piece) === 'water' ? '{}' : 'null')

const byId = (rule: ListRule) => (a: Item, b: Item) => (rule.id(a) < rule.id(b) ? -1 : rule.id(a) > rule.id(b) ? 1 : 0)
const groupBy = <T,>(xs: T[], key: (x: T) => string): Map<string, T[]> => {
  const out = new Map<string, T[]>()
  for (const x of xs) {
    const k = key(x)
    const g = out.get(k)
    if (g) g.push(x)
    else out.set(k, [x])
  }
  return out
}

export function split(s: State): Pieces {
  const out: Pieces = {}
  for (const key of Object.keys(LISTS) as ListKey[]) {
    const rule = LISTS[key]
    for (const [name, items] of groupBy(s[key] as Item[], rule.piece)) out[`${key}.${name}`] = stable(rule.order ? items.sort(byId(rule)) : items)
  }
  for (const [month, days] of groupBy(Object.keys(s.water), (d) => d.slice(0, 7))) out[`water.${month}`] = stable(Object.fromEntries(days.map((d) => [d, s.water[d]])))
  for (const key of SINGLES) {
    if (s[key] === null) continue
    out[`${key}.one`] = stable(key === 'settings' ? Object.fromEntries(Object.entries(s.settings).filter(([k]) => !PHONE_ONLY.includes(k as keyof Settings))) : s[key])
  }
  return out
}

export interface Incoming {
  piece: string
  text: string
  /**
   * take: this phone hasn't changed the piece since the last sync, so the account's copy replaces it.
   * mine: both changed. Lists keep everything from both sides, and this phone wins where the same thing differs.
   * theirs: the same, but the account wins. Used the first time a phone meets an account.
   */
  how: 'take' | 'mine' | 'theirs'
}

const inOrder = (rule: ListRule) => (a: Item, b: Item) => {
  const [x, y] = [rule.order!(a), rule.order!(b)]
  return x < y ? -1 : x > y ? 1 : byId(rule)(a, b)
}

/** Brings the account's pieces into the phone's data. */
export function merge(s: State, incoming: Incoming[]): Partial<State> {
  const out: Partial<State> = {}
  const now = <K extends keyof State>(k: K): State[K] => (k in out ? out[k]! : s[k]) as State[K]
  for (const { piece, text, how } of incoming) {
    const kind = kindOf(piece)
    const name = piece.slice(kind.length + 1)
    const data = JSON.parse(text)
    if (kind in LISTS) {
      const key = kind as ListKey
      const rule = LISTS[key]
      const here = now(key) as Item[]
      const theirs = data as Item[]
      const theirIds = new Set(theirs.map(rule.id))
      const others = here.filter((x) => rule.piece(x) !== name && !theirIds.has(rule.id(x)))
      const mine = here.filter((x) => rule.piece(x) === name)
      let next: Item[]
      if (how === 'take') next = theirs
      else {
        const [first, second] = how === 'mine' ? [mine, theirs] : [theirs, mine]
        const have = new Set(first.map(rule.id))
        next = [...first, ...second.filter((x) => !have.has(rule.id(x)))]
        // Two training plans don't mix. Keep the winner's plan, and everyone's own routines.
        if (key === 'routines' && first.some((r) => r.planOrder !== undefined)) next = next.filter((r) => r.planOrder === undefined || have.has(r.id))
      }
      ;(out as Record<string, unknown>)[key] = rule.order ? [...others, ...next].sort(inOrder(rule)) : next
    } else if (kind === 'water') {
      const here = now('water')
      const rest = Object.fromEntries(Object.entries(here).filter(([d]) => !d.startsWith(name)))
      const mine = Object.fromEntries(Object.entries(here).filter(([d]) => d.startsWith(name)))
      out.water = { ...rest, ...(how === 'take' ? data : how === 'mine' ? { ...data, ...mine } : { ...mine, ...data }) }
    } else if (kind === 'settings') {
      if (how !== 'mine' && data) out.settings = { ...now('settings'), ...data }
    } else if (SINGLES.includes(kind as SingleKey)) {
      if (how === 'take' || (how === 'theirs' && data !== null)) (out as Record<string, unknown>)[kind] = data
    }
    // Anything else came from a newer version of Forge. Leave it alone.
  }
  return out
}
