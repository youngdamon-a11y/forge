import { Backup, isNative } from './native'
import { deletePhoto, emptyState, getState, listPhotos, replaceState, savePhoto, setState } from './store'
import type { State } from './types'
import { dayKey } from './util'

interface BackupFile {
  app: 'forge'
  version: 1
  savedAt: string
  state: State
  photos: { id: string; date: string; data: string }[]
}

const toDataUrl = (blob: Blob): Promise<string> =>
  new Promise((resolve, reject) => {
    const r = new FileReader()
    r.onload = () => resolve(r.result as string)
    r.onerror = () => reject(r.error)
    r.readAsDataURL(blob)
  })

async function backupText(withPhotos: boolean): Promise<string> {
  const photos = withPhotos ? await listPhotos() : []
  const file: BackupFile = {
    app: 'forge', version: 1, savedAt: new Date().toISOString(), state: getState(),
    photos: await Promise.all(photos.map(async (p) => ({ id: p.id, date: p.date, data: await toDataUrl(p.blob) }))),
  }
  return JSON.stringify(file)
}

/** Opens the share sheet, or downloads where there isn't one. False means the person closed it. */
export async function shareText(name: string, text: string, type: string): Promise<boolean> {
  if (isNative) {
    try {
      await Backup.share({ name, text })
      return true
    } catch (e) {
      if ((e as { code?: string }).code === 'CANCELLED') return false
      throw e
    }
  }
  const file = new File([text], name, { type })
  if (navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file] })
      return true
    } catch (e) {
      if (e instanceof DOMException && e.name === 'AbortError') return false
    }
  }
  const a = document.createElement('a')
  a.href = URL.createObjectURL(file)
  a.download = name
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 30000)
  return true
}

export async function exportBackup(): Promise<boolean> {
  const saved = await shareText(`forge-backup-${dayKey()}.json`, await backupText(true), 'application/json')
  if (saved) await setState((s) => ({ settings: { ...s.settings, lastBackupAt: Date.now() } }))
  return saved
}

/** The iPhone app keeps a daily copy in Files. The web version can't write files on its own. */
export async function autoBackup(): Promise<void> {
  const { settings, workouts, foodLog } = getState()
  if (!isNative || (!workouts.length && !foodLog.length)) return
  if (settings.lastBackupAt && dayKey(settings.lastBackupAt) === dayKey()) return
  await Backup.save({ name: 'forge-latest.json', text: await backupText(false) })
  await setState((s) => ({ settings: { ...s.settings, lastBackupAt: Date.now() } }))
}

export function readBackup(text: string): BackupFile {
  let data: BackupFile
  try {
    data = JSON.parse(text)
  } catch {
    throw new Error("That file isn't a Forge backup.")
  }
  if (data?.app !== 'forge' || !data.state) throw new Error("That file isn't a Forge backup.")
  if (data.version !== 1) throw new Error('That backup came from a newer version of Forge. Update the app first.')
  const base = emptyState()
  const state = { ...base, ...data.state, settings: { ...base.settings, ...data.state.settings } }
  for (const key of Object.keys(base) as (keyof State)[]) {
    if (Array.isArray(base[key]) && !Array.isArray(state[key])) throw new Error('That backup is damaged, so nothing was changed.')
  }
  return { ...data, state, photos: data.photos ?? [] }
}

export async function restoreBackup(file: BackupFile): Promise<void> {
  const photos = await Promise.all(
    file.photos.map(async (p) => ({ id: p.id, date: p.date, blob: await (await fetch(p.data)).blob() })),
  )
  await replaceState(file.state)
  if (photos.length) {
    for (const old of await listPhotos()) await deletePhoto(old.id)
    for (const p of photos) await savePhoto(p)
  }
}
