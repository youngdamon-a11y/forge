import { useMemo } from 'react'
import { Figure } from '../components/Figure'
import { Icon, Section, Seg, Top, toast } from '../components/ui'
import { AREAS, buildBlast, LENGTHS, nextMix, type Area, type BlastFor, type Length } from '../lib/blast'
import { routineMinutes } from '../lib/program'
import { go, type Route } from '../lib/router'
import { useStore } from '../lib/store'
import { findExercise } from '../lib/training'
import type { Kit } from '../lib/types'
import { plural } from '../lib/util'
import { saveRoutine, startBlast } from '../lib/workout'
import { RoutineRows } from './Train'

// Short names, so all four fit across a phone.
const GEAR: { id: Kit; label: string }[] = [{ id: 'gym', label: 'Gym' }, { id: 'rack', label: 'Barbell' }, { id: 'dumbbells', label: 'Dumbbells' }, { id: 'bodyweight', label: 'Bodyweight' }]

/** A row of areas for the Train screen. */
export function BlastChips() {
  return (
    <Section title="Quick Blast" action={<button type="button" className="link" onClick={() => go('/blast')}>See all</button>}>
      <p className="muted" style={{ margin: '-4px 0 10px' }}>A short extra workout for one area.</p>
      <div className="chips">
        {AREAS.map((a) => <button type="button" className="chip" key={a.id} onClick={() => go(`/blast/${a.id}`)}>{a.label}</button>)}
      </div>
    </Section>
  )
}

export function BlastScreen({ id, route }: { id?: string; route: Route }) {
  const area = AREAS.find((a) => a.id === id)
  return area ? <OneBlast area={area} route={route} /> : <Areas />
}

function Areas() {
  return (
    <main className="screen">
      <Top title="Quick Blast" back="/train" />
      <p className="muted" style={{ marginBottom: 14 }}>A short extra workout for one area. Do it on its own or after your main workout. Your weekly plan stays the same.</p>
      <div className="cols2">
        {AREAS.map((a) => (
          <button type="button" className="card" key={a.id} aria-label={a.label} onClick={() => go(`/blast/${a.id}`)}>
            <Figure exercise={findExercise(a.pic, [])} />
            <span style={{ display: 'block', fontWeight: 650, marginTop: 8 }}>{a.label}</span>
          </button>
        ))}
      </div>
    </main>
  )
}

function OneBlast({ area, route }: { area: Area; route: Route }) {
  const profile = useStore((s) => s.profile)
  const level = profile?.level ?? 'some'
  const active = useStore((s) => s.active)
  // Choices live in the address, so they're still there after looking at an exercise.
  const asked = Number(route.query.get('min')) as Length
  const minutes = LENGTHS.includes(asked) ? asked : active ? 10 : 20
  const kit = GEAR.find((k) => k.id === route.query.get('kit'))?.id ?? profile?.kit ?? 'gym'
  const mix = Math.max(0, Math.floor(Number(route.query.get('mix'))) || 0)
  const want: BlastFor = { minutes, kit, level, mix }
  const blast = useMemo(() => buildBlast(area, { minutes, kit, level, mix }), [area, minutes, kit, level, mix])
  const other = nextMix(area, want)
  const show = (p: { min?: Length; kit?: Kit; mix?: number }) =>
    go(`/blast/${area.id}?${new URLSearchParams({ min: String(p.min ?? minutes), kit: p.kit ?? kit, mix: String(p.mix ?? mix) })}`, true)

  return (
    <main className="screen">
      <Top title={blast.name} back="/blast" />
      <div className="stack">
        <Seg label="Length" value={minutes} options={LENGTHS.map((n) => ({ id: n, label: `${n} min` }))} onChange={(min) => show({ min })} />
        <div className="chips" role="group" aria-label="Equipment">
          {GEAR.map((k) => <button type="button" className="chip" key={k.id} aria-pressed={k.id === kit} onClick={() => show({ kit: k.id, mix: 0 })}>{k.label}</button>)}
        </div>
        <button type="button" className="btn main wide" onClick={() => startBlast(blast)}><Icon name={active ? 'plus' : 'play'} />{active ? 'Add to my workout' : 'Start blast'}</button>
      </div>
      <p className="muted" style={{ margin: '14px 0' }}>{plural(blast.exercises.length, 'exercise')}, about {routineMinutes(blast)} minutes. Rests are short, so go lighter than usual and warm up with an easy set.</p>
      <RoutineRows exercises={blast.exercises} />
      <div className={other === null ? 'stack' : 'cols2'} style={{ marginTop: 14 }}>
        {other !== null && <button type="button" className="btn" style={{ background: 'var(--surface)' }} onClick={() => show({ mix: other })}><Icon name="swap" />Mix it up</button>}
        <button type="button" className="btn" style={{ background: 'var(--surface)' }} onClick={() => { saveRoutine(blast); toast('Saved to your routines.') }}>Save as routine</button>
      </div>
    </main>
  )
}
