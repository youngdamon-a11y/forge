import type { HealthDay } from '../types'
import { addDays, dayKey } from '../util'

export interface ShortcutData {
  day: HealthDay
  kg: number | null
}

const number = (text: string): number | null => {
  // Shortcuts prints numbers for the phone's region: 8,214 or 8.214 or 7,5.
  const raw = text.match(/-?\d[\d.,  ]*/)?.[0].replace(/[  ]/g, '').replace(/[.,]$/, '')
  if (!raw) return null
  const thousands = /^\d{1,3}([.,]\d{3})+$/.test(raw)
  const n = Number(thousands ? raw.replace(/[.,]/g, '') : raw.replace(/,(?=\d{3}(\D|$))/g, '').replace(',', '.'))
  return Number.isFinite(n) ? n : null
}

const small = (text: string): number | null => {
  const raw = text.match(/\d+(?:[.,]\d+)?/)?.[0]
  return raw ? Number(raw.replace(',', '.')) : null
}

/**
 * Reads the text that the Apple Shortcut copies, one "name: value" per line.
 * Names are matched loosely, because people type them by hand when they build the shortcut.
 */
export function parseShortcut(text: string, today = dayKey()): ShortcutData | null {
  const day: HealthDay = { date: today }
  let kg: number | null = null
  let found = 0
  for (const line of text.split(/[\n;]+/)) {
    const m = line.match(/^\s*([a-z ]+?)\s*[:=]\s*(.+)$/i)
    if (!m) continue
    const name = m[1].toLowerCase()
    const value = m[2]
    if (/date|day/.test(name)) {
      if (/yesterday/i.test(value)) day.date = addDays(today, -1)
      else if (/^\d{4}-\d{2}-\d{2}/.test(value)) day.date = value.slice(0, 10)
      continue
    }
    let n: number | null
    if (/step/.test(name)) {
      n = number(value)
      if (n !== null) day.steps = Math.round(n)
    } else if (/energy|calor|kcal/.test(name)) {
      n = number(value)
      if (n !== null) day.activeKcal = Math.round(/kj/i.test(value) ? n / 4.184 : n)
    } else if (/sleep/.test(name)) {
      const parts = value.match(/(\d+)\s*(?:h|:)\s*(?:r|rs|ours?)?\s*(\d+)?/i)
      n = parts ? Number(parts[1]) + Number(parts[2] ?? 0) / 60 : small(value)
      if (n !== null) day.sleepH = Math.round((n > 24 ? n / (n > 1440 ? 3600 : 60) : n) * 10) / 10
    } else if (/hrv|variab/.test(name)) {
      n = small(value)
      if (n !== null) day.hrv = Math.round(n)
    } else if (/heart|pulse|rhr/.test(name)) {
      n = small(value)
      if (n !== null) day.restingHr = Math.round(n)
    } else if (/weight|mass/.test(name)) {
      n = small(value)
      if (n !== null) kg = /lb|pound/i.test(value) ? n * 0.45359237 : n
    } else continue
    if (n !== null) found++
  }
  return found ? { day, kg } : null
}
