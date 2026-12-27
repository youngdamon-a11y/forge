import { Haptics, NotificationType } from '@capacitor/haptics'
import { LocalNotifications } from '@capacitor/local-notifications'
import { isNative } from './native'
import { getState, setState } from './store'

let audio: AudioContext | null = null

/** iOS only allows sound after a tap, so call this from one. */
export function primeSound() {
  if (!getState().settings.sound) return
  // "ambient" mixes with Apple Music. Without it, the first beep pauses your song.
  const session = (navigator as { audioSession?: { type: string } }).audioSession
  if (session) session.type = 'ambient'
  audio ??= new AudioContext()
  if (audio.state !== 'running') void audio.resume()
}

function beep() {
  if (!audio || audio.state !== 'running') return
  for (const [at, hz] of [[0, 880], [0.18, 880], [0.36, 1320]]) {
    const osc = audio.createOscillator()
    const gain = audio.createGain()
    const t = audio.currentTime + at
    osc.frequency.value = hz
    gain.gain.setValueAtTime(0.0001, t)
    gain.gain.exponentialRampToValueAtTime(0.5, t + 0.01)
    gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.15)
    osc.connect(gain).connect(audio.destination)
    osc.start(t)
    osc.stop(t + 0.16)
  }
}

const NOTE = 1

async function schedule(endsAt: number) {
  if (!isNative) return
  try {
    let { display } = await LocalNotifications.checkPermissions()
    if (display === 'prompt') ({ display } = await LocalNotifications.requestPermissions())
    if (display !== 'granted') return
    await LocalNotifications.cancel({ notifications: [{ id: NOTE }] })
    // The rest may have been skipped or changed while the permission prompt was open.
    if (getState().rest?.endsAt !== endsAt || endsAt < Date.now() + 1000) return
    await LocalNotifications.schedule({
      notifications: [{ id: NOTE, title: 'Rest over', body: 'Time for your next set.', schedule: { at: new Date(endsAt) } }],
    })
  } catch (e) {
    console.warn('Rest alert not scheduled', e)
  }
}

export function startRest(secs: number) {
  if (secs <= 0) return
  const endsAt = Date.now() + secs * 1000
  void setState({ rest: { endsAt, total: secs } })
  void schedule(endsAt)
}

export function changeRest(by: number) {
  const { rest } = getState()
  if (!rest) return
  const endsAt = rest.endsAt + by * 1000
  if (endsAt <= Date.now()) return stopRest()
  void setState({ rest: { endsAt, total: Math.max(1, rest.total + by) } })
  void schedule(endsAt)
}

export function stopRest() {
  void setState({ rest: null })
  if (isNative) void LocalNotifications.cancel({ notifications: [{ id: NOTE }] }).catch(() => {})
}

/** Called once the countdown reaches zero while the app is open. */
export function finishRest() {
  const { rest, settings } = getState()
  if (!rest) return
  // Coming back long after it ended, a beep would only confuse.
  const late = Date.now() - rest.endsAt > 5000
  void setState({ rest: null })
  if (late) return
  if (settings.sound) beep()
  if (isNative) void Haptics.notification({ type: NotificationType.Success }).catch(() => {})
}

export const tick = () => {
  if (isNative) void Haptics.selectionChanged().catch(() => {})
}
