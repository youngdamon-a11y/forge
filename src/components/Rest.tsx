import { useEffect, useState } from 'react'
import { useStore } from '../lib/store'
import { changeRest, finishRest, stopRest } from '../lib/timer'
import { clock } from '../lib/util'
import { Meter } from './ui'

/** Re-renders on a steady beat. Times come from the clock, so a paused tab catches up when it returns. */
export function useNow(active: boolean, every = 250): number {
  const [now, setNow] = useState(Date.now())
  useEffect(() => {
    if (!active) return
    setNow(Date.now())
    const t = setInterval(() => setNow(Date.now()), every)
    return () => clearInterval(t)
  }, [active, every])
  return now
}

export function useRest(): { left: number; total: number } | null {
  const rest = useStore((s) => s.rest)
  const now = useNow(rest !== null)
  const left = rest ? Math.max(0, (rest.endsAt - now) / 1000) : 0
  const over = rest !== null && now >= rest.endsAt
  useEffect(() => {
    if (over) finishRest()
  }, [over])
  return rest && !over ? { left, total: rest.total } : null
}

export function RestBar() {
  const rest = useRest()
  if (!rest) return null
  return (
    <div className="restbar">
      <Meter value={rest.left} max={rest.total} label="Rest left" />
      <div className="between">
        <button type="button" className="btn slim" onClick={() => changeRest(-15)} aria-label="15 seconds less">−15</button>
        <span className="num tnum" style={{ fontSize: 30 }} role="timer">{clock(Math.ceil(rest.left))}</span>
        <button type="button" className="btn slim" onClick={() => changeRest(15)} aria-label="15 seconds more">+15</button>
        <button type="button" className="btn slim main" onClick={stopRest}>Skip</button>
      </div>
    </div>
  )
}
