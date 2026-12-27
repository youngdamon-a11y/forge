import { useEffect, useState } from 'react'
import { isNative, Music, type NowPlaying } from '../lib/native'
import { useStore } from '../lib/store'
import { Icon, IconButton, toast } from './ui'

const failed = () => toast("Couldn't reach the Music app.")

export function useNowPlaying() {
  const [now, setNow] = useState<NowPlaying | null>(null)
  useEffect(() => {
    if (!isNative) return
    let live = true
    const take = (s: NowPlaying) => live && setNow((old) => ({ ...s, artwork: s.artwork ?? (old?.title === s.title ? old?.artwork : undefined) }))
    void Music.state().then(take, () => {})
    const handle = Music.addListener('change', take)
    return () => {
      live = false
      void handle.then((h) => h.remove())
    }
  }, [])
  return [now, setNow] as const
}

/** Full controls in the iPhone app. On the web, iOS only lets a page open the Music app. */
export function MusicBar() {
  const links = useStore((s) => s.music)
  const [now, setNow] = useNowPlaying()

  if (!isNative) {
    return (
      <div className="chips">
        <a className="chip row" style={{ gap: 8, textDecoration: 'none' }} href="music://"><Icon name="music" />Apple Music</a>
        {links.map((l) => <a key={l.id} className="chip row" style={{ textDecoration: 'none' }} href={l.url} target="_blank" rel="noreferrer">{l.name}</a>)}
      </div>
    )
  }
  if (!now?.authorized) {
    return (
      <button type="button" className="btn wide" onClick={() => Music.requestAccess().then(() => Music.state()).then(setNow, failed)}>
        <Icon name="music" />Control Apple Music here
      </button>
    )
  }
  const act = (work: Promise<void>) => void work.catch(failed)
  return (
    <div className="card nowplaying" style={{ padding: 10 }}>
      <button type="button" className="art" aria-label="Open Apple Music" onClick={() => act(Music.open())}>
        {now.artwork ? <img src={now.artwork} alt="" /> : <Icon name="music" />}
      </button>
      <div className="grow" style={{ flex: 1, minWidth: 0 }}>
        <div className="clip" style={{ fontWeight: 620 }}>{now.title ?? 'Nothing playing'}</div>
        <div className="clip small muted">{now.artist ?? 'Press play to pick up where you left off'}</div>
      </div>
      <IconButton name="prev" label="Previous track" onClick={() => act(Music.previous())} />
      <IconButton name={now.playing ? 'pause' : 'play'} label={now.playing ? 'Pause' : 'Play'} onClick={() => act(Music.toggle())} />
      <IconButton name="next" label="Next track" onClick={() => act(Music.next())} />
    </div>
  )
}
