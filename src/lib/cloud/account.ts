import { useSyncExternalStore } from 'react'
import { deletePhoto, emptyState, getState, listPhotos, readNote, replaceState, setState, subscribe, writeNote } from '../store'
import type { State } from '../types'
import { hasAccounts } from './config'
import type { User } from './firebase'
import { goToGoogle, type SignInReply } from './signin'
import { newAgreement, syncOnce, unsent, type Agreed } from './sync'

export type { User } from './firebase'
export const cloud = () => import('./firebase')

export interface Account {
  user: User | null
  /** busy covers signing in and syncing. waiting means it will try again by itself. */
  status: 'ok' | 'busy' | 'waiting' | 'stopped'
  problem: string
  syncedAt: number | null
}

let now: Account = { user: null, status: 'ok', problem: '', syncedAt: null }
const watchers = new Set<() => void>()
const update = (p: Partial<Account>) => {
  now = { ...now, ...p }
  watchers.forEach((w) => w())
}
export const getAccount = () => now
export const useAccount = (): Account => useSyncExternalStore((f) => (watchers.add(f), () => watchers.delete(f)), getAccount)

/** Jobs that need the account and run just before signing out. */
const before = new Set<() => Promise<void>>()
export const beforeSignOut = (job: () => Promise<void>) => void before.add(job)

/** Jobs that need the account and run after each successful sync, such as posting a check-in written with no signal. */
const after = new Set<() => Promise<void>>()
export const afterSync = (job: () => Promise<void>) => void after.add(job)

let running: Promise<void> | null = null
let again = false

/** Sends and fetches changes. Never throws: the outcome is in the account's status. */
export function sync(): Promise<void> {
  if (!now.user) return Promise.resolve()
  if (running) {
    again = true
    return running
  }
  running = run().finally(() => {
    running = null
    if (again) {
      again = false
      void sync()
    }
  })
  return running
}

async function run() {
  const user = now.user!
  if (navigator.onLine === false) return update({ status: 'waiting', problem: '' })
  update({ status: 'busy' })
  const work = async () => {
    const fb = await cloud()
    if ((await fb.signedInAs()) !== user.uid) return update({ status: 'stopped', problem: 'Sign in again to keep saving.' })
    const saved = await readNote<Agreed>('agreed')
    const agreed = await syncOnce(
      { get: getState, set: setState, saveAgreed: (a) => writeNote('agreed', a) },
      fb.remoteFor(user.uid), saved?.uid === user.uid ? saved : newAgreement(user.uid),
    )
    update({ syncedAt: agreed.syncedAt })
    for (const job of after) await job()
    update({ status: 'ok', problem: '' })
  }
  try {
    // One window at a time.
    await (navigator.locks ? navigator.locks.request('forge-sync', work) : work())
  } catch (e) {
    console.warn('Sync failed', e)
    const { text, later } = await cloud().then((fb) => fb.explain(e), () => ({ text: "Can't reach your account. Check your connection.", later: true }))
    update({ status: later ? 'waiting' : 'stopped', problem: text })
  }
}

let timer = 0
const soon = (ms = 2500) => {
  clearTimeout(timer)
  timer = window.setTimeout(() => void sync(), ms)
}

const LOCAL_ONLY: (keyof State)[] = ['active', 'rest']

/** Runs once as the app opens. */
export async function startAccount(reply: SignInReply | null) {
  if (!hasAccounts) return
  const user = await readNote<User>('account')
  if (user) update({ user, syncedAt: (await readNote<Agreed>('agreed'))?.syncedAt ?? null })

  let last = getState()
  subscribe(() => {
    const s = getState()
    const changed = (Object.keys(s) as (keyof State)[]).some((k) => s[k] !== last[k] && !LOCAL_ONLY.includes(k))
    last = s
    if (changed && now.user) soon()
  })
  document.addEventListener('visibilitychange', () => {
    clearTimeout(timer)
    void sync()
  })
  window.addEventListener('online', () => void sync())
  setInterval(() => {
    if (document.visibilityState === 'visible' && (now.status === 'waiting' || Date.now() - (now.syncedAt ?? 0) > 180_000)) void sync()
  }, 60_000)

  if (reply) await finishSignIn(reply)
  else void sync()
}

async function finishSignIn(reply: SignInReply) {
  if ('error' in reply) {
    update({ problem: reply.error })
    return void sync()
  }
  const before = now.user
  update({ status: 'busy', problem: '' })
  try {
    const fb = await cloud()
    const user = await fb.signIn(reply.idToken)
    if (before && before.uid !== user.uid) {
      await fb.leave()
      return update({ status: 'stopped', problem: `This phone holds data for ${before.email}. Sign in with that account, or sign out of it first.` })
    }
    if (reply.purpose === 'delete') {
      if (!before) return update({ status: 'ok' })
      await fb.deleteAccount(user.uid, getState().group?.id ?? null)
      await forget()
      return update({ user: null, status: 'ok', syncedAt: null, problem: 'Your account is deleted. What was on this phone is still here.' })
    }
    await writeNote('account', user)
    update({ user })
    await sync()
  } catch (e) {
    console.warn('Sign-in failed', e)
    const { text } = await cloud().then((fb) => fb.explain(e), () => ({ text: "Can't reach Google. Check your connection." }))
    update({ status: before ? 'stopped' : 'ok', problem: text })
  }
}

const forget = async () => {
  await writeNote('account', null)
  await writeNote('agreed', null)
  if (getState().group) await setState({ group: null })
}

/** How many things on this phone the account doesn't have yet. */
export async function unsaved(): Promise<number> {
  const agreed = await readNote<Agreed>('agreed')
  return now.user ? unsent(getState(), agreed ?? newAgreement(now.user.uid)).length : 0
}

/** Clears this phone, ready for someone else. Everything stays in the account except progress photos. */
export async function signOut() {
  update({ status: 'busy' })
  const fb = await cloud()
  for (const job of before) await job()
  await fb.leave()
  update({ user: null, status: 'ok', problem: '', syncedAt: null })
  await forget()
  for (const p of await listPhotos()) await deletePhoto(p.id)
  const { unit, theme } = getState().settings
  const empty = emptyState()
  await replaceState({ ...empty, settings: { ...empty.settings, unit, theme } })
}

export const signIn = () => goToGoogle('sign-in', now.user?.email)
export const signInToDelete = () => goToGoogle('delete', now.user?.email)
export const clearProblem = () => update({ problem: '' })
