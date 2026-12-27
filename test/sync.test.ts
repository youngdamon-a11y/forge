import { describe, expect, it } from 'vitest'
import { merge, split, stable } from '../src/lib/cloud/buckets'
import { newAgreement, syncOnce, unsent, type Agreed, type Doc, type Remote } from '../src/lib/cloud/sync'
import { emptyState } from '../src/lib/store'
import type { FoodEntry, Profile, Routine, State, WeighIn, Workout } from '../src/lib/types'

const profile: Profile = { name: '', sex: 'male', birthYear: 1990, heightCm: 180, goal: 'build', level: 'some', daysPerWeek: 4, sessionMin: 60, kit: 'gym', activity: 2, goalKg: null }
const DAY = 864e5
const T0 = Date.UTC(2026, 10, 20, 12)
const day = (n: number) => new Date(T0 + n * DAY).toISOString().slice(0, 10)
const workout = (id: string, n = 0, name = 'W'): Workout => ({ id, name, start: T0 + n * DAY, end: T0 + n * DAY + 36e5, exercises: [], notes: '' })
const food = (id: string, n = 0, name = 'Oats'): FoodEntry => ({ id, date: day(n), meal: 'lunch', name, kcal: 100, p: 1, c: 1, f: 1, fibre: 0, at: T0 + n * DAY })
const weigh = (id: string, n = 0, kg = 80): WeighIn => ({ id, date: day(n), at: T0 + n * DAY, kg, source: 'manual' })
const routine = (id: string, planOrder?: number): Routine => ({ id, name: id, exercises: [], planOrder })

/** An account, with the same rules as the real one: a save is refused when someone else got there first. */
class Account implements Remote {
  docs = new Map<string, Doc & { at: number }>()
  clock = 1
  writes = 0
  before: (() => Promise<void> | void) | null = null
  async changes(since: number) {
    const docs = [...this.docs.values()].filter((d) => d.at > since)
    return { docs: docs.map(({ piece, text, version }) => ({ piece, text, version })), seen: this.clock }
  }
  async save(docs: Doc[]) {
    const hook = this.before
    this.before = null
    await hook?.()
    if (docs.some((d) => (this.docs.get(d.piece)?.version ?? 0) !== d.version)) return false
    this.clock++
    for (const d of docs) this.docs.set(d.piece, { ...d, version: d.version + 1, at: this.clock })
    this.writes += docs.length
    return true
  }
}

class Phone {
  state: State = emptyState()
  agreed: Agreed = newAgreement('me')
  constructor(public account: Account) {}
  set(p: Partial<State>) { this.state = { ...this.state, ...p } }
  async sync() {
    this.agreed = await syncOnce({ get: () => this.state, set: async (p) => this.set(p), saveAgreed: async (a) => { this.agreed = a } }, this.account, this.agreed)
  }
}
const ids = (xs: { id: string }[]) => xs.map((x) => x.id).sort()

describe('saving to an account', () => {
  it('cuts data into pieces and puts it back exactly', () => {
    const s: State = { ...emptyState(), profile, workouts: [workout('a'), workout('b', 30)], foodLog: [food('x'), food('y', 1)], water: { [day(0)]: 500, [day(40)]: 250 }, routines: [routine('z'), routine('a')], healthDays: [{ date: day(0), steps: 5 }] }
    const pieces = split(s)
    expect(Object.keys(pieces)).toContain('workouts.2026-11')
    const back = merge(emptyState(), Object.entries(pieces).map(([piece, text]) => ({ piece, text, how: 'take' as const })))
    expect(stable({ ...emptyState(), ...back })).toBe(stable(s))
    expect(back.routines!.map((r) => r.id)).toEqual(['z', 'a'])
  })

  it('leaves the workout in progress and phone-only settings on the phone', () => {
    const text = JSON.stringify(split({ ...emptyState(), active: workout('live'), settings: { ...emptyState().settings, lastBackupAt: 12345 } }))
    expect(text).not.toContain('live')
    expect(text).not.toContain('12345')
  })

  it('shows up on a second device, and only sends what changed', async () => {
    const account = new Account()
    const [phone, mac] = [new Phone(account), new Phone(account)]
    phone.set({ profile, workouts: [workout('a')], foodLog: [food('x')], routines: [routine('p', 0)] })
    await phone.sync()
    await mac.sync()
    expect(mac.state.profile).toEqual(profile)
    expect(ids(mac.state.workouts)).toEqual(['a'])
    const { writes } = account
    await phone.sync()
    await mac.sync()
    expect(account.writes).toBe(writes)
    mac.set({ foodLog: [...mac.state.foodLog, food('y')] })
    await mac.sync()
    expect(account.writes).toBe(writes + 1)
    await phone.sync()
    expect(ids(phone.state.foodLog)).toEqual(['x', 'y'])
  })

  it('keeps both sides when two devices log on the same day with no signal', async () => {
    const account = new Account()
    const [phone, mac] = [new Phone(account), new Phone(account)]
    phone.set({ foodLog: [food('x')], water: { [day(0)]: 100 } })
    await phone.sync()
    await mac.sync()
    phone.set({ foodLog: [...phone.state.foodLog, food('p')], workouts: [workout('pw')] })
    mac.set({ foodLog: [...mac.state.foodLog, food('m')], workouts: [workout('mw')], water: { ...mac.state.water, [day(1)]: 300 } })
    await phone.sync()
    await mac.sync()
    await phone.sync()
    for (const d of [phone, mac]) {
      expect(ids(d.state.foodLog)).toEqual(['m', 'p', 'x'])
      expect(ids(d.state.workouts)).toEqual(['mw', 'pw'])
      expect(d.state.water).toEqual({ [day(0)]: 100, [day(1)]: 300 })
    }
  })

  it('loses nothing when the other device saves at the very same moment', async () => {
    const account = new Account()
    const [phone, mac] = [new Phone(account), new Phone(account)]
    phone.set({ foodLog: [food('p')] })
    mac.set({ foodLog: [food('m')] })
    account.before = () => mac.sync()
    await phone.sync()
    await mac.sync()
    expect(ids(phone.state.foodLog)).toEqual(['m', 'p'])
    expect(ids(mac.state.foodLog)).toEqual(['m', 'p'])
  })

  it('keeps something logged while a sync is running', async () => {
    const account = new Account()
    const phone = new Phone(account)
    phone.set({ foodLog: [food('a')] })
    account.before = () => phone.set({ foodLog: [...phone.state.foodLog, food('b')] })
    await phone.sync()
    expect(ids(phone.state.foodLog)).toEqual(['a', 'b'])
    expect(unsent(phone.state, phone.agreed)).toHaveLength(1)
    await phone.sync()
    expect(account.docs.get(`foodLog.${day(0)}`)!.text).toContain('"b"')
  })

  it('deletes on every device, including the last thing in a day', async () => {
    const account = new Account()
    const [phone, mac] = [new Phone(account), new Phone(account)]
    phone.set({ profile, foodLog: [food('x'), food('y', 1)] })
    await phone.sync()
    await mac.sync()
    phone.set({ foodLog: phone.state.foodLog.filter((f) => f.id !== 'x') })
    await phone.sync()
    await mac.sync()
    expect(ids(mac.state.foodLog)).toEqual(['y'])
  })

  it('brings everything back when a phone loses its data, instead of deleting the account', async () => {
    const account = new Account()
    const phone = new Phone(account)
    phone.set({ profile, workouts: [workout('a')], foodLog: [food('x')] })
    await phone.sync()
    phone.state = emptyState()
    await phone.sync()
    expect(ids(phone.state.workouts)).toEqual(['a'])
    expect(phone.state.profile).toEqual(profile)
  })

  it('still lets a new person change settings and undo a first weigh-in', async () => {
    const phone = new Phone(new Account())
    phone.set({ weighIns: [weigh('w')] })
    await phone.sync()
    phone.set({ weighIns: [], settings: { ...phone.state.settings, unit: 'lb' } })
    await phone.sync()
    expect(phone.state.weighIns).toEqual([])
    expect(phone.state.settings.unit).toBe('lb')
  })

  it('signing in on a phone that already has data adds to the account and keeps the account plan', async () => {
    const account = new Account()
    const [old, fresh] = [new Phone(account), new Phone(account)]
    old.set({ profile, workouts: [workout('a')], routines: [routine('plan-a', 0), routine('mine')] })
    await old.sync()
    fresh.set({ profile: { ...profile, goal: 'lose' }, workouts: [workout('b')], routines: [routine('plan-b', 0), routine('extra')] })
    await fresh.sync()
    expect(ids(fresh.state.workouts)).toEqual(['a', 'b'])
    expect(fresh.state.profile!.goal).toBe('build')
    expect(ids(fresh.state.routines)).toEqual(['extra', 'mine', 'plan-a'])
    await old.sync()
    expect(ids(old.state.routines)).toEqual(['extra', 'mine', 'plan-a'])
  })

  it('moves a weigh-in between months without doubling it', async () => {
    const account = new Account()
    const [phone, mac] = [new Phone(account), new Phone(account)]
    phone.set({ profile, weighIns: [weigh('w', 0)] })
    await phone.sync()
    await mac.sync()
    phone.set({ weighIns: [{ ...weigh('w', 30) }] })
    mac.set({ weighIns: [...mac.state.weighIns, weigh('other', 1)] })
    await phone.sync()
    await mac.sync()
    await phone.sync()
    for (const d of [phone, mac]) expect(d.state.weighIns.map((w) => [w.id, w.date])).toEqual([['other', day(1)], ['w', day(30)]])
  })

  it('ends up the same everywhere after hundreds of random edits on three devices', async () => {
    let seed = 7
    const rnd = (n: number) => (seed = (seed * 48271) % 2147483647) % n
    for (let round = 0; round < 25; round++) {
      const account = new Account()
      const phones = [new Phone(account), new Phone(account), new Phone(account)]
      phones[0].set({ profile })
      const added = new Set<string>()
      const removed = new Set<string>()
      for (let i = 0; i < 120; i++) {
        const p = phones[rnd(3)]
        const n = rnd(45)
        const id = `${round}-${i}`
        switch (rnd(6)) {
          case 0: p.set({ workouts: [...p.state.workouts, workout(id, n)].sort((a, b) => a.start - b.start) }); added.add(id); break
          case 1: p.set({ foodLog: [...p.state.foodLog, food(id, n)] }); added.add(id); break
          case 2: p.set({ water: { ...p.state.water, [day(n)]: i } }); break
          case 3: {
            const gone = p.state.foodLog[rnd(Math.max(1, p.state.foodLog.length))]
            if (gone) { p.set({ foodLog: p.state.foodLog.filter((f) => f !== gone) }); removed.add(gone.id) }
            break
          }
          default:
            if (rnd(4) === 0) account.before = () => phones[(phones.indexOf(p) + 1) % 3].sync()
            await p.sync()
        }
      }
      for (let i = 0; i < 2; i++) for (const p of phones) await p.sync()
      const all = phones.map((p) => stable(split(p.state)))
      expect(all[1]).toBe(all[0])
      expect(all[2]).toBe(all[0])
      const have = new Set([...ids(phones[0].state.workouts), ...ids(phones[0].state.foodLog)])
      for (const id of added) if (!removed.has(id)) expect(have.has(id), `lost ${id}`).toBe(true)
      expect(have.size).toBe(phones[0].state.workouts.length + phones[0].state.foodLog.length)
    }
  })
})
