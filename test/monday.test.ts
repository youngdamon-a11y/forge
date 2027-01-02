import { createDecipheriv, createECDH, createPublicKey, generateKeyPairSync, hkdfSync, verify } from 'node:crypto'
import { describe, expect, it } from 'vitest'
import { london, main, publicKey, seal, stamp, type Jwk, type Options } from '../scripts/monday.ts'

const un64 = (x: string) => Buffer.from(x, 'base64url')
const jwk = generateKeyPairSync('ec', { namedCurve: 'P-256' }).privateKey.export({ format: 'jwk' }) as Jwk

/** What a phone does with a sealed message. */
function open(box: Buffer, phone: { secret: Buffer; auth: string }): string {
  const me = createECDH('prime256v1')
  me.setPrivateKey(phone.secret)
  const salt = box.subarray(0, 16)
  const from = box.subarray(21, 21 + box[20])
  const derive = (ikm: Buffer, s: Buffer, info: Buffer, n: number) => Buffer.from(hkdfSync('sha256', ikm, s, info, n))
  const ikm = derive(me.computeSecret(from), un64(phone.auth), Buffer.concat([Buffer.from('WebPush: info\0'), me.getPublicKey(), from]), 32)
  const d = createDecipheriv('aes-128-gcm', derive(ikm, salt, Buffer.from('Content-Encoding: aes128gcm\0'), 16), derive(ikm, salt, Buffer.from('Content-Encoding: nonce\0'), 12))
  d.setAuthTag(box.subarray(-16))
  return Buffer.concat([d.update(box.subarray(21 + box[20], -16)), d.final()]).toString().replace(/\x02$/, '')
}

describe('sealing a message', () => {
  it('matches the worked example in RFC 8291', () => {
    const phone = { endpoint: '', p256dh: 'BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4', auth: 'BTBZMqHH6r4Tts7J_aSIgg' }
    expect(seal('When I grow up, I want to be a watermelon', phone, un64('DGv6ra1nlYgDCS1FRnbzlw'), un64('yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw')).toString('base64url'))
      .toBe('DGv6ra1nlYgDCS1FRnbzlwAAEABBBP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A_yl95bQpu6cVPTpK4Mqgkf1CXztLVBSt2Ks3oZwbuwXPXLWyouBWLVWGNWQexSgSxsj_Qulcy4a-fN')
  })
  it('is signed in a way the push service can check', () => {
    const now = Date.UTC(2027, 0, 4, 10)
    const [, t, k] = stamp('https://web.push.apple.com/abc', jwk, now).match(/^vapid t=(.+), k=(.+)$/)!
    const [head, body, signature] = t.split('.')
    expect(JSON.parse(un64(body).toString())).toEqual({ aud: 'https://web.push.apple.com', exp: now / 1000 + 43200, sub: 'https://youngdamon-a11y.github.io/forge/' })
    expect(un64(k)).toHaveLength(65)
    const { d: _, ...pub } = jwk
    expect(verify('sha256', Buffer.from(`${head}.${body}`), { key: createPublicKey({ key: pub, format: 'jwk' }), dsaEncoding: 'ieee-p1363' }, un64(signature))).toBe(true)
  })
})

it('knows UK time in winter and summer', () => {
  expect(london(Date.UTC(2027, 0, 4, 10))).toEqual({ weekday: 'Mon', date: '2027-01-04', sinceMidnight: 10 * 3600_000 })
  expect(london(Date.UTC(2027, 6, 5, 9))).toEqual({ weekday: 'Mon', date: '2027-07-05', sinceMidnight: 10 * 3600_000 })
  expect(london(Date.UTC(2027, 6, 4, 23, 30)).date).toBe('2027-07-05')
})

interface Row { endpoint: string; p256dh: string; auth: string; done: string; sent: string; created: string; v: number }

/** A stand-in for Google's database, GitHub and the push services. */
function world(start: number) {
  const phones: Record<string, { secret: Buffer; auth: string }> = {}
  const rows: Record<string, Row> = {}
  const docs: Record<string, Record<string, { stringValue: string }>> = { 'public/app': { apiKey: { stringValue: 'K' }, appId: { stringValue: '1:77:web:x' } } }
  const got: { who: string; at: number; text: string }[] = []
  const calls: string[] = []
  const o = { now: start, set: true, answer: {} as Record<string, number[]> }
  const add = (who: string, r: Partial<Row> = {}) => {
    const e = createECDH('prime256v1')
    e.generateKeys()
    phones[who] = { secret: e.getPrivateKey(), auth: Buffer.alloc(16, who).toString('base64url') }
    rows[who] = { endpoint: `https://web.push.apple.com/${who}`, p256dh: e.getPublicKey('base64url'), auth: phones[who].auth, done: '', sent: '', created: '2027-01-01T00:00:00Z', v: 1, ...r }
  }
  const fake = (async (input: string, init: RequestInit = {}) => {
    const url = decodeURIComponent(String(input))
    const reply = (status: number, body: unknown = {}) => new Response(JSON.stringify(body), { status })
    const auth = new Headers(init.headers).get('authorization')
    calls.push(`${init.method} ${url.split('?')[0].replace(/^https:\/\//, '')}`)
    const body = typeof init.body === 'string' ? JSON.parse(init.body) : null
    if (url.startsWith('https://web.push.apple.com/')) {
      const who = url.split('/').pop()!
      const status = o.answer[who]?.shift() ?? 201
      if (status < 300) got.push({ who, at: o.now, text: open(Buffer.from(init.body as Uint8Array), phones[who]) })
      return reply(status)
    }
    if (url.startsWith('https://github.test')) return reply(200, { value: 'from-github' })
    if (url.includes('sts.googleapis')) return o.set && body.subjectToken === 'from-github' ? reply(200, { access_token: 'swapped' }) : reply(400, { error: 'invalid_target' })
    if (url.endsWith(':generateAccessToken')) return auth === 'Bearer swapped' ? reply(200, { accessToken: 'robot' }) : reply(403)
    if (url.endsWith(':signJwt')) return auth === 'Bearer robot' && JSON.parse(body.payload).claims.sender ? reply(200, { signedJwt: 'signed' }) : reply(403)
    if (url.includes('signInWithCustomToken?key=K')) return body.token === 'signed' ? reply(200, { idToken: 'sender' }) : reply(400)
    if (url.endsWith('/documents:commit')) {
      if (auth !== 'Bearer sender') return reply(403)
      const [w] = body.writes
      const who = w.update.name.split('/').pop()
      if (!rows[who]) return reply(404)
      if (w.currentDocument.updateTime && w.currentDocument.updateTime !== `v${rows[who].v}`) return reply(400, { error: { status: 'FAILED_PRECONDITION' } })
      rows[who] = { ...rows[who], sent: w.update.fields.sent.stringValue, v: rows[who].v + 1 }
      return reply(200)
    }
    const path = url.split('/documents/')[1].split('?')[0]
    if (path.startsWith('public/') && init.method === 'GET') return docs[path] ? reply(200, { fields: docs[path] }) : reply(404)
    if (auth !== 'Bearer sender') return reply(403)
    const row = (k: string) => ({ name: `x/reminders/${k}`, createTime: rows[k].created, updateTime: `v${rows[k].v}`, fields: Object.fromEntries((['endpoint', 'p256dh', 'auth', 'done', 'sent'] as const).map((f) => [f, { stringValue: rows[k][f] }])) })
    if (path === 'reminders') {
      const names = Object.keys(rows)
      const from = Number(url.match(/pageToken=(\d+)/)?.[1] ?? 0)
      return reply(200, { documents: names.slice(from, from + 2).map(row), nextPageToken: from + 2 < names.length ? String(from + 2) : undefined })
    }
    if (path.startsWith('reminders/')) {
      const who = path.split('/')[1]
      if (init.method !== 'DELETE') return reply(403)
      delete rows[who]
      return reply(200)
    }
    if (init.method === 'GET') return docs[path] ? reply(200, { fields: docs[path] }) : reply(404)
    if (url.includes('exists=false') && docs[path]) return reply(409)
    docs[path] = body.fields
    return reply(200)
  }) as unknown as typeof fetch
  const lines: string[] = []
  const go = (what: Options['what'], more: Partial<Options> = {}) => {
    process.env.ACTIONS_ID_TOKEN_REQUEST_URL = 'https://github.test/?x=1'
    return main({ what, clock: () => o.now, sleep: async (ms) => { o.now += ms }, fetch: fake, log: (l) => lines.push(l), ...more })
  }
  return { add, rows, docs, got, calls, o, go, lines }
}
const MON = Date.UTC(2027, 0, 4)

describe('the Monday reminder', () => {
  it('waits for 10am, then reminds everyone who has not checked in, once', async () => {
    const w = world(MON + 9.1 * 3600_000)
    w.add('ann'); w.add('bob', { done: '2027-01-04' }); w.add('cat', { done: '2026-12-28', sent: '2026-12-28' }); w.add('dee', { created: '2027-01-04T10:05:00Z' })
    expect(await w.go('monday')).toEqual({ sent: 2, gone: 0, failed: 0 })
    expect(w.got.map((g) => [g.who, g.at])).toEqual([['ann', MON + 10 * 3600_000], ['cat', MON + 10 * 3600_000]])
    expect(JSON.parse(w.got[0].text)).toMatchObject({ web_push: 8030, notification: { title: 'Time for your Monday check-in', navigate: 'https://youngdamon-a11y.github.io/forge/#/check-in' } })
    w.o.now += 23 * 60_000
    expect((await w.go('monday')).sent).toBe(0)
    w.o.now = MON + 7 * 864e5 + 11 * 3600_000
    expect((await w.go('monday')).sent).toBe(4)
  })
  it('sends one each when two runs overlap', async () => {
    const w = world(MON + 10.5 * 3600_000)
    w.add('ann'); w.add('bob'); w.add('cat')
    const both = await Promise.all([w.go('monday'), w.go('monday')])
    expect(both[0].sent + both[1].sent).toBe(3)
    expect(w.got.map((g) => g.who).sort()).toEqual(['ann', 'bob', 'cat'])
  })
  it('does nothing on other days', async () => {
    const w = world(MON + 34 * 3600_000)
    w.add('ann')
    expect((await w.go('monday')).sent).toBe(0)
    expect(w.calls).toEqual([])
  })
  it('tries again after a hiccup, forgets phones that are gone, and retries failures next run', async () => {
    const w = world(MON + 10.2 * 3600_000)
    w.add('ann'); w.add('bob'); w.add('cat')
    Object.assign(w.o.answer, { ann: [503, 201], bob: [410], cat: [403] })
    expect(await w.go('monday')).toEqual({ sent: 1, gone: 1, failed: 1 })
    expect(Object.keys(w.rows)).toEqual(['ann', 'cat'])
    expect((await w.go('monday')).sent).toBe(1)
    expect(w.got.map((g) => g.who)).toEqual(['ann', 'cat'])
  })
  it('never posts to an address that is not a push service', async () => {
    const w = world(MON + 10.2 * 3600_000)
    w.add('ann', { endpoint: 'https://evil.example/push.apple.com/' })
    expect((await w.go('monday')).failed).toBe(1)
    expect(w.calls.some((c) => c.includes('evil'))).toBe(false)
  })
  it('makes one key and keeps it', async () => {
    const w = world(MON)
    await w.go('prepare')
    const first = w.docs['sender/key'].jwk.stringValue
    expect(w.docs['public/push'].key.stringValue).toBe(publicKey(JSON.parse(first)))
    await w.go('prepare')
    expect(w.docs['sender/key'].jwk.stringValue).toBe(first)
    expect(JSON.stringify(w.docs['public/push'])).not.toContain(JSON.parse(first).d)
  })
  it('sends a test to the newest phone only', async () => {
    const w = world(MON + 40 * 3600_000)
    w.add('ann'); w.add('bob', { v: 5 })
    expect((await w.go('test')).sent).toBe(1)
    expect(w.got.map((g) => g.who)).toEqual(['bob'])
    expect(w.rows.bob.sent).toBe('')
  })
  it('is quiet before it has been set up, and loud if it breaks later', async () => {
    const w = world(MON + 10 * 3600_000)
    w.o.set = false
    expect((await w.go('monday')).sent).toBe(0)
    expect(w.lines.join()).toContain('not set up yet')
    w.docs['public/push'] = { key: { stringValue: 'x' } }
    await expect(w.go('monday')).rejects.toThrow('Swapping passes')
  })
  it('never prints who anyone is', async () => {
    const w = world(MON + 10 * 3600_000)
    w.add('ann'); w.add('bob'); w.o.answer.bob = [403]
    await w.go('monday')
    expect(w.lines.join(' ')).not.toMatch(/ann|bob|apple/)
  })
})
