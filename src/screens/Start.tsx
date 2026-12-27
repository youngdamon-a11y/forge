import { useState } from 'react'
import { Field, NumInput, Seg, Top, toast } from '../components/ui'
import { ACTIVITIES, autoTargets, canCut, latestKg, maintenance } from '../lib/nutrition'
import { buildPlan, GOALS, KITS } from '../lib/program'
import { go, goBack } from '../lib/router'
import { getState, setState, useStore } from '../lib/store'
import type { Profile } from '../lib/types'
import { toKg, toUnit } from '../lib/util'
import { logWeight } from './Today'

export function StartScreen() {
  const saved = useStore((s) => s.profile)
  const settings = useStore((s) => s.settings)
  const [step, setStep] = useState(0)
  const [p, setP] = useState<Profile>(() => saved ?? {
    name: '', sex: 'male', birthYear: 0, heightCm: 0, goal: 'build', level: 'some', daysPerWeek: 4, sessionMin: 60, kit: 'gym', activity: 2, goalKg: null,
  })
  const [kg, setKg] = useState<number | null>(() => latestKg(getState().weighIns))
  const [age, setAge] = useState<number | null>(p.birthYear ? new Date().getFullYear() - p.birthYear : null)
  const unit = settings.unit
  const set = (x: Partial<Profile>) => setP((old) => ({ ...old, ...x }))
  const imperial = unit === 'lb'
  const inches = p.heightCm / 2.54
  const [ft, setFt] = useState<number | null>(p.heightCm ? Math.floor(Math.round(inches) / 12) : null)
  const [inch, setInch] = useState<number | null>(p.heightCm ? Math.round(inches) % 12 : null)
  const setImperial = (f: number | null, i: number | null) => { setFt(f); setInch(i); set({ heightCm: ((f ?? 0) * 12 + (i ?? 0)) * 2.54 }) }

  const problem = !age || age < 13 || age > 100 ? 'Enter your age.' : p.heightCm < 100 || p.heightCm > 230 ? 'Enter your height.' : !kg || kg < 25 || kg > 350 ? 'Enter your weight.' : ''
  const full: Profile = { ...p, birthYear: new Date().getFullYear() - (age ?? 30) }
  const targets = kg ? autoTargets(full, kg) : null
  const steps = ['Your goal', 'Your training', 'About you', 'Your targets']

  const finish = () => {
    if (!kg || !targets) return
    const old = getState()
    void setState((s) => ({
      profile: full,
      targets: s.targets?.custom ? s.targets : targets,
      routines: [...buildPlan(full), ...s.routines.filter((r) => r.planOrder === undefined)],
    }))
    if (latestKg(old.weighIns) !== kg) logWeight(kg)
    toast(saved ? 'Plan and targets updated.' : "You're all set.")
    go('/', true)
  }

  return (
    <main className="screen">
      <Top title={steps[step]} back={undefined}><button type="button" className="link" onClick={() => (step ? setStep(step - 1) : goBack('/'))}>{step ? 'Back' : saved ? 'Cancel' : 'Skip'}</button></Top>
      <div className="progress-dots" aria-label={`Step ${step + 1} of 4`}>{steps.map((s, i) => <i key={s} className={i <= step ? 'on' : ''} />)}</div>

      {step === 0 && (
        <div className="stack">
          {GOALS.map((g) => (
            <button type="button" key={g.id} className="choice" aria-pressed={p.goal === g.id} onClick={() => set({ goal: g.id })}><span><strong>{g.label}</strong><br /><span className="small muted">{g.blurb}</span></span></button>
          ))}
        </div>
      )}
      {step === 1 && (
        <div className="stack" style={{ gap: 20 }}>
          <div className="field"><span>How long have you been lifting?</span><Seg label="Experience" value={p.level} onChange={(level) => set({ level })} options={[{ id: 'new', label: 'New to it' }, { id: 'some', label: '6 months+' }, { id: 'experienced', label: '2 years+' }]} /></div>
          <div className="field"><span>Days a week</span><Seg label="Days a week" value={p.daysPerWeek} onChange={(daysPerWeek) => set({ daysPerWeek })} options={[2, 3, 4, 5, 6].map((n) => ({ id: n, label: String(n) }))} /></div>
          <div className="field"><span>Time for each workout</span><Seg label="Session length" value={p.sessionMin} onChange={(sessionMin) => set({ sessionMin })} options={[30, 45, 60, 90].map((n) => ({ id: n, label: `${n} min` }))} /></div>
          <div className="field"><span>What you train with</span><div className="stack">{KITS.map((k) => <button type="button" key={k.id} className="choice" style={{ minHeight: 52 }} aria-pressed={p.kit === k.id} onClick={() => set({ kit: k.id })}>{k.label}</button>)}</div></div>
        </div>
      )}
      {step === 2 && (
        <div className="stack" style={{ gap: 18 }}>
          <div className="field"><span>Units</span><Seg label="Units" value={unit} onChange={(u) => void setState((s) => ({ settings: { ...s.settings, unit: u } }))} options={[{ id: 'kg', label: 'kg and cm' }, { id: 'lb', label: 'lb and feet' }]} /></div>
          <div className="field"><span>Sex, used for the calorie formula</span><Seg label="Sex" value={p.sex} onChange={(sex) => set({ sex })} options={[{ id: 'male', label: 'Male' }, { id: 'female', label: 'Female' }]} /></div>
          <div className="cols2">
            <Field label="Age"><NumInput whole value={age} onChange={setAge} /></Field>
            {!imperial && <Field label="Height"><NumInput value={p.heightCm || null} onChange={(n) => set({ heightCm: n ?? 0 })} unit="cm" dp={0} /></Field>}
            {imperial && <div className="cols2"><Field label="Feet"><NumInput whole value={ft} onChange={(n) => setImperial(n, inch)} /></Field><Field label="Inches"><NumInput whole value={inch} onChange={(n) => setImperial(ft, n)} /></Field></div>}
            <Field label="Weight now"><NumInput value={kg === null ? null : toUnit(kg, unit)} onChange={(n) => setKg(n === null ? null : toKg(n, unit))} unit={unit} dp={1} /></Field>
            <Field label="Goal weight (optional)"><NumInput value={p.goalKg === null ? null : toUnit(p.goalKg, unit)} onChange={(n) => set({ goalKg: n === null ? null : toKg(n, unit) })} unit={unit} dp={1} /></Field>
          </div>
          <div className="field"><span>Your day outside the gym</span><div className="stack">{ACTIVITIES.map((a) => <button type="button" key={a.id} className="choice" style={{ minHeight: 52 }} aria-pressed={p.activity === a.id} onClick={() => set({ activity: a.id })}><span>{a.label}<br /><span className="small muted">{a.blurb}</span></span></button>)}</div></div>
        </div>
      )}
      {step === 3 && targets && kg && (
        <div className="stack">
          <div className="card stack">
            <div><div className="hero-num">{targets.kcal.toLocaleString()}</div><div className="muted" style={{ marginTop: 6 }}>kcal a day</div></div>
            <div className="macros">
              {([['p', 'Protein', targets.p], ['c', 'Carbs', targets.c], ['f', 'Fat', targets.f]] as const).map(([k, label, n]) => <div key={k} className={k}><div className="small muted"><i className="swatch" />{label}</div><div className="num" style={{ fontSize: 20 }}>{n} g</div></div>)}
            </div>
            <p className="small muted">You burn about {maintenance(full, kg).toLocaleString()} kcal a day. This is a starting estimate. After two weeks of logging food and weight, Forge works out your real number.</p>
          </div>
          <div className="card"><h3>{p.daysPerWeek}-day plan</h3><p className="muted">{buildPlan(full).map((r) => r.name).join(', ')}</p></div>
          {saved && <p className="small muted">Saving rebuilds your plan. Your own routines and history stay.</p>}
          {p.goal === 'lose' && !canCut(full, kg) && <p className="small muted">Your target keeps your weight steady rather than cutting it, because of your {age! < 18 ? 'age' : 'current weight and height'}. Talk to a doctor before trying to lose weight.</p>}
        </div>
      )}
      <div style={{ marginTop: 22 }}>
        {step === 2 && problem && (age || p.heightCm > 0 || kg) ? <p className="small muted" style={{ marginBottom: 10 }}>{problem}</p> : null}
        <button type="button" className="btn main wide" disabled={step === 2 && !!problem} onClick={() => { if (step === 3) finish(); else { setStep(step + 1); window.scrollTo(0, 0) } }}>{step === 3 ? (saved ? 'Save changes' : 'Start using Forge') : 'Continue'}</button>
      </div>
    </main>
  )
}
