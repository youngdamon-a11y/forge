import { useSyncExternalStore } from 'react'
import type { State } from './types'

const usesPounds = () => typeof navigator !== 'undefined' && /^en-(US|LR)$/i.test(navigator.language || '')

export function emptyState(): State {
  return {
    profile: null,
    settings: {
      unit: usesPounds() ? 'lb' : 'kg',
      theme: 'system',
      restSec: 120,
      autoRest: true,
      sound: true,
      barKg: 20,
      waterMl: 2500,
      healthConnected: false,
      healthSyncedAt: null,
      lastBackupAt: null,
      backupSkipped: null,
    },
    targets: null,
    active: null,
    rest: null,
    workouts: [],
    routines: [],
    customExercises: [],
    foods: [],
    foodLog: [],
    savedMeals: [],
    water: {},
    weighIns: [],
    measurements: [],
    healthDays: [],
    healthWorkouts: [],
    music: [],
    checkIns: [],
    classes: [],
    group: null,
  }
}

export interface Photo {
  id: string
  date: string
  blob: Blob
}

const DB = 'forge'
let dbPromise: Promise<IDBDatabase> | null = null

function db(): Promise<IDBDatabase> {
  dbPromise ??= new Promise((resolve, reject) => {
    const req = indexedDB.open(DB, 1)
    req.onupgradeneeded = () => {
      req.result.createObjectStore('kv')
      req.result.createObjectStore('photos', { keyPath: 'id' })
    }
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => {
      dbPromise = null
      reject(req.error)
    }
  })
  return dbPromise
}

async function run<T>(
  store: 'kv' | 'photos',
  mode: IDBTransactionMode,
  fn: (s: IDBObjectStore) => IDBRequest<T> | void,
): Promise<T | undefined> {
  const tx = (await db()).transaction(store, mode)
  const req = fn(tx.objectStore(store))
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve(req ? req.result : undefined)
    tx.onabort = tx.onerror = () => reject(tx.error)
  })
}

let state: State = emptyState()
const listeners = new Set<() => void>()
let onSaveError: (e: unknown) => void = () => {}

export const setSaveErrorHandler = (fn: (e: unknown) => void) => {
  onSaveError = fn
}

export const getState = (): State => state

export async function loadState(): Promise<void> {
  const base = emptyState()
  const saved: Partial<State> = {}
  await run('kv', 'readonly', (s) => {
    for (const key of Object.keys(base) as (keyof State)[]) {
      const req = s.get(key)
      req.onsuccess = () => {
        if (req.result !== undefined) (saved as Record<string, unknown>)[key] = req.result
      }
    }
  })
  state = { ...base, ...saved, settings: { ...base.settings, ...saved.settings } }
  listeners.forEach((l) => l())
}

/** Applies the change at once, then saves only the parts that changed. */
export function setState(patch: Partial<State> | ((s: State) => Partial<State>)): Promise<void> {
  const change = typeof patch === 'function' ? patch(state) : patch
  const keys = (Object.keys(change) as (keyof State)[]).filter((k) => change[k] !== state[k])
  if (!keys.length) return Promise.resolve()
  state = { ...state, ...change }
  const snapshot = state
  listeners.forEach((l) => l())
  return run('kv', 'readwrite', (s) => {
    for (const k of keys) s.put(snapshot[k], k)
  }).then(
    () => others?.postMessage('changed'),
    (e) => onSaveError(e),
  )
}

export async function replaceState(next: State): Promise<void> {
  await run('kv', 'readwrite', (s) => {
    for (const k of Object.keys(next) as (keyof State)[]) s.put(next[k], k)
  })
  state = next
  listeners.forEach((l) => l())
  others?.postMessage('changed')
}

/** Small records kept next to the data that aren't part of it, such as what has been synced. */
export const readNote = <T,>(key: string) => run<T>('kv', 'readonly', (s) => s.get(`_${key}`))
export const writeNote = (key: string, value: unknown) => run('kv', 'readwrite', (s) => (value === null ? s.delete(`_${key}`) : s.put(value, `_${key}`)) as IDBRequest)

// With Forge open in two windows, a change in one reaches the other. Otherwise the second would save over it.
const others = typeof window !== 'undefined' && 'BroadcastChannel' in window ? new BroadcastChannel('forge') : null
if (others) others.onmessage = () => void loadState()

export const subscribe = (fn: () => void) => {
  listeners.add(fn)
  return () => listeners.delete(fn)
}

/** Select stored values only. Work out anything derived in the component, or it re-renders forever. */
export function useStore<T>(select: (s: State) => T): T {
  return useSyncExternalStore(subscribe, () => select(state))
}

export const listPhotos = async (): Promise<Photo[]> =>
  ((await run<Photo[]>('photos', 'readonly', (s) => s.getAll())) ?? []).sort((a, b) => a.date.localeCompare(b.date))
export const savePhoto = (p: Photo) => run('photos', 'readwrite', (s) => s.put(p))
export const deletePhoto = (id: string) => run('photos', 'readwrite', (s) => s.delete(id))
