import { describe, expect, it } from 'vitest'
import { checkInDue, lastWeek } from '../src/lib/checkin'
import { mergeClasses, readClasses, readWhen, sessions } from '../src/lib/classes'
import { readReply } from '../src/lib/cloud/signin'
import { emptyState } from '../src/lib/store'
import type { CheckIn, GymClass, State } from '../src/lib/types'
import { dayKey, fromKey } from '../src/lib/util'

const at = (y: number, m: number, d: number, h = 18, min = 0) => new Date(y, m - 1, d, h, min).getTime()
const cls = (o: Partial<GymClass> = {}): GymClass => ({ id: 'spin', name: 'Spin', start: at(2026, 12, 1), mins: 45, weekly: false, source: 'manual', ...o })

describe('gym classes', () => {
  it('reads the ways an iPhone writes dates', () => {
    const want = at(2026, 12, 29)
    for (const t of ['2026-12-29 18:00', '29 Dec 2026 at 18:00', '29 December 2026 at 6:00 pm', 'Dec 29, 2026 at 6:00 PM', '29/12/2026, 18:00', '29.12.2026, 18:00', 'Tuesday 29 December 2026 at 18:00', '29 Dec 2026 at 18:00:00'])
      expect(readWhen(t), t).toBe(want)
    expect(readWhen('Dec 29, 2026 at 12:15 AM')).toBe(at(2026, 12, 29, 0, 15))
    expect(readWhen('2026-12-29T18:00:00Z')).toBe(Date.UTC(2026, 11, 29, 18))
    for (const t of ['Spin', '18:00', '45', '2026-12-29', '99/99/2026 18:00', 'Body Pump 2']) expect(readWhen(t), t).toBeNull()
  })
  it('reads a list of classes and ignores the rest', () => {
    const got = readClasses('Spin | 29 Dec 2026 at 18:00 | 29 Dec 2026 at 18:45\nclass: Body Pump | 2026-12-30 07:15 | 2026-12-30 08:00\nYoga | 31 Dec 2026 at 09:00\nsomething else\nsteps: 8000\nSpin | 29 Dec 2026 at 18:00 | 29 Dec 2026 at 18:45')
    expect(got.map((c) => [c.name, c.start, c.mins])).toEqual([['Spin', at(2026, 12, 29), 45], ['Body Pump', at(2026, 12, 30, 7, 15), 45], ['Yoga', at(2026, 12, 31, 9), 60]])
  })
  it('drops cancelled classes but keeps past ones and your own', () => {
    const now = at(2026, 12, 28)
    const old = cls({ id: 'old', start: at(2026, 12, 20), source: 'calendar' })
    const off = cls({ id: 'off', start: at(2026, 12, 30), source: 'calendar' })
    expect(mergeClasses([old, off, cls({ weekly: true })], readClasses('Yoga | 2026-12-31 09:00'), now).map((c) => c.name + c.id.slice(0, 3))).toEqual(['Spinspi', 'Spinold', 'Yogacal'])
  })
  it('repeats weekly at the same time of day', () => {
    const all = sessions([cls({ start: at(2026, 3, 18), weekly: true })], '2026-03-01', '2026-04-05')
    expect(all.map((x) => x.date)).toEqual(['2026-03-18', '2026-03-25', '2026-04-01'])
    expect(all.every((x) => new Date(x.start).getHours() === 18)).toBe(true)
  })
})

describe('Monday check-in', () => {
  const s = (o: Partial<State> = {}): State => ({ ...emptyState(), group: { id: 'g', name: 'Crew', joined: '2026-12-16' }, ...o })
  const done = (id: string) => ({ id }) as CheckIn
  it('is due from Monday until you have done it', () => {
    expect(checkInDue(s(), '2026-12-20')).toBe(false) // joined midweek
    expect(checkInDue(s(), '2026-12-21')).toBe(true)
    expect(checkInDue(s({ checkIns: [done('2026-12-21')] }), '2026-12-27')).toBe(false)
    expect(checkInDue(s({ checkIns: [done('2026-12-21')] }), '2026-12-28')).toBe(true)
    expect(checkInDue(s({ group: null }), '2026-12-28')).toBe(false)
  })
  it('adds up the week before', () => {
    const w = (day: string) => ({ id: day, name: 'W', start: fromKey(day).getTime(), end: null, exercises: [], notes: '' })
    const kg = (date: string, n: number) => ({ id: date, date, at: fromKey(date).getTime(), kg: n, source: 'manual' as const })
    const state = s({
      workouts: ['2026-12-20', '2026-12-21', '2026-12-27', '2026-12-28'].map(w),
      classes: [cls({ start: at(2026, 12, 1), weekly: true })],
      healthWorkouts: [{ id: 'class:spin:2026-12-22', start: 0, end: 0, type: 'Spin' }],
      weighIns: [kg('2026-12-19', 80), kg('2026-12-26', 79)],
    })
    const week = lastWeek(state, '2026-12-30')
    expect(week).toMatchObject({ monday: '2026-12-28', from: '2026-12-21', workouts: 2, attended: ['Spin'] })
    expect(week.change).toBeLessThan(0)
    expect(lastWeek(s(), '2026-12-30')).toMatchObject({ workouts: 0, attended: [], change: null, planned: null })
  })
  it('counts Quick Blasts as extras, not as plan workouts', () => {
    const lift = (blast?: boolean) => ({ id: 'e', exerciseId: 'curl-db', notes: '', restSec: 45, repLo: 12, repHi: 15, sets: [], ...(blast && { blast }) })
    const done = (id: string, name: string, exercises: ReturnType<typeof lift>[]) => ({ id, name, start: at(2026, 12, 22), end: at(2026, 12, 22, 19), notes: '', exercises })
    const week = lastWeek({ ...emptyState(), workouts: [done('1', 'Upper A', [lift(), lift(true)]), done('2', 'Abs Blast', [lift(true)])] }, '2026-12-30')
    expect(week).toMatchObject({ workouts: 1, attended: ['Abs Blast'] })
  })
})

describe('coming back from Google', () => {
  const token = (nonce: string) => `h.${btoa(JSON.stringify({ sub: '1', nonce })).replace(/\+/g, '-').replace(/\//g, '_').replace(/=/g, '')}.s`
  const asked = JSON.stringify({ state: 's1', nonce: 'n1', purpose: 'sign-in', at: 1000 })
  it('accepts only the answer it asked for', () => {
    expect(readReply('#/food?d=2026-01-01', asked, 2000)).toBeNull()
    expect(readReply(`#state=s1&id_token=${token('n1')}`, asked, 2000)).toMatchObject({ purpose: 'sign-in' })
    for (const [hash, saved, now] of [[`#state=zz&id_token=${token('n1')}`, asked, 2000], [`#state=s1&id_token=${token('zz')}`, asked, 2000], [`#state=s1&id_token=${token('n1')}`, null, 2000], [`#state=s1&id_token=${token('n1')}`, asked, 1e9], ['#state=s1&id_token=junk', asked, 2000]] as const)
      expect(readReply(hash, saved, now)).toEqual({ error: "That sign-in didn't match this phone. Try again." })
    expect(readReply('#state=s1&error=access_denied', asked, 2000)).toEqual({ error: 'Sign-in was cancelled.' })
  })
})

it('dayKey and the week line up on a Monday', () => expect(dayKey(fromKey('2026-12-28'))).toBe('2026-12-28'))
