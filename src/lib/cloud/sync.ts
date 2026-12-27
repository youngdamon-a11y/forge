import type { State } from '../types'
import { emptyPiece, merge, print, split, type Incoming } from './buckets'

/** What this phone and the account last agreed on. */
export interface Agreed {
  uid: string
  /** Account changes up to this time have been brought in. */
  seen: number
  /** Piece name to its fingerprint and version number. */
  pieces: Record<string, [print: string, version: number]>
  syncedAt: number | null
}

export interface Doc {
  piece: string
  text: string
  version: number
}

export interface Remote {
  /** Pieces changed since a time, and the time of the newest one. */
  changes(since: number): Promise<{ docs: Doc[]; seen: number }>
  /** Saves all of them, or none when another device got there first. `version` is the one this phone last saw. */
  save(docs: Doc[]): Promise<boolean>
}

export interface Local {
  get(): State
  set(patch: Partial<State>): Promise<void>
  saveAgreed(a: Agreed): Promise<unknown>
}

export const newAgreement = (uid: string): Agreed => ({ uid, seen: 0, pieces: {}, syncedAt: null })

/** True when the phone's data has gone missing, which can happen if iOS clears it, as opposed to someone deleting a thing or two. */
export function wasWiped(s: State, agreed: Agreed): boolean {
  if (s.profile || s.workouts.length || s.foodLog.length || s.weighIns.length || s.routines.length) return false
  const had = Object.entries(agreed.pieces).filter(([k, [p]]) => /^(profile|workouts|foodLog|weighIns|routines)[.]/.test(k) && p !== print(emptyPiece(k)))
  return had.length >= 3 || had.some(([k]) => k === 'profile.one')
}

/** Pieces that differ from what was last agreed, including ones that are now empty. */
export function unsent(s: State, agreed: Agreed): Doc[] {
  const mine = split(s)
  const out: Doc[] = []
  for (const piece of new Set([...Object.keys(mine), ...Object.keys(agreed.pieces)])) {
    const text = mine[piece] ?? emptyPiece(piece)
    const last = agreed.pieces[piece]
    if (last ? last[0] !== print(text) : text !== emptyPiece(piece)) out.push({ piece, text, version: last?.[1] ?? 0 })
  }
  return out
}

/** Google's limits are 500 changes and 10 MB at a time. */
function parcels(docs: Doc[]): Doc[][] {
  const out: Doc[][] = []
  let size = Infinity
  for (const d of docs) {
    if (size + d.text.length > 2_000_000 || out.at(-1)!.length >= 100) {
      out.push([])
      size = 0
    }
    out.at(-1)!.push(d)
    size += d.text.length
  }
  return out
}

/** Brings in the account's changes, then sends this phone's. Safe to stop at any point and run again. */
export async function syncOnce(local: Local, remote: Remote, agreed: Agreed): Promise<Agreed> {
  // If the phone has lost its data, treat it as a new phone. Otherwise the loss would look like deleting everything.
  let a: Agreed = wasWiped(local.get(), agreed) ? newAgreement(agreed.uid) : { ...agreed, pieces: { ...agreed.pieces } }

  for (let attempt = 0; attempt < 5; attempt++) {
    const { docs, seen } = await remote.changes(a.seen)
    const fresh = docs.filter((d) => d.version > (a.pieces[d.piece]?.[1] ?? 0))
    if (fresh.length) {
      const mine = split(local.get())
      const incoming: Incoming[] = fresh.map((d) => {
        const last = a.pieces[d.piece]
        const here = mine[d.piece]
        const changedHere = last ? last[0] !== print(here ?? emptyPiece(d.piece)) : here !== undefined
        return { piece: d.piece, text: d.text, how: !changedHere ? 'take' : last ? 'mine' : 'theirs' }
      })
      // Worked out and applied in one go, so nothing typed in between is lost.
      const saved = local.set(merge(local.get(), incoming))
      a = { ...a, pieces: { ...a.pieces, ...Object.fromEntries(fresh.map((d) => [d.piece, [print(d.text), d.version]])) } }
      await saved
    }
    a = { ...a, seen: Math.max(a.seen, seen) }
    await local.saveAgreed(a)

    let beaten = false
    for (const parcel of parcels(unsent(local.get(), a))) {
      if (!(await remote.save(parcel))) {
        beaten = true
        break
      }
      a = { ...a, pieces: { ...a.pieces, ...Object.fromEntries(parcel.map((d) => [d.piece, [print(d.text), d.version + 1]])) } }
      await local.saveAgreed(a)
    }
    if (!beaten) {
      a = { ...a, syncedAt: Date.now() }
      await local.saveAgreed(a)
      return a
    }
  }
  throw new Error('Your other device is saving at the same time. Trying again soon.')
}
