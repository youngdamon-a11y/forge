// Two people and three devices using accounts and a group, against a local copy of Firebase. Only Google's sign-in page is faked.
// Usage: npm run e2e:cloud   (needs Java 25 and firebase-tools)
import { spawn, spawnSync } from 'node:child_process'
import { mkdirSync } from 'node:fs'
import { createRequire } from 'node:module'

const { chromium, devices } = createRequire(import.meta.url)('playwright')
const shots = process.env.SHOTS
if (shots) mkdirSync(shots, { recursive: true })
const PORT = 4398
const HOME = `http://localhost:${PORT}/`
const VITE_CLOUD = JSON.stringify({ apiKey: 'fake', projectId: 'demo-forge', clientId: 'test-client', local: true })
if (!process.env.BUILT && spawnSync('npx', ['vite', 'build', '--outDir', 'dist-cloud'], { env: { ...process.env, VITE_CLOUD }, stdio: ['ignore', 'ignore', 'inherit'] }).status) process.exit(1)
const server = spawn('npx', ['vite', 'preview', '--outDir', 'dist-cloud', '--port', String(PORT), '--strictPort', '--bypass-lock'], { stdio: ['ignore', 'pipe', 'pipe'], detached: true })
let serverSaid = ''
for (const s of [server.stdout, server.stderr]) s.on('data', (d) => { serverSaid += d })
server.on('exit', (c, signal) => { serverSaid += `[exit ${c ?? signal}]` })
const browser = await chromium.launch()

let step = 'start'
let last = null
const say = (s) => { step = s; console.log('·', s) }
const errors = []
const check = (ok, text) => { if (!ok) throw new Error(`${step}: ${text}`) }
const run = Date.now()
const PEOPLE = { damon: { sub: `d${run}`, name: 'Damon Young', email: `damon${run}@example.com` }, sam: { sub: `s${run}`, name: 'Sam Patel', email: `sam${run}@example.com` } }
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url')
let visits = 0

/** A device. `who` is the Google account its owner picks. */
async function device(who, scheme = 'dark') {
  const ctx = await browser.newContext({ ...devices['iPhone 15'], defaultBrowserType: undefined, colorScheme: scheme, permissions: ['clipboard-read', 'clipboard-write'], locale: 'en-GB', timezoneId: 'Europe/London' })
  await ctx.route('https://accounts.google.com/**', (r) => {
    const q = new URL(r.request().url()).searchParams
    visits++
    check(q.get('response_type') === 'id_token' && q.get('redirect_uri') === HOME && q.get('client_id') === 'test-client', 'wrong request to Google')
    const now = Math.floor(Date.now() / 1000)
    const token = `${b64({ alg: 'none' })}.${b64({ iss: 'https://accounts.google.com', aud: 'test-client', ...PEOPLE[d.who], email_verified: true, nonce: q.get('nonce'), iat: now, exp: now + 3600 })}.`
    return r.fulfill({ status: 302, headers: { location: d.cancel ? `${HOME}#error=access_denied&state=${q.get('state')}` : `${HOME}#state=${q.get('state')}&id_token=${token}&authuser=0` } })
  })
  const page = await ctx.newPage()
  page.setDefaultTimeout(9000)
  page.on('pageerror', (e) => errors.push(`${step}: ${e.message}`))
  page.on('console', (m) => m.type() === 'error' && !/40[03]|ERR_INTERNET_DISCONNECTED|Failed to fetch|Firestore/.test(m.text()) && errors.push(`${step}: ${m.text()}`))
  await page.addInitScript(() => { navigator.share = undefined })
  const d = {
    who, page, ctx, cancel: false,
    go: (path) => page.goto(`${HOME}#${path}`),
    btn: (name, exact = false) => page.getByRole('button', { name, exact }),
    sees: (text) => page.getByText(text).first().waitFor(),
    not: async (text) => check(!(await page.getByText(text).count()), `should not show "${text}"`),
    async saved() {
      await d.go('/account')
      await d.btn('Save now').click()
      await d.sees('Everything is saved.')
    },
    async signIn() {
      await d.go('/account')
      await d.btn('Sign in with Google').click()
      await d.sees('Everything is saved.')
    },
    async weigh(kg) {
      await d.go('/')
      await d.btn('Log weight').click()
      await page.getByLabel('Weight', { exact: true }).fill(String(kg))
      await d.btn('Save', true).click()
      await d.sees('Weight logged.')
    },
    async at(day) {
      await page.clock.setFixedTime(day)
      await d.go('/')
      await page.reload()
      await page.getByRole('region', { name: 'This week' }).waitFor()
    },
    shot: async (name, full = false) => { last = page; if (shots) { await page.waitForTimeout(3400); await page.screenshot({ path: `${shots}/${name}.png`, fullPage: full }) } },
  }
  return d
}
/** What the database really holds, seen as its administrator. */
const admin = async (path) => (await fetch(`http://127.0.0.1:8080/v1/projects/demo-forge/databases/(default)/documents/${path}`, { headers: { authorization: 'Bearer owner' } })).json()

try {
  for (let i = 0; ; i++) {
    try { await fetch(HOME); break } catch (e) { if (i > 40) throw e; await new Promise((r) => setTimeout(r, 200)) }
  }
  const phone = await device('damon')
  const mac = await device('damon', 'light')
  const sam = await device('sam')

  say('sign in on a phone that already has data')
  await phone.weigh(82)
  await phone.btn('Set my goal').click()
  await phone.shot('c01-start')
  await phone.go('/')
  phone.cancel = true
  await phone.btn('Sign in with Google').click()
  await phone.sees('Sign-in was cancelled.')
  phone.cancel = false
  await phone.shot('c02-signed-out')
  await phone.btn('Sign in with Google').click()
  await phone.sees('Everything is saved.')
  check(!phone.page.url().includes('id_token'), 'the sign-in token is still in the address')
  await phone.shot('c03-account', true)
  await phone.go('/')
  await phone.sees(/Good (morning|afternoon|evening), Damon|Up late, Damon/)

  say('the same account on another device')
  await mac.signIn()
  await mac.go('/')
  await mac.sees('82 kg')

  say('both change things with no signal')
  await phone.ctx.setOffline(true)
  await phone.go('/classes')
  await phone.btn('Add a class', true).first().click()
  await phone.page.getByLabel('Class', { exact: true }).fill('Spin')
  await phone.btn('Add class').click()
  await phone.sees('Spin added.')
  await phone.shot('c04-classes')
  await mac.go('/you')
  await mac.btn('Pounds').click()
  await mac.weigh(180)
  await mac.saved()
  await phone.ctx.setOffline(false)
  await phone.saved()
  await phone.go('/')
  await phone.sees('180 lb')
  await mac.saved()
  await mac.go('/')
  await mac.sees('Spin')

  say('stays signed in, and removes things everywhere')
  await phone.page.reload()
  await phone.sees(/, Damon/)
  await phone.go('/classes')
  await phone.btn('Remove Spin').click()
  await phone.saved()
  await mac.saved()
  await mac.go('/classes')
  await mac.sees('No classes in the next two weeks.')

  say('paste classes from the calendar')
  const soon = new Date(Date.now() + 2 * 864e5)
  const when = `${soon.getDate()} ${soon.toLocaleDateString('en-GB', { month: 'short' }).slice(0, 3)} ${soon.getFullYear()}`
  await phone.go('/classes')
  await phone.page.evaluate((t) => navigator.clipboard.writeText(t), `Body Pump | ${when} at 18:00 | ${when} at 18:45\nDentist | ${when} at 09:00 | ${when} at 09:30`)
  await phone.btn('Paste from my shortcut').click()
  await phone.page.getByRole('checkbox', { name: /Dentist/ }).uncheck()
  await phone.shot('c05-pick-classes')
  await phone.btn('Add 1 class').click()
  await phone.sees('1 class added.')
  await phone.sees('Body Pump')
  await phone.not('Dentist')

  say('start a group')
  await phone.go('/group')
  await phone.page.getByLabel('Group name').fill('Gym crew')
  await phone.btn('Start a group').click()
  await phone.sees('Nothing here yet.')
  await phone.btn('Invite', true).click()
  await phone.sees('Invite link copied.')
  const invite = await phone.page.evaluate(() => navigator.clipboard.readText())

  say('a friend follows the invite')
  await sam.page.goto(invite)
  await sam.sees('Join Gym crew')
  await sam.shot('c06-invited')
  await sam.btn('Sign in with Google').click()
  await sam.btn('Join Gym crew').click()
  await sam.sees("You're in Gym crew.")
  await sam.go('/')
  await sam.sees(/, Sam/)
  await sam.sees('No weigh-ins yet')

  say('check in on Monday')
  const monday = new Date()
  monday.setDate(monday.getDate() + ((8 - monday.getDay()) % 7 || 7))
  monday.setHours(8, 5, 0, 0)
  await phone.at(monday)
  await phone.sees("It's Monday. Time to check in")
  await phone.shot('c07-monday', true)
  await phone.btn('Check in', true).click()
  await phone.btn('Good', true).click()
  await phone.page.getByLabel('What went well').fill('Hit every session.\nSleep was poor though.')
  await phone.page.getByLabel('Your aim for this week').fill('Four workouts and in bed by 11')
  await phone.shot('c08-check-in', true)
  await phone.btn('Check in', true).click()
  await phone.sees('Good week')
  await phone.sees(/1 of 2 checked in this week. Waiting for Sam/)

  say('a friend reads it and comments')
  await sam.at(monday)
  await sam.sees("It's Monday. Time to check in")
  await sam.btn('Open forum').click()
  await sam.sees('Hit every session.')
  await sam.page.getByLabel("Comment on Damon Young's post").fill('Same here. Early night tonight!')
  await sam.btn('Send').click()
  await sam.sees(/Same here/)

  say('check in with no signal')
  await sam.ctx.setOffline(true)
  await sam.go('/check-in')
  await sam.btn('Tough', true).click()
  await sam.page.getByLabel('What went well').fill('Knee was sore')
  await sam.btn('Check in', true).click()
  await sam.sees("It posts when you're back online.")
  await sam.ctx.setOffline(false)
  await sam.sees('Everyone has checked in this week.')
  await sam.sees('Knee was sore')
  await sam.page.getByLabel('Message to the group').fill('Who is in for Saturday?')
  await sam.btn('Post', true).click()
  await sam.sees('Who is in for Saturday?')

  await phone.go('/')
  await phone.page.reload()
  await phone.sees('Everyone has checked in this week.')
  await phone.page.getByRole('region', { name: 'This week' }).waitFor()
  check(!(await phone.page.getByRole('region', { name: 'Weekly check-in' }).count()), 'still asking after checking in')
  await phone.shot('c09-today-group', true)
  await phone.btn('Open forum').click()
  await phone.sees(/Same here/)
  await phone.shot('c10-forum', true)

  say('what is private stays private')
  const gid = invite.match(/join\/([a-z0-9]+)/)[1]
  const posts = JSON.stringify(await admin(`groups/${gid}/posts`))
  check(posts.includes('Hit every session'), 'the post is missing')
  check(posts.includes('\\"change\\":null') && !/8[12]\b.*kg/.test(posts), 'a weight was posted without asking')

  say('edit and delete')
  await phone.btn('Edit my check-in').click()
  await phone.page.getByLabel('Your aim for this week').fill('Five workouts')
  await phone.btn('Save changes').click()
  await phone.sees('Five workouts')
  await phone.btn('Delete comment by Sam Patel').click()
  await phone.btn('Delete', true).click()
  await phone.page.getByText(/Same here/).waitFor({ state: 'detached' })

  say('every new screen fits')
  for (const p of ['/', '/you', '/account', '/group', '/check-in', '/classes', `/join/${'a'.repeat(28)}.${'b'.repeat(28)}/Another%20group`]) {
    await phone.go(p)
    await phone.page.waitForTimeout(250)
    const over = await phone.page.evaluate(() => document.documentElement.scrollWidth - innerWidth)
    check(over <= 0, `${p} is ${over}px too wide`)
  }

  say('remove someone')
  await phone.go('/group')
  await phone.btn("See who's in the group").click()
  await phone.shot('c11-people')
  await phone.btn('Remove', true).click()
  await phone.btn('Remove Sam Patel').click()
  await phone.sees('Sam Patel removed.')
  await sam.go('/')
  await sam.go('/group')
  await sam.sees('Got an invite?')
  await sam.page.getByLabel('Invite link').fill(invite)
  await sam.btn('Continue').click()
  await sam.btn('Join Gym crew').click()
  await sam.sees('This invite no longer works.')

  say('sign out, and someone else signs in on the same phone')
  await phone.go('/account')
  await phone.btn('Sign out').click()
  await phone.sees('comes back when you sign in')
  await phone.btn('Sign out and clear this phone').click()
  await phone.sees('Signed out.')
  await phone.sees('No weigh-ins yet')
  phone.who = 'sam'
  await phone.signIn()
  await phone.go('/')
  await phone.sees(/, Sam/)
  await phone.not('180 lb')
  await phone.go('/account')
  await phone.btn('Sign out').click()
  await phone.btn('Sign out and clear this phone').click()
  await phone.sees('Signed out.')
  phone.who = 'damon'
  await phone.signIn()
  await phone.go('/')
  await phone.sees('180 lb')
  await phone.sees('Gym crew')

  say('delete an account')
  const pieces = async () => (await admin('users?showMissing=true')).documents?.length ?? 0
  const people = await pieces()
  await sam.go('/account')
  await sam.btn('Delete my account').click()
  await sam.btn('Continue to Google').click()
  await sam.sees('Your account is deleted.')
  check((await pieces()) === people - 1, 'their data is still in the database')

  check(visits >= 7, `only ${visits} visits to Google`)
  if (errors.length) throw new Error('Console errors:\n' + errors.join('\n'))
  console.log('All steps passed.')
} catch (e) {
  console.log(`FAILED at "${step}": ${e.message}`)
  if (step === 'start') console.log('server:', serverSaid)
  if (errors.length) console.log(errors.join('\n'))
  for (const [i, p] of browser.contexts().flatMap((c) => c.pages()).entries()) {
    console.log(`device ${i + 1} at ${p.url().slice(0, 120)}:`, (await p.locator('body').innerText().catch(() => '')).replace(/\s+/g, ' ').slice(0, 400))
    if (shots) await p.screenshot({ path: `${shots}/failed-${i + 1}.png` }).catch(() => {})
  }
  process.exitCode = 1
} finally {
  await browser.close()
  if (server.exitCode === null && server.signalCode === null) process.kill(-server.pid)
}
