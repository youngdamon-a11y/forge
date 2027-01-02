// Sends the Monday 10am check-in reminder to everyone who turned it on. Run by .github/workflows/monday.yml.
// It signs in to Google as that workflow, with no stored password. The rules let it see reminder addresses and nothing else.
// Its logs are public, so it only ever prints counts.
import { createCipheriv, createECDH, createPrivateKey, generateKeyPairSync, hkdfSync, randomBytes, sign } from 'node:crypto'
import { pathToFileURL } from 'node:url'

const PROJECT = 'project-3478cd10-93f6-473d-8b3'
const APP = 'https://youngdamon-a11y.github.io/forge/'
const CHECK_IN = {
  title: 'Time for your Monday check-in',
  body: "How did last week go, and what's the aim for this one? It takes a minute.",
  navigate: `${APP}#/check-in`,
}
const TEST = { title: 'Reminders are working', body: "You'll get one like this on Mondays at 10am.", navigate: `${APP}#/group` }
type Message = typeof CHECK_IN

export interface Jwk { kty: string; crv: string; x: string; y: string; d: string }
export interface Phone { endpoint: string; p256dh: string; auth: string }
interface Reminder extends Phone { name: string; done: string; sent: string; created: string; changed: string }
export interface Options {
  what: 'monday' | 'prepare' | 'test'
  clock?: () => number
  sleep?: (ms: number) => Promise<void>
  fetch?: typeof fetch
  log?: (line: string) => void
  /** For the tests, which use a local copy of Firebase. */
  firestore?: string
  project?: string
  signIn?: () => Promise<string>
}

const b64 = (x: Buffer | string) => Buffer.from(x).toString('base64url')
const un64 = (x: string) => Buffer.from(x, 'base64url')
const DAY = 864e5

/** Seals a message so only that phone can read it (RFC 8291). */
export function seal(text: string, phone: Phone, salt = randomBytes(16), secret?: Buffer): Buffer {
  const mine = createECDH('prime256v1')
  if (secret) mine.setPrivateKey(secret)
  else mine.generateKeys()
  const theirs = un64(phone.p256dh)
  const me = mine.getPublicKey()
  const derive = (key: Buffer, from: Buffer, info: Buffer | string, size: number) => Buffer.from(hkdfSync('sha256', key, from, info, size))
  const shared = derive(mine.computeSecret(theirs), un64(phone.auth), Buffer.concat([Buffer.from('WebPush: info\0'), theirs, me]), 32)
  const cipher = createCipheriv('aes-128-gcm', derive(shared, salt, 'Content-Encoding: aes128gcm\0', 16), derive(shared, salt, 'Content-Encoding: nonce\0', 12))
  const size = Buffer.alloc(4)
  size.writeUInt32BE(4096)
  return Buffer.concat([salt, size, Buffer.from([me.length]), me, cipher.update(Buffer.concat([Buffer.from(text), Buffer.from([2])])), cipher.final(), cipher.getAuthTag()])
}

export const publicKey = (k: Jwk) => b64(Buffer.concat([Buffer.from([4]), un64(k.x), un64(k.y)]))

/** Proves to Apple or Google that the message comes from Forge (RFC 8292). */
export function stamp(endpoint: string, key: Jwk, now: number): string {
  const body = `${b64(JSON.stringify({ typ: 'JWT', alg: 'ES256' }))}.${b64(JSON.stringify({ aud: new URL(endpoint).origin, exp: Math.floor(now / 1000) + 12 * 3600, sub: APP }))}`
  const signature = sign('sha256', Buffer.from(body), { key: createPrivateKey({ key: { ...key }, format: 'jwk' }), dsaEncoding: 'ieee-p1363' })
  return `vapid t=${body}.${b64(signature)}, k=${publicKey(key)}`
}

/** The date and time in the UK, whatever the time of year. */
export function london(ms: number) {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Europe/London', weekday: 'short', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23',
  }).formatToParts(ms).map((x) => [x.type, x.value]))
  return { weekday: p.weekday, date: `${p.year}-${p.month}-${p.day}`, sinceMidnight: ((+p.hour * 60 + +p.minute) * 60 + +p.second) * 1000 }
}

const PUSH = /^https:\/\/([a-z0-9-]+\.)*(push\.apple\.com|fcm\.googleapis\.com|push\.services\.mozilla\.com|notify\.windows\.com)\//

class NotSetUp extends Error {}

export async function main(o: Options): Promise<{ sent: number; gone: number; failed: number }> {
  const clock = o.clock ?? Date.now
  const sleep = o.sleep ?? ((ms) => new Promise<void>((r) => { setTimeout(r, ms) }))
  const ask = o.fetch ?? fetch
  const log = o.log ?? console.log
  const project = o.project ?? PROJECT
  const docs = `${o.firestore ?? 'https://firestore.googleapis.com'}/v1/projects/${project}/databases/(default)/documents`
  const none = { sent: 0, gone: 0, failed: 0 }

  const call = async (method: string, url: string, body?: unknown, token?: string) => {
    for (let go = 1; ; go++) {
      const res = await ask(url, {
        method, signal: AbortSignal.timeout(30_000), body: body === undefined ? undefined : JSON.stringify(body),
        headers: { 'content-type': 'application/json', ...(token && { authorization: `Bearer ${token}` }) },
      })
      if (go < 4 && (res.status === 429 || res.status >= 500)) { await sleep(go * 3000); continue }
      const text = await res.text()
      return { ok: res.ok, status: res.status, text, data: (text.startsWith('{') ? JSON.parse(text) : {}) as Record<string, any> }
    }
  }
  const must = async (what: string, ...args: Parameters<typeof call>) => {
    const r = await call(...args)
    if (!r.ok) throw new Error(`${what}: ${r.status} ${r.text.replace(/\s+/g, ' ').slice(0, 300)}`)
    return r.data
  }

  /** GitHub vouches for this workflow, Google swaps that for a pass, and the pass signs in to Forge's database. */
  const signIn = o.signIn ?? (async () => {
    const app = (await must('Reading the public settings', 'GET', `${docs}/public/app`)).fields
    const pool = `//iam.googleapis.com/projects/${app.appId.stringValue.split(':')[1]}/locations/global/workloadIdentityPools/forge-github/providers/reminders`
    const github = await must('Asking GitHub', 'GET', `${process.env.ACTIONS_ID_TOKEN_REQUEST_URL}&audience=${encodeURIComponent(`https:${pool}`)}`, undefined, process.env.ACTIONS_ID_TOKEN_REQUEST_TOKEN)
    const swap = await call('POST', 'https://sts.googleapis.com/v1/token', {
      grantType: 'urn:ietf:params:oauth:grant-type:token-exchange', audience: pool, scope: 'https://www.googleapis.com/auth/cloud-platform',
      requestedTokenType: 'urn:ietf:params:oauth:token-type:access_token', subjectTokenType: 'urn:ietf:params:oauth:token-type:jwt', subjectToken: github.value,
    })
    if (!swap.ok) {
      const on = (await call('GET', `${docs}/public/push`)).ok
      throw new (on ? Error : NotSetUp)(`Swapping passes: ${swap.status} ${swap.text.replace(/\s+/g, ' ').slice(0, 300)}`)
    }
    const robot = `forge-monday@${project}.iam.gserviceaccount.com`
    const iam = `https://iamcredentials.googleapis.com/v1/projects/-/serviceAccounts/${robot}`
    const pass = await must('Becoming the sender', 'POST', `${iam}:generateAccessToken`, { scope: ['https://www.googleapis.com/auth/cloud-platform'], lifetime: '600s' }, swap.data.access_token)
    const now = Math.floor(clock() / 1000)
    const claims = { iss: robot, sub: robot, aud: 'https://identitytoolkit.googleapis.com/google.identity.identitytoolkit.v1.IdentityToolkit', iat: now, exp: now + 600, uid: 'monday-reminders', claims: { sender: true } }
    const { signedJwt } = await must('Signing', 'POST', `${iam}:signJwt`, { payload: JSON.stringify(claims) }, pass.accessToken)
    return (await must('Signing in', 'POST', `https://identitytoolkit.googleapis.com/v1/accounts:signInWithCustomToken?key=${app.apiKey.stringValue}`, { token: signedJwt, returnSecureToken: true })).idToken as string
  })

  let ten = Infinity
  let monday = ''
  if (o.what === 'monday') {
    const uk = london(clock())
    if (uk.weekday !== 'Mon') { log("It isn't Monday."); return none }
    monday = uk.date
    ten = clock() - uk.sinceMidnight + 10 * 3600_000
    const wait = ten - clock()
    if (wait > 0) {
      log(`Waiting ${Math.round(wait / 60_000)} minutes for 10am.`)
      await sleep(wait)
    }
  }

  let token: string
  try {
    token = await signIn()
  } catch (e) {
    if (!(e instanceof NotSetUp)) throw e
    log('Reminders are not set up yet. Run the setup notebook again to switch them on.')
    log(e.message)
    return none
  }

  // Forge's own key pair, made the first time. The public half tells phones who may send to them.
  let held = await call('GET', `${docs}/sender/key`, undefined, token)
  if (held.status === 404) {
    const { privateKey } = generateKeyPairSync('ec', { namedCurve: 'P-256' })
    // If two runs get here together, the first one wins and both read it back.
    await call('PATCH', `${docs}/sender/key?currentDocument.exists=false`, { fields: { jwk: { stringValue: JSON.stringify(privateKey.export({ format: 'jwk' })) } } }, token)
    held = await call('GET', `${docs}/sender/key`, undefined, token)
  }
  if (!held.ok) throw new Error(`Reading the key: ${held.status} ${held.text.slice(0, 200)}`)
  const key = JSON.parse(held.data.fields.jwk.stringValue) as Jwk
  const shown = await call('GET', `${docs}/public/push`)
  if (shown.data.fields?.key?.stringValue !== publicKey(key)) await must('Sharing the public key', 'PATCH', `${docs}/public/push`, { fields: { key: { stringValue: publicKey(key) } } }, token)

  const all: Reminder[] = []
  for (let page = ''; ;) {
    const got = await must('Reading the list', 'GET', `${docs}/reminders?pageSize=300&pageToken=${encodeURIComponent(page)}`, undefined, token)
    for (const d of got.documents ?? []) {
      const f = (k: string) => String(d.fields?.[k]?.stringValue ?? '')
      all.push({ name: d.name, endpoint: f('endpoint'), p256dh: f('p256dh'), auth: f('auth'), done: f('done'), sent: f('sent'), created: d.createTime, changed: d.updateTime })
    }
    page = got.nextPageToken ?? ''
    if (!page) break
  }
  log(`${all.length} ${all.length === 1 ? 'person has' : 'people have'} the reminder on.`)
  if (o.what === 'prepare') return none

  const at = (r: Reminder) => `${docs}/reminders/${r.name.split('/').pop()}`
  const mark = (r: Reminder, sent: string, only: { updateTime: string } | { exists: boolean }) => call('POST', `${docs}:commit`, {
    writes: [{ update: { name: r.name, fields: { sent: { stringValue: sent } } }, updateMask: { fieldPaths: ['sent'] }, currentDocument: only }],
  }, token)
  const due = o.what === 'test' ? all.sort((a, b) => (a.changed < b.changed ? 1 : -1)).slice(0, 1)
    : all.filter((r) => r.sent < monday && r.done < monday && Date.parse(r.created) < ten)
  const message = o.what === 'test' ? TEST : CHECK_IN

  const deliver = async (r: Reminder): Promise<'sent' | 'gone' | 'failed' | 'skip'> => {
    if (!PUSH.test(r.endpoint)) return 'failed'
    if (o.what === 'monday') {
      // Claimed before sending, so a second run that overlaps this one can't send it twice.
      const claim = await mark(r, monday, { updateTime: r.changed })
      if (!claim.ok) {
        if (claim.status === 404 || claim.status === 409 || claim.text.includes('FAILED_PRECONDITION')) return 'skip'
        log(`Marking one as sent was refused: ${claim.status}.`)
        return 'failed'
      }
    }
    const status = await push(r, message, key)
    if (status >= 200 && status < 300) return 'sent'
    if (status === 404 || status === 410) {
      // The app was deleted from that phone, or its notifications were turned off.
      await call('DELETE', at(r), undefined, token)
      return 'gone'
    }
    log(`A push service answered ${status}.`)
    if (o.what === 'monday') await mark(r, r.sent, { exists: true })
    return 'failed'
  }
  const push = async (r: Phone, m: Message, k: Jwk): Promise<number> => {
    // This layout is one that newer iPhones can show by themselves. Anything else gets it through public/push.js.
    const text = JSON.stringify({ web_push: 8030, notification: { ...m, lang: 'en-GB', dir: 'ltr', silent: false } })
    for (let go = 1; ; go++) {
      let status = 0
      try {
        const res = await ask(r.endpoint, {
          method: 'POST', signal: AbortSignal.timeout(20_000), body: new Uint8Array(seal(text, r)),
          headers: { 'content-encoding': 'aes128gcm', 'content-type': 'application/octet-stream', ttl: String(DAY / 2000), urgency: 'high', topic: 'forge-check-in', authorization: stamp(r.endpoint, k, clock()) },
        })
        status = res.status
      } catch { /* No answer: try again below. */ }
      if (go === 4 || (status !== 0 && status !== 429 && status < 500)) return status
      await sleep(go * 5000)
    }
  }

  const count = { ...none, skip: 0 }
  for (let i = 0; i < due.length; i += 10) {
    for (const r of await Promise.all(due.slice(i, i + 10).map((x) => deliver(x).catch(() => 'failed' as const)))) count[r]++
  }
  log(`Sent ${count.sent}. Removed ${count.gone} that no longer exist. ${count.failed} failed.`)
  return { sent: count.sent, gone: count.gone, failed: count.failed }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const what = process.argv[2] as Options['what']
  if (!['monday', 'prepare', 'test'].includes(what)) throw new Error('Say what to do: monday, prepare or test.')
  main({ what }).then((r) => { if (r.failed) process.exitCode = 1 }, (e: Error) => { console.error(e.message); process.exitCode = 1 })
}
