import type { Unit } from './types'

export const uid = (): string =>
  Date.now().toString(36) + Math.random().toString(36).slice(2, 8)

const pad = (n: number) => String(n).padStart(2, '0')

/** Local calendar date as YYYY-MM-DD. */
export function dayKey(d: Date | number = Date.now()): string {
  const x = typeof d === 'number' ? new Date(d) : d
  return `${x.getFullYear()}-${pad(x.getMonth() + 1)}-${pad(x.getDate())}`
}

/** Noon, so that adding days never lands on the wrong date when clocks change. */
export function fromKey(key: string): Date {
  const [y, m, d] = key.split('-').map(Number)
  return new Date(y, m - 1, d, 12)
}

export function addDays(key: string, n: number): string {
  const d = fromKey(key)
  d.setDate(d.getDate() + n)
  return dayKey(d)
}

export function daysBetween(a: string, b: string): number {
  return Math.round((fromKey(b).getTime() - fromKey(a).getTime()) / 864e5)
}

/** Monday of the week that contains this date. */
export function weekStart(key: string): string {
  const d = fromKey(key)
  return addDays(key, -((d.getDay() + 6) % 7))
}

export function dayLabel(key: string, today = dayKey()): string {
  const n = daysBetween(key, today)
  if (n === 0) return 'Today'
  if (n === 1) return 'Yesterday'
  if (n === -1) return 'Tomorrow'
  return fromKey(key).toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' })
}

export const shortDate = (key: string): string =>
  fromKey(key).toLocaleDateString(undefined, { day: 'numeric', month: 'short' })

export function clock(totalSecs: number): string {
  const s = Math.max(0, Math.round(totalSecs))
  const h = Math.floor(s / 3600)
  const m = Math.floor((s % 3600) / 60)
  return h ? `${h}:${pad(m)}:${pad(s % 60)}` : `${m}:${pad(s % 60)}`
}

export function duration(ms: number): string {
  const m = Math.round(ms / 60000)
  return m < 60 ? `${m} min` : `${Math.floor(m / 60)}h ${m % 60}m`
}

/** Reads "1:30" as 90 seconds and "90" as 90 seconds. */
export function parseClock(text: string): number | null {
  const parts = text.trim().split(':').map(Number)
  if (!text.trim() || parts.some((n) => !Number.isFinite(n) || n < 0)) return null
  return parts.reduce((total, n) => total * 60 + n, 0)
}

const LB = 0.45359237

export const toUnit = (kg: number, unit: Unit): number => (unit === 'lb' ? kg / LB : kg)
export const toKg = (value: number, unit: Unit): number => (unit === 'lb' ? value * LB : value)

/** At most `dp` decimals, with no trailing zeros. */
export const trim = (n: number, dp = 1): string => String(+n.toFixed(dp))

export const fmtKg = (kg: number, unit: Unit, dp = 1): string => trim(toUnit(kg, unit), dp)

/** Accepts a decimal comma, which some phone keyboards offer instead of a point. */
export function parseNum(text: string): number | null {
  const n = Number(text.replace(',', '.').trim())
  return text.trim() !== '' && Number.isFinite(n) && n >= 0 ? n : null
}

export const sum = (xs: number[]): number => xs.reduce((a, b) => a + b, 0)
export const mean = (xs: number[]): number => (xs.length ? sum(xs) / xs.length : 0)
export const clamp = (n: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, n))
export const plural = (n: number, one: string, many = one + 's'): string => `${n.toLocaleString()} ${n === 1 ? one : many}`
