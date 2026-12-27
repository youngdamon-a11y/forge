import { cloudConfig } from './config'

// Signing in goes to Google's page and straight back here. Firebase's own pop-up and redirect helpers rely on a second
// website, which iPhones wall off, and pop-ups can't report back to an app opened from the home screen.

export type Purpose = 'sign-in' | 'delete'
interface Pending { state: string; nonce: string; purpose: Purpose; at: number }
export type SignInReply = { idToken: string; purpose: Purpose } | { error: string }

const KEY = 'forge-sign-in'
const random = () => Array.from(crypto.getRandomValues(new Uint8Array(20)), (b) => b.toString(16).padStart(2, '0')).join('')
const home = () => new URL('./', location.href.split('#')[0]).href

export function goToGoogle(purpose: Purpose = 'sign-in', email?: string) {
  const p: Pending = { state: random(), nonce: random(), purpose, at: Date.now() }
  localStorage.setItem(KEY, JSON.stringify(p))
  const q = new URLSearchParams({
    client_id: cloudConfig!.clientId, redirect_uri: home(), response_type: 'id_token', scope: 'openid email profile',
    state: p.state, nonce: p.nonce, prompt: 'select_account', ...(email && { login_hint: email }),
  })
  location.assign(`https://accounts.google.com/o/oauth2/v2/auth?${q}`)
}

export function readReply(hash: string, saved: string | null, now = Date.now()): SignInReply | null {
  const q = new URLSearchParams(hash.replace(/^#/, ''))
  const idToken = q.get('id_token')
  const error = q.get('error')
  if (!q.has('state') || (!idToken && !error)) return null
  let p: Pending | null = null
  try {
    p = JSON.parse(saved ?? 'null')
  } catch { /* treated as missing */ }
  if (error) return { error: error === 'access_denied' ? 'Sign-in was cancelled.' : `Google didn't finish signing you in (${error}).` }
  // Only accept an answer to a question this phone asked in the last 15 minutes.
  if (!p || p.state !== q.get('state') || now - p.at > 15 * 60e3) return { error: "That sign-in didn't match this phone. Try again." }
  try {
    const claims = JSON.parse(atob(idToken!.split('.')[1].replace(/-/g, '+').replace(/_/g, '/')))
    if (claims.nonce !== p.nonce) throw new Error()
  } catch {
    return { error: "That sign-in didn't match this phone. Try again." }
  }
  return { idToken: idToken!, purpose: p.purpose }
}

/** Called once as the app opens. Takes Google's answer out of the address before anything else can see it. */
export function takeReply(): SignInReply | null {
  const reply = readReply(location.hash, localStorage.getItem(KEY))
  if (!reply) return null
  localStorage.removeItem(KEY)
  history.replaceState(null, '', '#/account')
  return reply
}
