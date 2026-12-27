import type { HealthDay, HealthWorkout } from '../types'

/** Finds export.xml in the zip that Apple Health makes, and streams it without loading the whole file. */
async function openExport(file: File): Promise<{ stream: ReadableStream<Uint8Array>; size: number }> {
  if (/\.xml$/i.test(file.name)) return { stream: file.stream(), size: file.size }
  const tail = new DataView(await file.slice(Math.max(0, file.size - 66000)).arrayBuffer())
  let end = -1
  for (let i = tail.byteLength - 22; i >= 0; i--) {
    if (tail.getUint32(i, true) === 0x06054b50) {
      end = i
      break
    }
  }
  if (end < 0) throw new Error("That isn't a zip file. Choose the export.zip that Apple Health made.")
  const size = tail.getUint32(end + 12, true)
  const offset = tail.getUint32(end + 16, true)
  if (offset === 0xffffffff) throw new Error('This export is too big to read here. Unzip it in Files, then choose export.xml.')
  const dir = new DataView(await file.slice(offset, offset + size).arrayBuffer())
  const names = new TextDecoder()
  for (let p = 0; p + 46 <= dir.byteLength && dir.getUint32(p, true) === 0x02014b50; ) {
    const method = dir.getUint16(p + 10, true)
    const packed = dir.getUint32(p + 20, true)
    const full = dir.getUint32(p + 24, true)
    const nameLen = dir.getUint16(p + 28, true)
    const skip = dir.getUint16(p + 30, true) + dir.getUint16(p + 32, true)
    const at = dir.getUint32(p + 42, true)
    const name = names.decode(new Uint8Array(dir.buffer, p + 46, nameLen))
    // Apple translates the file name, so go by the folder and skip the clinical (CDA) copy.
    if (/^apple_health_export\/[^/]+\.xml$/i.test(name) && !/cda/i.test(name)) {
      const head = new DataView(await file.slice(at, at + 30).arrayBuffer())
      const start = at + 30 + head.getUint16(26, true) + head.getUint16(28, true)
      const body = file.slice(start, start + packed)
      const stream = method === 0
        ? body.stream()
        : body.stream().pipeThrough(new DecompressionStream('deflate-raw') as ReadableWritablePair<Uint8Array, Uint8Array>)
      return { stream, size: full }
    }
    p += 46 + nameLen + skip
  }
  throw new Error("There's no Apple Health data in that zip.")
}

export interface HealthImport {
  days: HealthDay[]
  weights: { id: string; at: number; kg: number }[]
  workouts: HealthWorkout[]
}

const attr = (tag: string, name: string): string | undefined => {
  const at = tag.indexOf(` ${name}="`)
  if (at < 0) return undefined
  const from = at + name.length + 3
  return tag.slice(from, tag.indexOf('"', from))
}

/** Things the iPhone app saved to Health itself, which are already in the log. */
const mine = (tag: string) => attr(tag, 'sourceName') === 'Forge'

/** Apple writes "2024-05-01 08:30:00 +0100"; browsers want a T and a colon. */
const time = (s: string): number =>
  Date.parse(s.replace(/^(\S+) (\S+) ([+-]\d{2})(\d{2})$/, '$1T$2$3:$4'))

export async function importHealthExport(file: File, onProgress: (share: number) => void): Promise<HealthImport> {
  const { stream, size } = await openExport(file)
  // A phone and a watch both count steps, so keep each source apart and use the bigger one per day.
  const bySource = { steps: new Map<string, number>(), kcal: new Map<string, number>() }
  const averages = { restingHr: new Map<string, number[]>(), hrv: new Map<string, number[]>() }
  const sleep = new Map<string, [number, number][]>()
  const weights: HealthImport['weights'] = []
  const workouts: HealthWorkout[] = []

  const record = (tag: string) => {
    const type = attr(tag, 'type')
    const start = attr(tag, 'startDate')
    if (!type || !start || mine(tag)) return
    const day = start.slice(0, 10)
    const value = attr(tag, 'value')
    const n = Number(value)
    const add = (map: Map<string, number>, v: number) => {
      const key = `${day}|${attr(tag, 'sourceName')}`
      map.set(key, (map.get(key) ?? 0) + v)
    }
    const push = (map: Map<string, number[]>) => map.set(day, [...(map.get(day) ?? []), n])
    if (type === 'HKQuantityTypeIdentifierStepCount') add(bySource.steps, n)
    else if (type === 'HKQuantityTypeIdentifierActiveEnergyBurned') add(bySource.kcal, attr(tag, 'unit') === 'kJ' ? n / 4.184 : n)
    else if (type === 'HKQuantityTypeIdentifierRestingHeartRate') push(averages.restingHr)
    else if (type === 'HKQuantityTypeIdentifierHeartRateVariabilitySDNN') push(averages.hrv)
    else if (type === 'HKQuantityTypeIdentifierBodyMass') {
      const unit = attr(tag, 'unit')
      const kg = unit === 'lb' ? n * 0.45359237 : unit === 'g' ? n / 1000 : unit === 'st' ? n * 6.35029318 : n
      const at = time(start)
      if (kg > 20 && kg < 400) weights.push({ id: `hk:${at}`, at, kg })
    } else if (type === 'HKCategoryTypeIdentifierSleepAnalysis' && value?.includes('Asleep')) {
      const end = attr(tag, 'endDate')
      // Sleep belongs to the day you wake up.
      if (end) sleep.set(end.slice(0, 10), [...(sleep.get(end.slice(0, 10)) ?? []), [time(start), time(end)]])
    }
  }

  const workout = (tag: string) => {
    const start = attr(tag, 'startDate')
    const end = attr(tag, 'endDate')
    if (!start || !end || mine(tag)) return
    const energy = Number(attr(tag, 'totalEnergyBurned')) || undefined
    const distance = Number(attr(tag, 'totalDistance')) || undefined
    const miles = attr(tag, 'totalDistanceUnit') === 'mi'
    workouts.push({
      id: `hk:${time(start)}`, start: time(start), end: time(end),
      type: (attr(tag, 'workoutActivityType') ?? '').replace('HKWorkoutActivityType', '').replace(/([a-z])([A-Z])/g, '$1 $2') || 'Workout',
      kcal: energy && Math.round(energy), metres: distance && Math.round(distance * (miles ? 1609.344 : 1000)),
    })
  }

  const reader = stream.getReader()
  const decoder = new TextDecoder()
  let buffer = ''
  let read = 0
  let painted = 0
  for (;;) {
    const { done, value } = await reader.read()
    if (value) {
      read += value.length
      buffer += decoder.decode(value, { stream: true })
    }
    let at = 0
    for (;;) {
      const open = buffer.indexOf('<', at)
      if (open < 0) {
        at = buffer.length
        break
      }
      const close = buffer.indexOf('>', open)
      if (close < 0) {
        at = open
        break
      }
      if (buffer.startsWith('<Record ', open)) record(buffer.slice(open, close))
      else if (buffer.startsWith('<Workout ', open)) workout(buffer.slice(open, close))
      at = close + 1
    }
    buffer = buffer.slice(at)
    if (done) break
    if (performance.now() - painted > 120) {
      onProgress(size ? Math.min(0.99, read / size) : 0)
      await new Promise((r) => setTimeout(r))
      painted = performance.now()
    }
  }
  onProgress(1)

  const days = new Map<string, HealthDay>()
  const day = (date: string) => {
    if (!days.has(date)) days.set(date, { date })
    return days.get(date)!
  }
  for (const [key, n] of bySource.steps) {
    const d = day(key.slice(0, 10))
    d.steps = Math.max(d.steps ?? 0, Math.round(n))
  }
  for (const [key, n] of bySource.kcal) {
    const d = day(key.slice(0, 10))
    d.activeKcal = Math.max(d.activeKcal ?? 0, Math.round(n))
  }
  for (const name of ['restingHr', 'hrv'] as const) {
    for (const [date, xs] of averages[name]) day(date)[name] = Math.round(xs.reduce((a, b) => a + b, 0) / xs.length)
  }
  for (const [date, spans] of sleep) day(date).sleepH = Math.round((unionMs(spans) / 3.6e6) * 10) / 10
  return { days: [...days.values()].sort((a, b) => a.date.localeCompare(b.date)), weights, workouts }
}

/** Total time covered, counting overlaps once. */
export function unionMs(spans: [number, number][]): number {
  let total = 0
  let until = -Infinity
  for (const [a, b] of [...spans].sort((x, y) => x[0] - y[0])) {
    if (b <= until) continue
    total += b - Math.max(a, until)
    until = b
  }
  return total
}
