import { useEffect, useState } from 'react'
import { toast } from '../../components/ui'
import { getState } from '../store'
import { beforeSignOut, cloud, getAccount } from './account'
import { hasAccounts } from './config'

/** hidden covers phones and browsers that can't do it, including Safari before Forge is on the home screen. */
export type Reminder = 'hidden' | 'off' | 'on' | 'blocked'

const able = () => hasAccounts && 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window
const here = async () => (able() ? (await navigator.serviceWorker.getRegistration())?.pushManager : undefined)
const bytes = (x: string) => Uint8Array.from(atob(x.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0))

/** The sender's public key. Fetched ahead of time, because iPhones only ask for permission straight after a tap. */
let key: string | null = null

async function look(uid: string): Promise<Reminder> {
  const push = await here()
  if (!push) return 'hidden'
  const fb = await cloud()
  key ??= await fb.pushKey()
  if (!key) return 'hidden'
  if (Notification.permission === 'denied') return 'blocked'
  const sub = await push.getSubscription()
  return sub && (await fb.reminderFor(uid)) === sub.endpoint ? 'on' : 'off'
}

async function turnOn(uid: string): Promise<Reminder> {
  const asked = await Notification.requestPermission()
  if (asked !== 'granted') return asked === 'denied' ? 'blocked' : 'off'
  const push = await here()
  if (!push || !key) return 'hidden'
  const start = () => push.subscribe({ userVisibleOnly: true, applicationServerKey: bytes(key!) })
  const sub = await start().catch(async (e: Error) => {
    // Left over from a different key. Start again with this one.
    if (e.name !== 'InvalidStateError') throw e
    await (await push.getSubscription())?.unsubscribe()
    return start()
  })
  const { endpoint, keys } = sub.toJSON()
  const plain = (k = '') => k.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
  await (await cloud()).saveReminder(uid, { endpoint: endpoint!, p256dh: plain(keys?.p256dh), auth: plain(keys?.auth) }, getState().checkIns.at(-1)?.id ?? '')
  return 'on'
}

/** Stops reminders. With `everywhere`, also when they go to another of your phones. Never throws. */
export async function stopReminder(everywhere: boolean) {
  const uid = getAccount().user?.uid
  if (!uid) return
  try {
    const sub = await (await here())?.getSubscription()
    if (!sub && !everywhere) return
    const fb = await cloud()
    const sentTo = await fb.reminderFor(uid)
    if (sentTo && (everywhere || sentTo === sub?.endpoint)) await fb.removeReminder(uid)
    await sub?.unsubscribe()
  } catch (e) {
    console.warn("The reminder couldn't be turned off", e)
  }
}

beforeSignOut(() => stopReminder(false))

export function useReminder() {
  const uid = getAccount().user?.uid
  const [state, setState] = useState<Reminder>('hidden')
  const [busy, setBusy] = useState(false)
  useEffect(() => {
    let current = true
    if (uid) void look(uid).then((r) => current && setState(r), () => undefined) // No signal: leave it hidden.
    return () => { current = false }
  }, [uid])
  const change = async (on: boolean) => {
    if (!uid || busy) return
    setBusy(true)
    setState(on ? 'on' : 'off') // Moves with the tap, and back again if it doesn't work.
    try {
      if (on) {
        const next = await turnOn(uid)
        setState(next)
        if (next === 'on') toast("Done. You'll get a reminder on Mondays at 10am.")
      } else {
        await (await cloud()).removeReminder(uid)
        await (await (await here())?.getSubscription())?.unsubscribe()
      }
    } catch (e) {
      setState(on ? 'off' : 'on')
      console.warn('Reminder', e)
      toast(on ? "The reminder couldn't be turned on. Try again." : "The reminder couldn't be turned off. Try again.")
    }
    setBusy(false)
  }
  return { state, busy, change }
}
