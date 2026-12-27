import { useEffect, useRef, useState } from 'react'
import { ANIMS, type Anim, type Front, type Side } from '../data/poses'
import type { Exercise, Muscle } from '../lib/types'

type P = [number, number]
const TORSO = 34
const UPPER = 19
const FORE = 18
const THIGH = 27
const SHIN = 27

/** Finds the elbow or knee between two fixed points, keeping both bones the same length. */
function joint(root: P, end: P, l1: number, l2: number, bend: number): { mid: P; tip: P } {
  const dx = end[0] - root[0]
  const dy = end[1] - root[1]
  const d = Math.min(l1 + l2 - 0.05, Math.max(Math.abs(l1 - l2) + 0.6, Math.hypot(dx, dy)))
  const base = Math.atan2(dy, dx)
  const angle = base + bend * Math.acos((l1 * l1 + d * d - l2 * l2) / (2 * l1 * d))
  return {
    mid: [root[0] + l1 * Math.cos(angle), root[1] + l1 * Math.sin(angle)],
    tip: [root[0] + d * Math.cos(base), root[1] + d * Math.sin(base)],
  }
}

const mix = (a: number, b: number, k: number) => a + (b - a) * k
const mixP = (a: P, b: P, k: number): P => [mix(a[0], b[0], k), mix(a[1], b[1], k)]
const path = (...pts: P[]) => 'M' + pts.map((p) => `${p[0].toFixed(1)} ${p[1].toFixed(1)}`).join('L')

const PART: Partial<Record<Muscle, string>> = {
  chest: 'torso', back: 'torso', core: 'torso', shoulders: 'shoulder', biceps: 'upper', triceps: 'upper',
  forearms: 'fore', quads: 'thigh', hamstrings: 'thigh', glutes: 'hip', calves: 'shin',
}

function Limb({ pts, on, far }: { pts: P[]; on?: boolean; far?: boolean }) {
  return <path d={path(...pts)} className={`fig-limb${on ? ' on' : ''}${far ? ' far' : ''}`} />
}

function SideFigure({ anim, pose, part }: { anim: Anim; pose: Side; part?: string }) {
  const rad = (pose.t * Math.PI) / 180
  const dir: P = [Math.sin(rad), -Math.cos(rad)]
  const hip = pose.h
  const sh: P = [hip[0] + TORSO * dir[0], hip[1] + TORSO * dir[1]]
  const head: P = [sh[0] + 14 * dir[0], sh[1] + 14 * dir[1]]
  const eb = anim.eb ?? 1
  const arm = joint(sh, pose.a, UPPER, FORE, eb)
  const arm2 = pose.a2 && joint(sh, pose.a2, UPPER, FORE, eb)
  const leg = joint(hip, pose.f, THIGH, SHIN, -1)
  const leg2 = pose.f2 && joint(hip, pose.f2, THIGH, SHIN, -1)
  // The foot sits at a right angle to the shin unless it's planted.
  const toeFor = (l: { mid: P; tip: P }): P => {
    if (l.tip[1] > 128) return [l.tip[0] + 9, l.tip[1] + 3]
    const a = Math.atan2(l.tip[1] - l.mid[1], l.tip[0] - l.mid[0]) - Math.PI / 2
    return [l.tip[0] + 9 * Math.cos(a), l.tip[1] + 9 * Math.sin(a)]
  }
  const hand = arm.tip
  const across: P = [-dir[1], dir[0]]
  return (
    <>
      {anim.cable && <path className="fig-cable" d={path(anim.cable, anim.cableFoot ? leg.tip : hand)} />}
      {anim.gear === 'pad' && (
        <path className="fig-prop" d={path(
          [hip[0] - 8 * across[0], hip[1] - 8 * across[1]],
          [head[0] - 8 * across[0], head[1] - 8 * across[1]],
        )} />
      )}
      {leg2 && <><Limb far pts={[hip, leg2.mid, leg2.tip]} /><Limb far pts={[leg2.tip, toeFor(leg2)]} /></>}
      {arm2 && <Limb far pts={[sh, arm2.mid, arm2.tip]} />}
      {anim.gear === 'backbar' && <Plate at={[sh[0] - 5 * across[0], sh[1] - 5 * across[1] - 2]} />}
      <Limb pts={[hip, leg.mid]} on={part === 'thigh'} />
      <Limb pts={[leg.mid, leg.tip]} on={part === 'shin'} />
      <Limb pts={[leg.tip, pose.toe ?? toeFor(leg)]} />
      <path d={path(hip, sh)} className={`fig-torso${part === 'torso' ? ' on' : ''}`} />
      <circle cx={head[0]} cy={head[1]} r={8} className="fig-head" />
      {part === 'hip' && <circle cx={hip[0]} cy={hip[1]} r={7.5} className="fig-spot" />}
      {anim.gear === 'hipbar' && <Plate at={[hip[0], hip[1] - 9]} />}
      {anim.gear === 'chestdb' && <Dumbbell at={hand} upright />}
      <g className="fig-front">
        <Limb pts={[sh, arm.mid]} on={part === 'upper'} />
        <Limb pts={[arm.mid, hand]} on={part === 'fore'} />
      </g>
      {part === 'shoulder' && <circle cx={sh[0]} cy={sh[1]} r={6.5} className="fig-spot" />}
      {(anim.gear === 'bar' || anim.gear === 'frontbar') && <Plate at={hand} />}
      {anim.gear === 'db' && <Dumbbell at={hand} />}
      {anim.gear === 'kb' && <circle cx={hand[0] + 6 * Math.sign(hand[0] - 95)} cy={hand[1] + 5} r={7} className="fig-iron" />}
      {anim.gear === 'wheel' && <circle cx={hand[0]} cy={hand[1]} r={11} className="fig-plate" />}
      {anim.gear === 'handle' && <path className="fig-grip" d={path([hand[0], hand[1] - 5], [hand[0], hand[1] + 5])} />}
      {anim.gear === 'stick' && <circle cx={hand[0]} cy={hand[1]} r={4} className="fig-iron" />}
      {anim.gear === 'footpad' && <circle cx={leg.tip[0]} cy={leg.tip[1]} r={6} className="fig-iron" />}
      {anim.gear === 'sled' && (
        <path className="fig-grip thick" d={path([leg.tip[0] - 6, leg.tip[1] - 18], [leg.tip[0] + 18, leg.tip[1] + 14])} />
      )}
    </>
  )
}

function FrontFigure({ anim, pose, part }: { anim: Anim; pose: Front; part?: string }) {
  const shY = pose.h - pose.len
  const sh: P = [112, shY]
  const hip: P = [107, pose.h]
  const eb = anim.eb ?? 1
  const arm = joint(sh, [100 + pose.a[0], pose.a[1]], UPPER, FORE, eb)
  const leg = joint(hip, [100 + pose.f[0], pose.f[1]], THIGH, SHIN, -1)
  const flip = ([x, y]: P): P => [200 - x, y]
  const hand = arm.tip
  const leaning = pose.len < 20
  const each = (fn: (m: (p: P) => P, key: string) => React.ReactNode) => [fn((p) => p, 'r'), fn(flip, 'l')]
  return (
    <>
      {anim.cable && each((m, k) => <path key={k} className="fig-cable" d={path(m([100 + anim.cable![0], anim.cable![1]]), m(anim.cable![0] ? hand : [100, hand[1]]))} />)}
      {each((m, k) => (
        <g key={k}>
          <Limb pts={[m(hip), m(leg.mid)]} on={part === 'thigh'} />
          <Limb pts={[m(leg.mid), m(leg.tip), m([leg.tip[0] + 5, leg.tip[1] + 3])]} on={part === 'shin'} />
        </g>
      ))}
      <path d={`M88 ${shY}L112 ${shY}L107 ${pose.h}L93 ${pose.h}Z`} className={`fig-trunk${part === 'torso' ? ' on' : ''}`} />
      {!leaning && <circle cx={100} cy={shY - 16} r={8} className="fig-head" />}
      {(anim.gear === 'bar' || anim.gear === 'stick') && <FrontBar y={hand[1]} plates={anim.gear === 'bar'} half={anim.gear === 'bar' ? 62 : Math.max(20, hand[0] - 100 + 8)} />}
      {each((m, k) => (
        <g key={k}>
          <Limb pts={[m(sh), m(arm.mid)]} on={part === 'upper'} />
          <Limb pts={[m(arm.mid), m(hand)]} on={part === 'fore'} />
          {part === 'shoulder' && <circle cx={m(sh)[0]} cy={sh[1]} r={6.5} className="fig-spot" />}
          {part === 'hip' && <circle cx={m(hip)[0]} cy={hip[1]} r={6.5} className="fig-spot" />}
          {anim.gear === 'db' && <Dumbbell at={m(hand)} />}
          {anim.gear === 'handle' && <path className="fig-grip" d={path([m(hand)[0], hand[1] - 5], [m(hand)[0], hand[1] + 5])} />}
        </g>
      ))}
      {leaning && <circle cx={100} cy={shY + 6} r={8} className="fig-head ringed" />}
    </>
  )
}

const Plate = ({ at }: { at: P }) => (
  <g>
    <circle cx={at[0]} cy={at[1]} r={13} className="fig-plate" />
    <circle cx={at[0]} cy={at[1]} r={2.6} className="fig-iron" />
  </g>
)

const Dumbbell = ({ at, upright }: { at: P; upright?: boolean }) => (
  <g transform={`translate(${at[0].toFixed(1)} ${at[1].toFixed(1)})${upright ? ' rotate(90)' : ''}`}>
    <path d="M-7 0L7 0" className="fig-grip" />
    <path d="M-7 -4.5L-7 4.5M7 -4.5L7 4.5" className="fig-grip thick" />
  </g>
)

const FrontBar = ({ y, plates, half }: { y: number; plates: boolean; half: number }) => (
  <g>
    <path d={`M${100 - half} ${y}L${100 + half} ${y}`} className="fig-grip" />
    {plates && <path d={`M${106 - half} ${y - 14}L${106 - half} ${y + 14}M${94 + half} ${y - 14}L${94 + half} ${y + 14}`} className="fig-grip thick" />}
  </g>
)

/**
 * Two keyframes ease back and forth; more than two loop round.
 * Any phase is safe: the first frame after a page load can be stamped just before the start, so it can be negative.
 */
export function poseAt(anim: Anim, turns: number): Side | Front {
  const phase = turns - Math.floor(turns)
  const n = anim.k.length
  let i: number, j: number, k: number
  if (n === 2) {
    ;[i, j, k] = [0, 1, (1 - Math.cos(phase * 2 * Math.PI)) / 2]
  } else {
    const at = phase * n
    i = Math.floor(at) % n
    j = (i + 1) % n
    k = at - Math.floor(at)
  }
  if (anim.view === 'front') {
    const [a, b] = [anim.k[i], anim.k[j]]
    return { h: mix(a.h, b.h, k), len: mix(a.len, b.len, k), a: mixP(a.a, b.a, k), f: mixP(a.f, b.f, k) }
  }
  const [a, b] = [anim.k[i], anim.k[j]]
  const opt = (x?: P, y?: P, fx?: P, fy?: P) => (x || y ? mixP((x ?? fx)!, (y ?? fy)!, k) : undefined)
  const toe = (s: Side): P => s.toe ?? [s.f[0] + 9, s.f[1] + 3]
  return {
    h: mixP(a.h, b.h, k), t: mix(a.t, b.t, k), a: mixP(a.a, b.a, k), f: mixP(a.f, b.f, k),
    a2: opt(a.a2, b.a2, a.a, b.a), f2: opt(a.f2, b.f2, a.f, b.f),
    toe: a.toe || b.toe ? mixP(toe(a), toe(b), k) : undefined,
  }
}

/** Crops a still to the body, so it stays readable at list size. */
function closeUp(anim: Anim, pose: Side | Front): string {
  let xs: number[], ys: number[]
  if (anim.view === 'front') {
    const f = pose as Front
    xs = [f.a[0], -f.a[0], f.f[0], -f.f[0], 14, -14].map((x) => 100 + x)
    ys = [f.h, f.h - f.len - 24, f.a[1], f.f[1]]
  } else {
    const s = pose as Side
    const [dx, dy] = [Math.sin((s.t * Math.PI) / 180), -Math.cos((s.t * Math.PI) / 180)]
    const pts: P[] = [s.h, [s.h[0] + 56 * dx, s.h[1] + 56 * dy], s.a, s.f, [s.f[0] + 9, s.f[1]]]
    if (s.a2) pts.push(s.a2)
    if (s.f2) pts.push(s.f2)
    xs = pts.map((q) => q[0])
    ys = pts.map((q) => q[1])
  }
  const [x0, x1, y0, y1] = [Math.min(...xs) - 12, Math.max(...xs) + 12, Math.min(...ys) - 10, Math.max(...ys) + 8]
  // One shape for every thumbnail, with the body centred and never blown up past a standing figure.
  const h = Math.max(96, y1 - y0, ((x1 - x0) * 145) / 200)
  const w = (h * 200) / 145
  const top = y1 > 124 ? Math.max(y1, 143) - h : (y0 + y1 - h) / 2
  return [(x0 + x1 - w) / 2, top, w, h].map((n) => n.toFixed(1)).join(' ')
}

const stillQuery = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches

interface Props {
  exercise: Pick<Exercise, 'anim' | 'muscle' | 'name'>
  /** Moving figures cost a frame loop each, so lists show a still. */
  moving?: boolean
  phase?: number
}

export function Figure({ exercise, moving = false, phase = 0.5 }: Props) {
  const anim = ANIMS[exercise.anim]
  const [at, setAt] = useState(phase)
  const frame = useRef(0)
  const secs = anim?.secs ?? 3

  useEffect(() => {
    if (!moving || !anim || stillQuery()) return
    const t0 = performance.now()
    const tick = (t: number) => {
      setAt((t - t0) / 1000 / secs)
      frame.current = requestAnimationFrame(tick)
    }
    frame.current = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(frame.current)
  }, [moving, anim, secs])

  if (!anim) {
    return (
      <svg viewBox="0 0 200 145" className="fig" aria-hidden="true">
        <FrontBar y={72} plates half={62} />
      </svg>
    )
  }
  const pose = poseAt(anim, at)
  const part = PART[exercise.muscle]
  return (
    <svg viewBox={moving ? '0 0 200 145' : closeUp(anim, pose)} className={moving ? 'fig' : 'fig still'} role="img" aria-label={`${exercise.name} demonstration`}>
      <path className="fig-floor" d="M8 141L192 141" />
      {anim.props?.map((p, i) =>
        p[0] === 'line'
          ? <path key={i} className="fig-prop" d={path([p[1], p[2]], [p[3], p[4]])} />
          : <circle key={i} className="fig-ring" cx={p[1]} cy={p[2]} r={p[3]} />,
      )}
      {anim.view === 'side'
        ? <SideFigure anim={anim} pose={pose as Side} part={part} />
        : <FrontFigure anim={anim} pose={pose as Front} part={part} />}
    </svg>
  )
}
