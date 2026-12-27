import { useMemo, useState } from 'react'
import { Figure } from '../components/Figure'
import { Empty, Icon, NumInput, Section, Sheet, toast } from '../components/ui'
import { backupDue, exportBackup } from '../lib/backup'
import { healthRemove, healthSaveWeight } from '../lib/health'
import { insights } from '../lib/insights'
import { totalOf, weightTrend } from '../lib/nutrition'
import { routineMinutes } from '../lib/program'
import { go } from '../lib/router'
import { getState, setState, useStore } from '../lib/store'
import { findExercise, nextRoutine, weekStreak } from '../lib/training'
import type { WeighIn } from '../lib/types'
import { addDays, dayKey, daysBetween, dayLabel, fmtKg, fromKey, plural, toKg, toUnit, trim, uid, weekStart } from '../lib/util'
import { startWorkout } from '../lib/workout'
import { MacroSummary, mealNow, Water } from './Food'

export function logWeight(kg: number, date = dayKey()) {
  const w: WeighIn = { id: uid(), date, at: date === dayKey() ? Date.now() : fromKey(date).getTime(), kg, source: 'manual' }
  void setState((s) => ({ weighIns: [...s.weighIns.filter((x) => x.date !== date), w].sort((a, b) => a.at - b.at) }))
  healthSaveWeight(w)
}

export function deleteWeight(w: WeighIn) {
  void setState((s) => ({ weighIns: s.weighIns.filter((x) => x.id !== w.id) }))
  healthRemove(w.id)
}

export function WeightSheet({ onClose }: { onClose: () => void }) {
  const unit = useStore((s) => s.settings.unit)
  const last = useStore((s) => s.weighIns).at(-1)
  const [value, setValue] = useState<number | null>(null)
  const shown = value ?? (last ? +fmtKg(last.kg, unit) : null)
  return (
    <Sheet title="Log weight" onClose={onClose}>
      <form className="stack" onSubmit={(e) => {
        e.preventDefault()
        if (!shown) return
        const kg = toKg(shown, unit)
        if (kg < 25 || kg > 350) return toast("That weight doesn't look right. Check the number.")
        const old = getState().weighIns
        logWeight(kg)
        toast('Weight logged.', () => void setState({ weighIns: old }))
        onClose()
      }}>
        <NumInput label="Weight" value={value} placeholder={shown ? String(shown) : ''} onChange={setValue} unit={unit} dp={1} />
        <p className="small muted">Same time each day works best, before breakfast if you can.</p>
        <button className="btn main wide" disabled={!shown}>Save</button>
      </form>
    </Sheet>
  )
}

function BackupReminder() {
  const last = useStore((s) => s.settings.lastBackupAt)
  const save = () => exportBackup().then((ok) => ok && toast('Backup made.'), (e: Error) => toast(e.message || "The backup didn't save. Try again."))
  return (
    <section className="card stack" style={{ marginBottom: 10 }} aria-label="Backup reminder">
      <div>
        <h2>Time to back up</h2>
        <p className="muted">{last ? `Your last backup was ${daysBetween(dayKey(last), dayKey())} days ago.` : "You haven't saved a backup yet."} Choose Save to Files, then iCloud Drive.</p>
      </div>
      <div className="cols2">
        <button type="button" className="btn" onClick={() => void save()}>Back up now</button>
        <button type="button" className="btn" onClick={() => void setState((s) => ({ settings: { ...s.settings, backupSkipped: dayKey() } }))}>Not today</button>
      </div>
    </section>
  )
}

export function TodayScreen() {
  const s = {
    profile: useStore((x) => x.profile), active: useStore((x) => x.active), workouts: useStore((x) => x.workouts),
    routines: useStore((x) => x.routines), foodLog: useStore((x) => x.foodLog), targets: useStore((x) => x.targets),
    weighIns: useStore((x) => x.weighIns), healthDays: useStore((x) => x.healthDays), healthWorkouts: useStore((x) => x.healthWorkouts),
    custom: useStore((x) => x.customExercises), settings: useStore((x) => x.settings),
  }
  const [weigh, setWeigh] = useState(false)
  const today = dayKey()
  const unit = s.settings.unit
  const next = useMemo(() => nextRoutine(s), [s.routines, s.workouts]) // eslint-disable-line react-hooks/exhaustive-deps
  const lead = next?.exercises[0] && findExercise(next.exercises[0].exerciseId, s.custom)
  const doneToday = s.workouts.filter((w) => dayKey(w.start) === today)
  const total = useMemo(() => totalOf(s.foodLog.filter((e) => e.date === today)), [s.foodLog, today])
  const trend = useMemo(() => weightTrend(s.weighIns), [s.weighIns])
  const notes = useMemo(() => insights(getState()).slice(0, 3), [s.workouts, s.weighIns, s.foodLog, s.healthDays, s.targets, s.settings]) // eslint-disable-line react-hooks/exhaustive-deps
  const remind = !s.active && backupDue(getState(), today)
  const monday = weekStart(today)
  const trained = new Set([...s.workouts, ...s.healthWorkouts].map((w) => dayKey(w.start)))
  const streak = weekStreak(s.workouts, today)
  const health = s.healthDays.find((d) => d.date === today) ?? s.healthDays.find((d) => d.date === addDays(today, -1))
  const latest = trend.at(-1)
  const tiles = health ? [
    health.steps !== undefined && ['Steps', health.steps.toLocaleString()],
    health.activeKcal !== undefined && ['Active energy', `${health.activeKcal.toLocaleString()} kcal`],
    health.sleepH !== undefined && ['Sleep', `${trim(health.sleepH)} h`],
    health.restingHr !== undefined && ['Resting heart rate', `${health.restingHr} bpm`],
    health.hrv !== undefined && ['Heart rate variability', `${health.hrv} ms`],
  ].filter((t): t is string[] => !!t) : []

  return (
    <main className="screen">
      <header className="top">
        <h1 className="grow">{new Date().toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' })}</h1>
      </header>

      {remind && <BackupReminder />}

      <section className="card next" aria-label="Next workout">
        {s.active ? (
          <>
            <div><h2>{s.active.name}</h2><p className="muted">In progress</p></div>
            <button type="button" className="btn done wide" onClick={() => go('/workout')}><Icon name="play" />Resume workout</button>
          </>
        ) : next ? (
          <>
            {doneToday.length > 0 && <p className="row" style={{ gap: 8, fontWeight: 620 }}><span className="dot hit"><Icon name="check" /></span>{doneToday.at(-1)!.name} done today</p>}
            {lead && <div className="stage"><Figure exercise={lead} moving /></div>}
            <div>
              <h2>{doneToday.length ? 'Next up: ' : ''}{next.name}</h2>
              <p className="muted">{plural(next.exercises.length, 'exercise')}, about {routineMinutes(next)} minutes{lead && `. Starts with ${lead.name}.`}</p>
            </div>
            <div className="cols2">
              <button type="button" className="btn main" onClick={() => startWorkout(next)}>Start</button>
              <button type="button" className="btn" onClick={() => go(`/routine/${next.id}`)}>See exercises</button>
            </div>
          </>
        ) : (
          <>
            <div><h2>Ready when you are</h2><p className="muted">{s.profile ? 'Build a plan, or start logging and add exercises as you go.' : 'Set a goal to get a training plan, calorie target and macros made for you.'}</p></div>
            <div className="cols2">
              <button type="button" className="btn main" onClick={() => go(s.profile ? '/plan' : '/start')}>{s.profile ? 'Build my plan' : 'Set my goal'}</button>
              <button type="button" className="btn" onClick={() => startWorkout()}>Just start</button>
            </div>
          </>
        )}
      </section>

      <section className="card" style={{ marginTop: 10, padding: '12px 10px' }} aria-label="This week">
        <div className="week">
          {Array.from({ length: 7 }, (_, i) => addDays(monday, i)).map((d) => (
            <div key={d} className={d === today ? 'now' : ''} aria-label={`${dayLabel(d)}${trained.has(d) ? ', trained' : ''}`}>
              <span aria-hidden="true">{fromKey(d).toLocaleDateString(undefined, { weekday: 'narrow' })}</span>
              <span className={`dot${trained.has(d) ? ' hit' : ''}`}><Icon name="check" /></span>
            </div>
          ))}
        </div>
        {streak > 1 && <p className="small muted" style={{ padding: '8px 6px 0' }}>{streak} weeks in a row with a workout.</p>}
      </section>

      {notes.length > 0 && (
        <Section title="Worth knowing">
          <ul className="list">
            {notes.map((n) => {
              const mark = <span style={{ color: n.tone === 'good' ? 'var(--green)' : 'var(--text-2)' }}><Icon name={n.tone === 'good' ? 'check' : 'note'} /></span>
              return (
                <li key={n.id}>
                  {n.to ? <button type="button" className="item" onClick={() => go(n.to!)}>{mark}<span className="grow">{n.text}</span><Icon name="right" /></button> : <div className="item">{mark}<span className="grow">{n.text}</span></div>}
                </li>
              )
            })}
          </ul>
        </Section>
      )}

      <Section title="Food" action={<button type="button" className="link" onClick={() => go('/food')}>Open diary</button>}>
        <div className="card stack">
          <MacroSummary total={total} targets={s.targets} />
          <div className="cols2">
            <button type="button" className="btn main" onClick={() => go(`/food/add?m=${mealNow()}`)}><Icon name="plus" />Add food</button>
            <button type="button" className="btn" onClick={() => go(`/food/add?m=${mealNow()}&scan=1`)}><Icon name="barcode" />Scan</button>
          </div>
        </div>
      </Section>

      <Section title="Weight" action={latest && <button type="button" className="link" onClick={() => go('/progress')}>See trend</button>}>
        <div className="card between">
          {latest ? (
            <div>
              <div className="num" style={{ fontSize: 26 }}>{fmtKg(latest.kg, unit)} {unit}</div>
              <div className="small muted">{dayLabel(latest.date)}{trend.length > 3 && `, trend ${trim(toUnit(latest.trend, unit))} ${unit}`}</div>
            </div>
          ) : <p className="muted">No weigh-ins yet</p>}
          <button type="button" className="btn" onClick={() => setWeigh(true)}>Log weight</button>
        </div>
      </Section>

      <Section title="Apple Health" action={health && <span className="small muted">{dayLabel(health.date)}</span>}>
        {tiles.length ? (
          <button type="button" className="card cols2" style={{ width: '100%', gap: 16 }} onClick={() => go('/health')}>
            {tiles.map(([label, value]) => <span key={label}><span className="small muted">{label}</span><br /><span className="num" style={{ fontSize: 21 }}>{value}</span></span>)}
          </button>
        ) : <Empty><p>Bring in your steps, sleep, heart rate and weight.</p><button type="button" className="btn" onClick={() => go('/health')}><Icon name="heart" />Set up Apple Health</button></Empty>}
      </Section>

      <Section title="Water"><Water date={today} /></Section>
      {weigh && <WeightSheet onClose={() => setWeigh(false)} />}
    </main>
  )
}
