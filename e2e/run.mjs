// Walks through the built app at iPhone size and fails on any broken step or console error.
// Usage: npm run build && npm run e2e
// SHOTS=folder saves screenshots. SLOW=4 runs at a quarter of the speed, like an older phone. APP_URL=https://... tests a copy that's already online.
import { spawn } from 'node:child_process'
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const { chromium, devices } = createRequire(import.meta.url)('playwright')
const shots = process.env.SHOTS
if (shots) mkdirSync(shots, { recursive: true })
const PORT = 4399
const URL_ = process.env.APP_URL ?? `http://localhost:${PORT}/`

/** An EAN-13 barcode as a still video, so the camera path runs for real. */
function barcodeVideo(code) {
  const L = ['0001101', '0011001', '0010011', '0111101', '0100011', '0110001', '0101111', '0111011', '0110111', '0001011']
  const G = L.map((s) => [...s].reverse().map((b) => 1 - b).join(''))
  const R = L.map((s) => [...s].map((b) => 1 - b).join(''))
  const PAR = ['LLLLLL', 'LLGLGG', 'LLGGLG', 'LLGGGL', 'LGLLGG', 'LGGLLG', 'LGGGLL', 'LGLGLG', 'LGLGGL', 'LGGLGL'][+code[0]]
  const bits = '101' + [...code.slice(1, 7)].map((d, i) => (PAR[i] === 'L' ? L : G)[+d]).join('') + '01010' + [...code.slice(7)].map((d) => R[+d]).join('') + '101'
  const [w, h, unit] = [640, 480, 4]
  const left = (w - bits.length * unit) >> 1
  const y = Buffer.alloc(w * h, 235)
  for (let r = 140; r < 340; r++) for (let i = 0; i < bits.length * unit; i++) if (bits[(i / unit) | 0] === '1') y[r * w + left + i] = 16
  const frame = Buffer.concat([Buffer.from('FRAME\n'), y, Buffer.alloc((w * h) / 2, 128)])
  const file = join(mkdtempSync(join(tmpdir(), 'forge-')), 'code.y4m')
  writeFileSync(file, Buffer.concat([Buffer.from(`YUV4MPEG2 W${w} H${h} F10:1 Ip A1:1 C420\n`), ...Array(10).fill(frame)]))
  return file
}

const server = process.env.APP_URL ? null : spawn('npx', ['vite', 'preview', '--port', String(PORT), '--strictPort', '--bypass-lock'], { stdio: 'ignore', detached: true })
const browser = await chromium.launch({
  args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', `--use-file-for-fake-video-capture=${barcodeVideo('5000159461122')}`],
})
const errors = []
let step = 'start'
const say = (s) => { step = s; console.log('·', s) }

async function open(scheme = 'dark') {
  const ctx = await browser.newContext({ ...devices['iPhone 15'], defaultBrowserType: undefined, colorScheme: scheme, permissions: ['camera', 'clipboard-read', 'clipboard-write', 'notifications'], locale: 'en-GB', timezoneId: 'Europe/London' })
  await ctx.route('https://*.openfoodfacts.org/**', async (r) => {
    const product = { code: '5000159461122', product_name: 'Test Bar', brands: 'Acme', serving_quantity: 50, serving_size: '50 g', nutriments: { 'energy-kcal_100g': 480, proteins_100g: 9, carbohydrates_100g: 60, fat_100g: 23, fiber_100g: 2 } }
    const url = r.request().url()
    if (url.includes('/product/')) return r.fulfill({ json: { product }, headers: { 'access-control-allow-origin': '*' } })
    if (url.includes('q=slow')) await new Promise((done) => setTimeout(done, 700))
    if (url.includes('q=fail')) return r.fulfill({ status: 503, body: 'down', headers: { 'access-control-allow-origin': '*' } })
    return r.fulfill({ json: { hits: [{ ...product, brands: ['xx:acme'] }, { code: '2', nutriments: {} }] }, headers: { 'access-control-allow-origin': '*' } })
  })
  const page = await ctx.newPage()
  page.setDefaultTimeout(process.env.SLOW ? 20000 : 8000)
  if (process.env.SLOW) await (await ctx.newCDPSession(page)).send('Emulation.setCPUThrottlingRate', { rate: Number(process.env.SLOW) })
  page.on('pageerror', (e) => errors.push(`${step}: ${e.message}`))
  page.on('console', (m) => m.type() === 'error' && !/503/.test(m.text()) && errors.push(`${step}: ${m.text()}`))
  return page
}

const page = await open()
const btn = (name, exact = false) => page.getByRole('button', { name, exact })
/** Lets a toast fade before a screenshot. */
const settle = () => (shots ? page.waitForTimeout(3300) : null)
const shot = async (name, full = false) => shots && page.screenshot({ path: `${shots}/${name}.png`, fullPage: full })
const check = (ok, text) => { if (!ok) throw new Error(`${step}: ${text}`) }
const sees = (text) => page.getByText(text).first().waitFor()
/** Nothing may scroll sideways on a phone. */
const fits = async () => {
  const over = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)
  check(over <= 0, `page is ${over}px too wide at ${page.url()}`)
}

try {
  for (let i = 0; ; i++) {
    try { await page.goto(URL_); break } catch (e) { if (i > 40) throw e; await new Promise((r) => setTimeout(r, 200)) }
  }

  say('first run')
  await sees('Ready when you are')
  await shot('01-first-run')
  await btn('Set my goal').first().click()
  await btn(/Build muscle/).click()
  await shot('02-goal')
  await btn('Continue').click()
  await btn('4', true).click()
  await shot('03-training', true)
  await btn('Continue').click()
  check(await btn('Continue').isDisabled(), 'can continue without age, height and weight')
  await page.getByLabel('Age').fill('34')
  await page.getByLabel('Height').fill('180')
  await page.getByLabel('Weight now').fill('82,5')
  await page.getByLabel('Goal weight').fill('86')
  await fits()
  await btn('Continue').click()
  await shot('04-targets', true)
  await btn('Start using Forge').click()

  say('workout')
  await sees('Upper A')
  await btn('Start', true).click()
  await sees('First time.')
  await page.getByLabel('Done, set 1').first().click()
  await sees('Add your reps first.')
  await page.getByLabel('Weight, set 1').first().fill('60')
  await page.getByLabel('Reps, set 1').first().fill('10')
  await page.getByLabel('Done, set 1').first().click()
  await page.getByRole('timer').waitFor()
  await btn('15 seconds more').click()
  await page.getByLabel('Weight, set 2').first().fill('60')
  await page.getByLabel('Reps, set 2').first().fill('9')
  await page.getByLabel('Done, set 2').first().click()
  await fits()
  await settle()
  await shot('05-workout')
  await btn('Options for Bench Press (Barbell)').click()
  await btn(/Add warm-up sets/).click()
  const warm = await page.getByLabel('Weight, warm-up set').evaluateAll((els) => els.map((e) => e.value).join())
  check(warm === '25,35,47.5', `warm-ups were ${warm || 'not added'}`)
  await btn('Options for Bench Press (Barbell)').click()
  await btn('Which plates?').click()
  await sees('Each side:')
  await page.waitForTimeout(400)
  await shot('06-plates')
  await btn('Close', true).click()
  await btn('Options for Bench Press (Barbell)').click()
  await btn('Swap for something else').click()
  await sees('Good swaps')
  await page.waitForTimeout(400)
  await shot('07-swap')
  await btn('Close', true).click()

  say('reload keeps the workout')
  await page.reload()
  await page.getByLabel('Weight, set 1').first().waitFor()
  check((await page.getByLabel('Weight, set 1').first().inputValue()) === '60', 'set lost after reload')
  await btn('Hide workout').click()
  await sees('Resume workout')
  await page.locator('.resume').click()
  await btn('Finish', true).click()
  await page.waitForTimeout(400)
  await shot('08-finish')
  await btn('Save workout').click()
  await sees('Workout saved')
  await btn('Done', true).click()
  await sees('Upper A done today')
  await sees('Next up: Lower A')

  say('second session suggests progress')
  await page.goto(URL_ + '#/train')
  await btn(/^Upper A/).first().click()
  await btn('Start workout').click()
  await sees('Stay at 60 kg and aim for 10 reps on every set.')
  await page.getByLabel('Done, set 1').first().click()
  check((await page.getByLabel('Reps, set 1').first().inputValue()) === '10', 'suggested reps not filled in')
  await btn('Finish', true).click()
  await btn('Save workout').click()

  say('quick blast')
  await page.goto(URL_ + '#/train')
  await btn('Biceps', true).click()
  await sees('Biceps Blast')
  await sees('4 exercises, about 20 minutes.')
  await btn('10 min').click()
  await sees('2 exercises, about 10 minutes.')
  await fits()
  await settle()
  await shot('08b-blast', true)
  await btn(/^Bicep Curl \(Dumbbell\)/).waitFor()
  await btn('Mix it up').click()
  await btn(/^Bicep Curl \(Barbell\)/).click()
  await sees('How to do it')
  await page.goBack()
  await sees('2 exercises, about 10 minutes.')
  await btn(/^Bicep Curl \(Barbell\)/).waitFor()
  await btn('Start blast').click()
  await page.getByLabel('Weight, set 1').first().fill('20')
  await page.getByLabel('Reps, set 1').first().fill('15')
  await page.getByLabel('Done, set 1').first().click()
  await settle()
  await shot('08c-blast-workout')
  await btn('Finish', true).click()
  await btn('Save workout').click()
  await btn('Done', true).click()
  await sees('Biceps Blast done today')
  await sees('Next up: Lower A')
  say('blast added to a workout')
  await page.goto(URL_ + '#/train')
  await btn('Start an empty workout').click()
  await btn('Hide workout').click()
  await page.goto(URL_ + '#/blast')
  await page.waitForTimeout(150)
  await fits()
  await shot('08d-areas', true)
  await btn('Abs', true).click()
  await btn('Add to my workout').click()
  await page.getByRole('region', { name: 'Plank' }).waitFor()
  await btn('Discard workout').click()
  await page.locator('dialog').getByRole('button', { name: 'Discard workout' }).click()
  await btn('Start an empty workout').or(btn('Start', true)).first().waitFor()

  say('food')
  await page.goto(URL_ + '#/food')
  await btn('Add food').click()
  await page.getByLabel('Search food').fill('chicken br')
  await btn(/Chicken breast, cooked/).click()
  await page.waitForTimeout(400)
  await shot('09-portion')
  await btn('Add', true).click()
  await sees('Chicken breast, cooked added.')
  await page.getByLabel('Search food').fill('oats')
  await btn(/Oats, dry/).click()
  await btn('Large bowl').click()
  await btn('Add', true).click()
  await page.getByLabel('Search food').fill('test bar')
  await btn('Search packaged products').click()
  await btn(/Test Bar.*Acme/).waitFor()
  await page.getByLabel('Search food').fill('slow')
  await btn('Search packaged products').click()
  await sees('Searching Open Food Facts')
  await page.getByLabel('Search food').fill('fail')
  await page.waitForTimeout(900)
  check(!(await btn(/Test Bar.*Acme/).count()), 'results for an earlier search replaced the current one')
  await btn('Search packaged products').click()
  await sees('The food database has a problem right now.')

  say('barcode')
  await btn('Scan a barcode').click()
  await sees('Acme')
  await page.waitForTimeout(300)
  await shot('10-scanned')
  await btn('Add', true).click()
  await btn('Quick add').click()
  await page.getByLabel('Protein').fill('20')
  await page.getByLabel('Carbs').fill('10')
  await page.locator('.sheet').getByRole('button', { name: 'Add', exact: true }).click()
  await btn('Back', true).click()
  await sees("Fits what's left today")
  await btn('Add 500 millilitres').click()
  await fits()
  await settle()
  await shot('11-food', true)
  const eaten = await page.getByText(/eaten/).first().textContent()
  check(eaten.startsWith('911'), `calories wrong: ${eaten}`)

  say('health paste')
  await page.goto(URL_ + '#/health')
  await page.evaluate(() => navigator.clipboard.writeText('steps: 8,214\nactive energy: 540 kcal\nsleep: 5.4\nresting heart rate: 58'))
  await btn('Paste from my shortcut').click()
  await sees('8,214')
  await settle()
  await shot('12-health', true)

  say('calories eaten and burned')
  await page.goto(URL_ + '#/food')
  await btn(/Burned so far/).click()
  await sees('What burned it')
  await sees('From Apple Health')
  await sees("You'll burn about")
  const nums = (await page.locator('main .num').allTextContents()).map((t) => Number(t.replace(/\D/g, '')))
  const [ate, burned, ...parts] = nums
  check(ate === 911, `energy page says ${ate} eaten`)
  check(parts.length >= 4 && Math.abs(parts.reduce((a, b) => a + b) - burned) <= 3, `burned parts ${parts.join('+')} do not make ${burned}`)
  await fits()
  await settle()
  await shot('12b-energy', true)
  await btn('Previous day', true).click()
  await sees('No food logged for this day.')

  say('food units')
  await page.goto(URL_ + '#/food/add?m=snacks')
  await page.getByLabel('Search food').fill('egg, whole')
  await btn(/Egg, whole.*1 medium egg/).click()
  await btn('More', true).click()
  await sees('One medium egg is 50 g, so 100 g in all.')
  await page.waitForTimeout(400)
  await shot('12c-units')
  await btn('large egg', true).click()
  check((await page.getByLabel('Amount').inputValue()) === '2', 'changing the egg size changed the number of eggs')
  await btn('grams', true).click()
  check((await page.getByLabel('Amount').inputValue()) === '116', 'two large eggs are not 116 g')
  await btn('medium egg', true).click()
  check((await page.getByLabel('Amount').inputValue()) === '2', '116 g is not two medium eggs')
  await btn('Add', true).click()
  await page.getByLabel('Search food').fill('milk, semi')
  await btn(/Milk, semi skimmed/).click()
  await btn('ml', true).click()
  await page.getByLabel('Amount').fill('250')
  await btn('Add', true).click()
  await page.getByLabel('Search food').fill('granola')
  await btn(/Granola/).first().click()
  await btn('Add a unit').click()
  await page.getByLabel('Unit', { exact: true }).fill('1 mug')
  await page.getByLabel('Weighs').fill('90')
  await btn('Save unit').click()
  await sees('One mug is 90 g.')
  await btn('Add', true).click()
  await page.goto(URL_ + '#/food')
  await sees('2 medium eggs')
  await sees('250 ml')
  await sees('1 mug')
  await btn(/Egg, whole/).click()
  check((await page.getByLabel('Amount').inputValue()) === '2', 'the diary entry forgot its unit')
  await btn('Less', true).click()
  await btn('Save', true).click()
  await btn(/Egg, whole.*1 medium egg/).waitFor()
  await fits()
  await settle()
  await shot('12d-diary', true)

  say('eight weeks of history')
  await page.evaluate(async () => {
    const db = await new Promise((r) => { const q = indexedDB.open('forge', 1); q.onsuccess = () => r(q.result) })
    const kv = db.transaction('kv', 'readwrite').objectStore('kv')
    const get = (k) => new Promise((r) => { const q = kv.get(k); q.onsuccess = () => r(q.result) })
    const day = (n) => { const d = new Date(); d.setHours(12, 0, 0, 0); d.setDate(d.getDate() - n); return d }
    const key = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
    const set = (id, kg, reps) => ({ id, type: 'normal', kg, reps, secs: null, metres: null, rpe: null, done: true })
    const lifts = [['bench-bb', 60], ['row-c', 50], ['squat-bb', 80], ['rdl-bb', 70], ['ohp-db', 18]]
    const old = await get('workouts')
    const made = []
    for (let i = 56; i > 2; i -= 2) {
      if (i % 7 === 0) continue
      const at = day(i).getTime()
      made.push({ id: 'h' + i, name: i % 4 ? 'Lower A' : 'Upper A', start: at, end: at + 3.4e6, notes: '', exercises: lifts.slice(i % 4 ? 2 : 0, i % 4 ? 4 : 5).map(([id, kg]) => ({ id: id + i, exerciseId: id, notes: '', restSec: 120, repLo: 6, repHi: 10, sets: [0, 1, 2].map((n) => set(id + i + n, Math.round((kg * (1 + (56 - i) / 250)) / 2.5) * 2.5, 8 + ((i + n) % 3))) })) })
    }
    kv.put([...made, ...old], 'workouts')
    const w = await get('weighIns')
    kv.put([...Array.from({ length: 45 }, (_, n) => 56 - n).filter((n) => n % 5).map((n) => ({ id: 'w' + n, date: key(day(n)), at: day(n).getTime(), kg: 81 + (56 - n) * 0.028 + Math.sin(n * 2.3) * 0.5, source: 'manual' })), ...w], 'weighIns')
    await new Promise((r) => { kv.transaction.oncomplete = r })
  })
  await page.goto(URL_ + '#/progress')
  await page.reload()
  await sees('Hard sets per muscle')
  await fits()
  await shot('13-progress', true)
  await page.locator('.chart').first().hover({ position: { x: 150, y: 90 } })
  await page.locator('.tipbox').waitFor()
  await page.goto(URL_)
  await sees('Worth knowing')
  await page.waitForTimeout(300)
  await shot('14-today', true)

  say('records and exercise page')
  await page.goto(URL_ + '#/exercise/bench-bb')
  await sees('Watch out for:')
  await fits()
  await shot('15-exercise', true)

  say('every exercise opens and moves')
  const ids = [...readFileSync(new URL('../src/data/exercises.ts', import.meta.url), 'utf8').matchAll(/^([a-z0-9-]+)\|/gm)].map((m) => m[1])
  check(ids.length > 100, `only found ${ids.length} exercises`)
  const broken = await page.evaluate(async (all) => {
    const frame = () => new Promise(requestAnimationFrame)
    const bad = []
    for (const id of all) {
      location.hash = `/exercise/${id}`
      for (let i = 0; i < 3; i++) await frame()
      const fig = document.querySelector('.fig')
      if (!fig || !document.querySelector('h1') || /NaN|undefined/.test(fig.outerHTML)) bad.push(id)
    }
    return bad
  }, ids)
  check(!broken.length, `broken exercise pages: ${broken.join(', ')}`)

  // Animations start differently on a fresh load, which once broke the demos with more than two poses.
  await page.goto(URL_ + '#/exercise/treadmill')
  for (let i = 0; i < 8; i++) {
    await page.reload()
    await page.waitForTimeout(120)
    await page.locator('.fig').first().waitFor()
  }

  say('every screen fits')
  for (const path of ['/train', '/energy', '/blast', '/blast/shoulders?min=30&kit=bodyweight', '/blast/biceps?min=20&kit=bodyweight', '/exercise/curl-towel', '/exercise/ohp-iso', '/exercise/row-iso', '/exercises', '/tools', '/history', '/plan', '/you', '/targets', '/music', '/data', '/weights', '/routine/new', '/log/h4']) {
    await page.goto(URL_ + '#' + path)
    await page.waitForTimeout(150)
    await fits()
    await shot('screen' + path.replace(/\W+/g, '-'), path !== '/exercises')
  }

  say('backup and restore')
  await page.goto(URL_ + '#/data')
  await page.evaluate(() => { navigator.canShare = () => false })
  const [file] = await Promise.all([page.waitForEvent('download'), btn('Save a backup').click()])
  const path = await file.path()
  await page.evaluate(() => indexedDB.databases())
  const before = await page.evaluate(() => new Promise((r) => { const q = indexedDB.open('forge', 1); q.onsuccess = () => { const g = q.result.transaction('kv').objectStore('kv').get('workouts'); g.onsuccess = () => r(g.result.length) } }))
  const other = await open('light')
  await other.goto(URL_ + '#/data')
  await other.locator('input[accept*=json]').setInputFiles(path)
  await other.getByRole('button', { name: 'Replace and restore' }).click()
  await other.getByText('Backup restored.').waitFor()
  await other.goto(URL_ + '#/history')
  check((await other.locator('.list .item').count()) === before, 'restored workouts do not match')
  if (shots) {
    for (const [name, p] of [['light-today', '/'], ['light-food', '/food'], ['light-energy', '/energy'], ['light-progress', '/progress'], ['light-exercise', '/exercise/squat-bb']]) {
      await other.goto(URL_ + '#' + p)
      await other.waitForTimeout(400)
      await other.screenshot({ path: `${shots}/${name}.png`, fullPage: /progress|energy/.test(name) })
    }
  }

  say('backup reminder')
  const reminder = other.getByRole('region', { name: 'Backup reminder' })
  const inDays = async (n) => {
    await other.clock.setFixedTime(Date.now() + n * 864e5)
    await other.goto(URL_ + '#/')
    await other.reload()
    await other.getByRole('region', { name: 'This week' }).waitFor()
  }
  await inDays(0)
  await other.getByRole('button', { name: 'Log weight' }).click()
  await other.getByLabel('Weight', { exact: true }).fill('81')
  await other.getByRole('button', { name: 'Save', exact: true }).click()
  await other.getByText('Weight logged.').waitFor()
  check(!(await reminder.count()), 'reminder shown on the day of a backup')
  await inDays(6)
  check(!(await reminder.count()), 'reminder shown before a week was up')
  await inDays(8)
  await reminder.getByText('Your last backup was 8 days ago.').waitFor()
  if (shots) await other.screenshot({ path: `${shots}/backup-reminder.png` })
  await reminder.getByRole('button', { name: 'Not today' }).click()
  await reminder.waitFor({ state: 'detached' })
  await other.waitForTimeout(300) // Saving takes a moment. Reloading in the same instant as the tap would cut it off.
  await other.reload()
  await other.getByRole('region', { name: 'This week' }).waitFor()
  check(!(await reminder.count()), 'reminder came back the same day')
  await inDays(9)
  await other.evaluate(() => { navigator.canShare = () => false })
  await Promise.all([other.waitForEvent('download'), reminder.getByRole('button', { name: 'Back up now' }).click()])
  await reminder.waitFor({ state: 'detached' })

  say('a reminder arrives')
  await page.evaluate(() => navigator.serviceWorker.ready)
  const worker = page.context().serviceWorkers()[0] ?? await page.context().waitForEvent('serviceworker')
  const shown = await worker.evaluate(async () => {
    const seen = []
    self.registration.showNotification = async (title, o) => { seen.push({ title, ...o }) }
    const arrive = async (data) => {
      const waits = []
      const e = new PushEvent('push', { data })
      e.waitUntil = (p) => waits.push(p)
      self.dispatchEvent(e)
      await Promise.all(waits)
    }
    await arrive(JSON.stringify({ web_push: 8030, notification: { title: 'Time for your Monday check-in', body: 'How did it go?', navigate: 'https://example.com/#/check-in' } }))
    await arrive('not what we expect')
    return seen
  })
  check(shown.length === 2 && shown[0].body === 'How did it go?' && shown[0].tag === 'forge-check-in' && shown[1].title === 'Time for your Monday check-in', `reminders shown: ${JSON.stringify(shown)}`)
  const opened = await worker.evaluate(async (home) => {
    const went = []
    const tap = async (data, windows) => {
      self.clients.matchAll = async () => windows
      self.clients.openWindow = async (u) => { went.push(`new ${u}`) }
      const waits = []
      const e = new Event('notificationclick')
      e.notification = { data, close() {} }
      e.waitUntil = (p) => waits.push(p)
      self.dispatchEvent(e)
      await Promise.all(waits)
    }
    await tap(`${home}#/check-in`, [])
    await tap(`${home}#/check-in`, [{ navigate: async (u) => { went.push(`same ${u}`) }, focus: async () => { went.push('focus') } }])
    await tap('https://evil.example/', [])
    return went.map((x) => x.replace(home, 'HOME'))
  }, URL_)
  check(opened.join() === 'new HOME#/check-in,same HOME#/check-in,focus,new HOME', `tapping it went to ${opened}`)

  say('works offline')
  await page.reload()
  await page.waitForFunction(() => navigator.serviceWorker.controller)
  await page.context().setOffline(true)
  await page.goto(URL_ + '#/train')
  await page.reload()
  await sees('Your plan')
  await page.context().setOffline(false)

  if (errors.length) throw new Error('Console errors:\n' + errors.join('\n'))
  console.log('All steps passed.')
} catch (e) {
  console.error(`FAILED at "${step}":`, e.message)
  if (errors.length) console.error(errors.join('\n'))
  await page.screenshot({ path: join(shots ?? tmpdir(), 'failure.png') }).catch(() => {})
  process.exitCode = 1
} finally {
  await browser.close()
  try { if (server) process.kill(-server.pid) } catch { /* already gone */ }
}
