import { Capacitor, registerPlugin, type PluginListenerHandle } from '@capacitor/core'
import type { HealthDay, HealthWorkout } from './types'

export const isNative = Capacitor.isNativePlatform()

/** Implemented in ios/App/App/HealthPlugin.swift. */
export interface HealthPlugin {
  available(): Promise<{ available: boolean }>
  requestAccess(): Promise<void>
  read(o: { days: number }): Promise<{
    days: HealthDay[]
    weights: { id: string; at: number; kg: number }[]
    workouts: HealthWorkout[]
  }>
  saveWorkout(o: { id: string; start: number; end: number; kcal: number; name: string }): Promise<void>
  saveWeight(o: { id: string; at: number; kg: number }): Promise<void>
  saveFood(o: { id: string; at: number; kcal: number; p: number; c: number; f: number; fibre: number; name: string }): Promise<void>
  saveWater(o: { id: string; at: number; ml: number }): Promise<void>
  remove(o: { id: string }): Promise<void>
}

export interface NowPlaying {
  authorized: boolean
  playing: boolean
  title?: string
  artist?: string
  /** A data URL, sent only when the track changes. */
  artwork?: string
}

/** Implemented in ios/App/App/MusicPlugin.swift. */
export interface MusicPlugin {
  requestAccess(): Promise<{ authorized: boolean }>
  state(): Promise<NowPlaying>
  toggle(): Promise<void>
  next(): Promise<void>
  previous(): Promise<void>
  open(): Promise<void>
  playlists(): Promise<{ playlists: { id: string; name: string; count: number }[] }>
  playPlaylist(o: { id: string }): Promise<void>
  addListener(event: 'change', fn: (s: NowPlaying) => void): Promise<PluginListenerHandle>
}

/** Implemented in ios/App/App/BackupPlugin.swift. Files land in the Files app under Forge. */
export interface BackupPlugin {
  save(o: { name: string; text: string }): Promise<void>
  share(o: { name: string; text: string }): Promise<void>
}

export const Health = registerPlugin<HealthPlugin>('ForgeHealth')
export const Music = registerPlugin<MusicPlugin>('ForgeMusic')
export const Backup = registerPlugin<BackupPlugin>('ForgeBackup')
