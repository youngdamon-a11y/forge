import { useMemo, useRef, useState } from 'react'
import { Confirm, Empty, Field, Icon, IconButton, Meter, NumInput, Section, Seg, Sheet, Top, toast } from '../components/ui'
import { Scanner } from '../components/Scanner'
import { FOODS } from '../data/foods'
import { healthRemove, healthSaveFood, healthSaveWater } from '../lib/health'
import { fitsWhatsLeft, portion, totalOf } from '../lib/nutrition'
import { lookupBarcode, searchProducts } from '../lib/off'
import { go, type Route } from '../lib/router'
import { getState, setState, useStore } from '../lib/store'
import { amount, convert, GRAMS, isMeasure, servingUnit, step, unitOf, unitsFor } from '../lib/units'
import type { Food, FoodEntry, FoodUnit, Macros, Meal, SavedMeal, Serving, Targets } from '../lib/types'
import { addDays, dayKey, dayLabel, plural, trim, uid } from '../lib/util'
import { EnergyCard } from './Energy'

export const MEALS: { id: Meal; label: string }[] = [
  { id: 'breakfast', label: 'Breakfast' },
  { id: 'lunch', label: 'Lunch' },
  { id: 'dinner', label: 'Dinner' },
  { id: 'snacks', label: 'Snacks' },
]

export function mealNow(hour = new Date().getHours()): Meal {
  return hour < 11 ? 'breakfast' : hour < 15 ? 'lunch' : hour >= 17 && hour < 22 ? 'dinner' : 'snacks'
}

export function addEntries(items: Omit<FoodEntry, 'id' | 'at'>[]) {
  const entries = items.map((e) => ({ ...e, id: uid(), at: Date.now() }))
  void setState((s) => ({ foodLog: [...s.foodLog, ...entries] }))
  entries.forEach(healthSaveFood)
  return entries
}

export function removeEntries(entries: FoodEntry[]) {
  const ids = new Set(entries.map((e) => e.id))
  void setState((s) => ({ foodLog: s.foodLog.filter((e) => !ids.has(e.id)) }))
  ids.forEach(healthRemove)
}

const restore = (entries: FoodEntry[]) => {
  void setState((s) => ({ foodLog: [...s.foodLog, ...entries] }))
  entries.forEach(healthSaveFood)
}

export function setWater(date: string, ml: number) {
  void setState((s) => ({ water: { ...s.water, [date]: Math.max(0, ml) } }))
  healthSaveWater(date, ml)
}

export function MacroSummary({ total, targets }: { total: Macros; targets: Targets | null }) {
  const left = targets ? targets.kcal - total.kcal : 0
  const rows = [['Protein', 'p'], ['Carbs', 'c'], ['Fat', 'f']] as const
  return (
    <div className="stack" style={{ gap: 14 }}>
      <div className="between" style={{ alignItems: 'end' }}>
        <div>
          <div className="hero-num">{(targets ? Math.abs(left) : total.kcal).toLocaleString()}</div>
          <div className="muted" style={{ marginTop: 6 }}>{!targets ? 'kcal eaten' : left >= 0 ? 'kcal left' : 'kcal over'}</div>
        </div>
        {targets && <div className="small muted tnum" style={{ textAlign: 'right' }}>{total.kcal.toLocaleString()} eaten<br />{targets.kcal.toLocaleString()} target</div>}
      </div>
      {targets && <Meter value={total.kcal} max={targets.kcal} label="Calories eaten" />}
      <div className="macros">
        {rows.map(([label, key]) => (
          <div key={key} className={key}>
            <div className="small muted">{label}</div>
            {targets && <Meter className={key} value={total[key]} max={targets[key]} label={label} />}
            <div className="tnum"><strong>{Math.round(total[key])}</strong><span className="muted">{targets ? ` / ${targets[key]} g` : ' g'}</span></div>
          </div>
        ))}
      </div>
    </div>
  )
}

export function FoodScreen({ route }: { route: Route }) {
  const today = dayKey()
  const date = route.query.get('d') ?? today
  const log = useStore((s) => s.foodLog)
  const targets = useStore((s) => s.targets)
  const customFoods = useStore((s) => s.foods)
  const [edit, setEdit] = useState<FoodEntry | null>(null)
  const [saving, setSaving] = useState<FoodEntry[] | null>(null)
  const entries = useMemo(() => log.filter((e) => e.date === date), [log, date])
  const known = useMemo(() => new Map([...FOODS, ...customFoods].map((f) => [f.id, f])), [customFoods])
  const yesterday = useMemo(() => log.filter((e) => e.date === addDays(date, -1)), [log, date])
  const total = totalOf(entries)
  const to = (d: string) => go(d === today ? '/food' : `/food?d=${d}`, true)
  const ideas = useMemo(() => {
    if (!targets || date !== today || total.kcal === 0) return []
    const recent = new Set(log.slice(-150).map((e) => e.foodId))
    const known = [...customFoods, ...FOODS].filter((f) => recent.has(f.id))
    const left = { kcal: targets.kcal - total.kcal, p: targets.p - total.p, c: targets.c - total.c, f: targets.f - total.f, fibre: 0 }
    return fitsWhatsLeft(known.length >= 8 ? known : [...known, ...FOODS.filter((f) => !recent.has(f.id))], left)
  }, [targets, total.kcal, total.p, total.c, total.f, log, customFoods, date, today])

  return (
    <main className="screen">
      <header className="top">
        <IconButton name="left" label="Previous day" className="edge" onClick={() => to(addDays(date, -1))} />
        <h1 className="grow" style={{ textAlign: 'center', fontSize: 22 }}>{dayLabel(date)}</h1>
        <IconButton name="right" label="Next day" onClick={() => to(addDays(date, 1))} />
      </header>
      <section className="card"><MacroSummary total={total} targets={targets} /></section>
      <div className="cols2" style={{ marginTop: 10 }}>
        <button type="button" className="btn main" onClick={() => go(`/food/add?d=${date}&m=${mealNow()}`)}><Icon name="search" />Add food</button>
        <button type="button" className="btn" aria-label="Scan a barcode" style={{ background: 'var(--surface)' }} onClick={() => go(`/food/add?d=${date}&m=${mealNow()}&scan=1`)}><Icon name="barcode" />Scan</button>
      </div>
      {!targets && (
        <div style={{ marginTop: 10 }}><Empty><p>Set a goal to get calorie and macro targets worked out for you.</p><button type="button" className="btn" onClick={() => go('/start')}>Set my goal</button></Empty></div>
      )}
      <div style={{ marginTop: 10 }}><EnergyCard date={date} /></div>
      {MEALS.map((m) => {
        const items = entries.filter((e) => e.meal === m.id)
        const prev = yesterday.filter((e) => e.meal === m.id)
        const t = totalOf(items)
        return (
          <Section key={m.id} title={m.label} action={
            <span className="row" style={{ gap: 4 }}>
              {items.length > 0 && <span className="small muted tnum">{t.kcal} kcal, {Math.round(t.p)} g protein</span>}
              <IconButton name="plus" label={`Add to ${m.label.toLowerCase()}`} onClick={() => go(`/food/add?d=${date}&m=${m.id}`)} />
            </span>
          }>
            {items.length > 0 && (
              <ul className="list">
                {items.map((e) => (
                  <li key={e.id}><button type="button" className="item" onClick={() => setEdit(e)}>
                    <span className="grow"><span className="clip" style={{ display: 'block' }}>{e.name}</span><span className="small muted">{[e.grams && amount(e.grams, unitOf(e, known.get(e.foodId ?? ''))), e.brand].filter(Boolean).join(' · ') || `${Math.round(e.p)} g protein`}</span></span>
                    <span className="tnum" style={{ fontWeight: 620 }}>{e.kcal}</span>
                  </button></li>
                ))}
              </ul>
            )}
            <div className="row" style={{ gap: 18, marginTop: items.length ? 4 : 0 }}>
              {!items.length && prev.length > 0 && (
                <button type="button" className="link" onClick={() => {
                  const added = addEntries(prev.map(({ id: _i, at: _a, ...e }) => ({ ...e, date })))
                  toast(`Copied ${plural(added.length, 'item')}.`, () => removeEntries(added))
                }}>Same as the day before</button>
              )}
              {!items.length && !prev.length && <span className="small muted">Nothing logged</span>}
              {items.length > 1 && <button type="button" className="link" onClick={() => setSaving(items)}>Save as a meal</button>}
            </div>
          </Section>
        )
      })}
      {ideas.length > 0 && (
        <Section title="Fits what's left today">
          <ul className="list">
            {ideas.map((p) => (
              <li key={p.food.id}><button type="button" className="item" onClick={() => {
                const added = addEntries([{ date, meal: mealNow(), name: p.food.name, foodId: p.food.id, grams: p.grams, unit: unitsFor(p.food)[0], ...p.macros }])
                toast(`${p.food.name} added.`, () => removeEntries(added))
              }}>
                <span className="grow">{p.food.name}<br /><span className="small muted">{p.label}, {p.macros.kcal} kcal, {Math.round(p.macros.p)} g protein</span></span>
                <Icon name="plus" />
              </button></li>
            ))}
          </ul>
        </Section>
      )}
      <Section title="Water"><Water date={date} /></Section>
      {edit && <EntrySheet entry={edit} onClose={() => setEdit(null)} />}
      {saving && <SaveMeal items={saving} onClose={() => setSaving(null)} />}
    </main>
  )
}

export function Water({ date }: { date: string }) {
  const ml = useStore((s) => s.water[date] ?? 0)
  const goal = useStore((s) => s.settings.waterMl)
  return (
    <div className="card stack">
      <div className="between"><span><strong className="tnum">{trim(ml / 1000, 2)}</strong> <span className="muted">of {trim(goal / 1000, 2)} litres</span></span>
        {ml > 0 && <button type="button" className="link" onClick={() => setWater(date, ml - 250)}>Take off 250 ml</button>}
      </div>
      <Meter className="c" value={ml} max={goal} label="Water" />
      <div className="cols3">
        {[250, 500, 750].map((n) => <button type="button" key={n} className="btn slim" onClick={() => setWater(date, ml + n)} aria-label={`Add ${n} millilitres`}>+{n} ml</button>)}
      </div>
    </div>
  )
}

function SaveMeal({ items, onClose }: { items: FoodEntry[]; onClose: () => void }) {
  const [name, setName] = useState('')
  return (
    <Sheet title="Save as a meal" onClose={onClose}>
      <form className="stack" onSubmit={(e) => {
        e.preventDefault()
        const meal: SavedMeal = { id: uid(), name: name.trim(), items: items.map(({ id: _i, date: _d, meal: _m, at: _a, ...rest }) => rest) }
        void setState((s) => ({ savedMeals: [...s.savedMeals, meal] }))
        toast('Meal saved. Find it under Meals when you add food.')
        onClose()
      }}>
        <p className="muted">{items.map((i) => i.name).join(', ')}</p>
        <Field label="Name"><input className="input" value={name} placeholder="My usual breakfast" onChange={(e) => setName(e.target.value)} /></Field>
        <button className="btn main wide" disabled={!name.trim()}>Save meal</button>
      </form>
    </Sheet>
  )
}

const MacroLine = ({ m }: { m: Macros }) => (
  <div className="cols3" style={{ gridTemplateColumns: 'repeat(4, 1fr)' }}>
    <div><div className="num" style={{ fontSize: 22 }}>{m.kcal}</div><div className="small muted">kcal</div></div>
    {([['p', 'protein'], ['c', 'carbs'], ['f', 'fat']] as const).map(([k, label]) => (
      <div key={k} className={k}><div className="num" style={{ fontSize: 22 }}>{trim(m[k])}<span className="small"> g</span></div><div className="small muted"><i className="swatch" />{label}</div></div>
    ))}
  </div>
)

export const allFoods = () => [...getState().foods, ...FOODS]

interface Amount {
  grams: number
  unit: FoodUnit
}

interface PortionProps {
  food: Food
  start: Amount
  meal: Meal
  action: string
  onSave: (grams: number, unit: FoodUnit, meal: Meal) => void
  children?: React.ReactNode
}

function Portion({ food, start, meal: startMeal, action, onSave, children }: PortionProps) {
  const mine = useStore((s) => s.settings.units?.[food.id])
  const [unit, setUnit] = useState(start.unit)
  const [count, setCount] = useState<number | null>(start.grams / start.unit.g)
  const [meal, setMeal] = useState(startMeal)
  const [adding, setAdding] = useState(false)
  const known = unitsFor(food, mine)
  // An entry keeps its own unit, even if the food it came from has changed since.
  const units = known.some((u) => u.name === start.unit.name) ? known.map((u) => (u.name === start.unit.name ? start.unit : u)) : [start.unit, ...known]
  const grams = Math.round((count ?? 0) * unit.g * 10) / 10
  const pick = (to: FoodUnit) => {
    setCount(convert(count || 1, unit, to))
    setUnit(to)
  }
  const removable = mine?.find((s) => s.label === `1 ${unit.name}`)
  const keep = (next: Serving[]) => void setState((s) => ({ settings: { ...s.settings, units: { ...s.settings.units, [food.id]: next } } }))
  return (
    <div className="stack">
      {food.brand && <p className="muted">{food.brand}</p>}
      <MacroLine m={portion(food, grams)} />
      <div className="amount">
        <IconButton name="minus" label="Less" className="fill" onClick={() => setCount(step(count ?? 0, unit, false))} />
        <NumInput label="Amount" value={count} onChange={setCount} unit={isMeasure(unit) ? unit.name : undefined} />
        <IconButton name="plus" label="More" className="fill" onClick={() => setCount(step(count ?? 0, unit, true))} />
      </div>
      <div className="chips" role="group" aria-label="Count it in" style={{ margin: '0 -18px', padding: '2px 18px' }}>
        {units.map((u) => <button type="button" key={u.name} className="chip" aria-pressed={unit.name === u.name} onClick={() => pick(u)}>{u.name === 'g' ? 'grams' : u.name}</button>)}
        {food.id && <button type="button" className="chip" aria-expanded={adding} onClick={() => setAdding(!adding)}>Add a unit</button>}
      </div>
      {adding && <NewUnit onSave={(name, g) => {
        keep([...(mine ?? []).filter((s) => s.label !== `1 ${name}`), { label: `1 ${name}`, g }])
        setUnit({ name, g })
        setCount(1)
        setAdding(false)
      }} />}
      {!isMeasure(unit) && !adding && (
        <p className="small muted between"><span>One {unit.name} is {trim(unit.g)} g{count !== 1 && grams > 0 && `, so ${trim(grams, 0)} g in all`}.</span>
          {removable && <button type="button" className="link" onClick={() => { keep(mine!.filter((s) => s !== removable)); pick(GRAMS) }}>Remove unit</button>}</p>
      )}
      <Seg label="Meal" value={meal} onChange={setMeal} options={MEALS} />
      <button type="button" className="btn main wide" disabled={!grams} onClick={() => onSave(grams, unit, meal)}>{action}</button>
      {children}
    </div>
  )
}

function NewUnit({ onSave }: { onSave: (name: string, g: number) => void }) {
  const [name, setName] = useState('')
  const [g, setG] = useState<number | null>(null)
  const clean = name.trim().replace(/^(1|an?|one)\s+/i, '')
  const taken = /^(g|ml|grams?)$/i.test(clean) || /^\d/.test(clean)
  return (
    <form className="stack" onSubmit={(e) => { e.preventDefault(); if (clean && !taken && g) onSave(clean, g) }}>
      <div className="cols2">
        <Field label="Unit"><input className="input" autoFocus value={name} maxLength={20} placeholder="slice, scoop, mug" autoCapitalize="none" onChange={(e) => setName(e.target.value)} /></Field>
        <Field label="Weighs"><NumInput value={g} onChange={setG} unit="g" dp={1} /></Field>
      </div>
      <button className="btn wide" disabled={!clean || taken || !g}>Save unit</button>
    </form>
  )
}

function EntrySheet({ entry, onClose }: { entry: FoodEntry; onClose: () => void }) {
  const food: Food | undefined = allFoods().find((f) => f.id === entry.foodId) ??
    // The food may be gone, but the entry still knows what it was per gram.
    (entry.grams ? {
      id: '', name: entry.name, brand: entry.brand, source: 'custom', servings: [],
      per100: { kcal: (entry.kcal / entry.grams) * 100, p: (entry.p / entry.grams) * 100, c: (entry.c / entry.grams) * 100, f: (entry.f / entry.grams) * 100, fibre: (entry.fibre / entry.grams) * 100 },
    } : undefined)
  const save = (next: FoodEntry) => {
    void setState((s) => ({ foodLog: s.foodLog.map((e) => (e.id === entry.id ? next : e)) }))
    healthSaveFood(next)
    onClose()
  }
  const remove = (
    <button type="button" className="btn danger wide" onClick={() => { removeEntries([entry]); toast(`${entry.name} removed.`, () => restore([entry])); onClose() }}><Icon name="trash" />Remove</button>
  )
  return (
    <Sheet title={entry.name} onClose={onClose}>
      {food && entry.grams
        ? <Portion food={food} start={{ grams: entry.grams, unit: unitOf(entry, food) }} meal={entry.meal} action="Save" onSave={(grams, unit, meal) => save({ ...entry, grams, unit, meal, ...portion(food, grams) })}>{remove}</Portion>
        : <div className="stack"><QuickForm start={entry} action="Save" onSave={(name, m) => save({ ...entry, name, ...m })} />{remove}</div>}
    </Sheet>
  )
}

function QuickForm({ start, action, onSave }: { start?: Partial<FoodEntry>; action: string; onSave: (name: string, m: Macros) => void }) {
  const [name, setName] = useState(start?.name ?? '')
  const [m, setM] = useState<Record<'kcal' | 'p' | 'c' | 'f', number | null>>({ kcal: start?.kcal ?? null, p: start?.p ?? null, c: start?.c ?? null, f: start?.f ?? null })
  const fromMacros = Math.round((m.p ?? 0) * 4 + (m.c ?? 0) * 4 + (m.f ?? 0) * 9)
  const kcal = m.kcal ?? fromMacros
  return (
    <form className="stack" onSubmit={(e) => { e.preventDefault(); onSave(name.trim() || 'Quick add', { kcal: Math.round(kcal), p: m.p ?? 0, c: m.c ?? 0, f: m.f ?? 0, fibre: start?.fibre ?? 0 }) }}>
      <Field label="Name"><input className="input" value={name} placeholder="Meal out" onChange={(e) => setName(e.target.value)} /></Field>
      <Field label="Calories"><NumInput whole value={m.kcal} placeholder={fromMacros ? String(fromMacros) : ''} onChange={(v) => setM({ ...m, kcal: v })} unit="kcal" /></Field>
      <div className="cols3">
        {([['p', 'Protein'], ['c', 'Carbs'], ['f', 'Fat']] as const).map(([k, label]) => <Field key={k} label={label}><NumInput value={m[k]} onChange={(v) => setM({ ...m, [k]: v })} unit="g" dp={1} /></Field>)}
      </div>
      <button className="btn main wide" disabled={!kcal}>{action}</button>
    </form>
  )
}

function NewFood({ name, barcode, onSaved, onClose }: { name: string; barcode?: string; onSaved: (f: Food) => void; onClose: () => void }) {
  const [title, setTitle] = useState(name)
  const [m, setM] = useState<Record<keyof Macros, number | null>>({ kcal: null, p: null, c: null, f: null, fibre: null })
  const [serving, setServing] = useState<number | null>(null)
  const [one, setOne] = useState('')
  const [per, setPer] = useState<'g' | 'ml'>('g')
  return (
    <Sheet title="New food" onClose={onClose} tall>
      <form className="stack" onSubmit={(e) => {
        e.preventDefault()
        const food: Food = {
          id: `c:${uid()}`, name: title.trim(), barcode, source: 'custom',
          per100: { kcal: m.kcal ?? 0, p: m.p ?? 0, c: m.c ?? 0, f: m.f ?? 0, fibre: m.fibre ?? 0 },
          servings: [...(serving ? [{ label: `1 ${one.trim() || 'serving'}`, g: serving }] : []), { label: '100 g', g: 100 }],
          ...(per === 'ml' && { ml: 1 }),
        }
        void setState((s) => ({ foods: [food, ...s.foods] }))
        onSaved(food)
      }}>
        {barcode && <p className="muted">Barcode {barcode}. Next time you scan it, this food comes up.</p>}
        <Field label="Name"><input className="input" value={title} onChange={(e) => setTitle(e.target.value)} required /></Field>
        <Seg label="The label gives" value={per} onChange={setPer} options={[{ id: 'g', label: 'Per 100 g' }, { id: 'ml', label: 'Per 100 ml' }]} />
        <p className="small muted">Copy these from the "per 100 {per}" column on the label.</p>
        <Field label={`Calories per 100 ${per}`}><NumInput value={m.kcal} onChange={(v) => setM({ ...m, kcal: v })} unit="kcal" /></Field>
        <div className="cols2">
          {([['p', 'Protein'], ['c', 'Carbs'], ['f', 'Fat'], ['fibre', 'Fibre']] as const).map(([k, label]) => <Field key={k} label={label}><NumInput value={m[k]} onChange={(v) => setM({ ...m, [k]: v })} unit="g" dp={1} /></Field>)}
        </div>
        <div className="cols2">
          <Field label="Count it in"><input className="input" value={one} maxLength={20} placeholder="egg, slice, pot" autoCapitalize="none" onChange={(e) => setOne(e.target.value)} /></Field>
          <Field label={`One ${one.trim() || 'serving'} is`}><NumInput value={serving} onChange={setServing} unit={per} /></Field>
        </div>
        <button className="btn main wide" disabled={!title.trim() || m.kcal === null}>Save food</button>
      </form>
    </Sheet>
  )
}

type Tab = 'recent' | 'meals' | 'mine'

interface Online {
  q: string
  state: 'busy' | 'done' | 'failed'
  items: Food[]
  error?: string
}

export function AddFoodScreen({ route }: { route: Route }) {
  const date = route.query.get('d') ?? dayKey()
  const meal = (route.query.get('m') as Meal) ?? mealNow()
  const mine = useStore((s) => s.foods)
  const log = useStore((s) => s.foodLog)
  const meals = useStore((s) => s.savedMeals)
  const units = useStore((s) => s.settings.units)
  const [q, setQ] = useState('')
  const [tab, setTab] = useState<Tab>('recent')
  const [chosen, setChosen] = useState<Food | null>(null)
  const [scan, setScan] = useState(route.query.has('scan'))
  const [quick, setQuick] = useState(false)
  const [making, setMaking] = useState<{ barcode?: string } | null>(null)
  const [online, setOnline] = useState<Online | null>(null)
  const latest = useRef(0)
  const [dropMeal, setDropMeal] = useState<SavedMeal | null>(null)
  const label = MEALS.find((m) => m.id === meal)!.label.toLowerCase()

  const recent = useMemo(() => {
    const known = new Map([...FOODS, ...mine].map((f) => [f.id, f]))
    const seen = new Map<string, { food: Food; grams: number; unit: FoodUnit }>()
    for (let i = log.length - 1; i >= 0 && seen.size < 30; i--) {
      const e = log[i]
      const food = e.foodId ? known.get(e.foodId) : undefined
      if (food && e.grams && !seen.has(food.id)) seen.set(food.id, { food, grams: e.grams, unit: unitOf(e, food) })
    }
    return [...seen.values()]
  }, [log, mine])

  const words = q.toLowerCase().split(/\s+/).filter(Boolean)
  const local = useMemo(() => {
    if (!words.length) return []
    const rank = (f: Food) => (f.name.toLowerCase().startsWith(words[0]) ? 0 : 1)
    return [...mine, ...FOODS]
      .filter((f) => { const hay = `${f.name} ${f.brand ?? ''}`.toLowerCase(); return words.every((w) => hay.includes(w)) })
      .sort((a, b) => rank(a) - rank(b)).slice(0, 40)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q, mine])

  /** The same as last time, or the usual serving. */
  const usual = (f: Food): Amount => {
    const last = recent.find((r) => r.food.id === f.id)
    if (last) return last
    const [unit] = unitsFor(f, units?.[f.id])
    if (isMeasure(unit)) return { unit, grams: 100 * unit.g }
    return { unit, grams: f.servings[0] && servingUnit(f.servings[0]) ? f.servings[0].g : unit.g }
  }
  const add = (food: Food, grams: number, unit: FoodUnit, to: Meal) => {
    // Keep products from the online database, so they work offline next time.
    if (food.source === 'off' && !mine.some((f) => f.id === food.id)) void setState((s) => ({ foods: [food, ...s.foods] }))
    const added = addEntries([{ date, meal: to, name: food.name, brand: food.brand, foodId: food.id, grams, unit, ...portion(food, grams) }])
    toast(`${food.name} added.`, () => removeEntries(added))
    setChosen(null)
    setQ('')
  }
  const search = async () => {
    const term = q.trim()
    const turn = ++latest.current
    // On a slow connection an old answer can arrive after you've typed something else.
    const show = (next: Online) => turn === latest.current && setOnline(next)
    show({ q: term, state: 'busy', items: [] })
    try {
      show({ q: term, state: 'done', items: await searchProducts(term) })
    } catch (e) {
      show({ q: term, state: 'failed', items: [], error: (e as Error).message })
    }
  }
  const scanned = async (code: string) => {
    setScan(false)
    const have = mine.find((f) => f.barcode === code)
    if (have) return setChosen(have)
    toast('Looking it up…')
    try {
      const food = await lookupBarcode(code)
      if (food) setChosen(food)
      else {
        toast("That product isn't in the database. Add it once and it's saved.")
        setMaking({ barcode: code })
      }
    } catch (e) {
      toast((e as Error).message)
    }
  }
  const row = (f: Food, { grams, unit }: Amount = usual(f)) => (
    <li key={f.id}><button type="button" className="item" onClick={() => setChosen(f)}>
      <span className="grow"><span className="clip" style={{ display: 'block' }}>{f.name}</span><span className="small muted clip" style={{ display: 'block' }}>{[f.brand, amount(grams, unit), `${Math.round(portion(f, grams).p)} g protein`].filter(Boolean).join(' · ')}</span></span>
      <span className="tnum" style={{ fontWeight: 620 }}>{portion(f, grams).kcal}</span>
    </button></li>
  )

  return (
    <main className="screen">
      <Top title={`Add to ${label}`} back={date === dayKey() ? '/food' : `/food?d=${date}`} />
      <form className="row" style={{ gap: 8 }} onSubmit={(e) => { e.preventDefault(); if (q.trim()) void search() }}>
        <div className="search grow">
          <Icon name="search" />
          <input className="input" type="search" enterKeyHint="search" placeholder="Search food" aria-label="Search food" value={q} onChange={(e) => { setQ(e.target.value); setOnline(null); latest.current++ }} />
        </div>
        <IconButton name="barcode" label="Scan a barcode" className="fill" onClick={() => setScan(true)} />
      </form>
      {words.length > 0 ? (
        <div className="stack" style={{ marginTop: 14 }}>
          {local.length > 0 && <ul className="list">{local.map((f) => row(f))}</ul>}
          {!local.length && !online && <p className="muted">Not in the built-in list. Search packaged products, or add it yourself.</p>}
          {!online && <button type="button" className="btn main wide" onClick={() => void search()}>Search packaged products</button>}
          {online?.state === 'busy' && <p className="muted" role="status">Searching Open Food Facts…</p>}
          {online?.state === 'failed' && <div className="card stack"><p className="error" role="alert">{online.error}</p><button type="button" className="btn" onClick={() => void search()}>Try again</button></div>}
          {online?.state === 'done' && (
            <>
              <h2>Packaged products</h2>
              {online.items.length ? <ul className="list">{online.items.map((f) => row(f))}</ul> : <p className="muted">No products match "{online.q}".</p>}
              <p className="tiny muted">From Open Food Facts, which anyone can edit. Check the label if a number looks off.</p>
            </>
          )}
          <button type="button" className="btn wide" onClick={() => setMaking({})}><Icon name="plus" />Create "{q.trim()}"</button>
        </div>
      ) : (
        <div className="stack" style={{ marginTop: 14 }}>
          <div className="cols2">
            <button type="button" className="btn" style={{ background: 'var(--surface)' }} onClick={() => setQuick(true)}>Quick add</button>
            <button type="button" className="btn" style={{ background: 'var(--surface)' }} onClick={() => setMaking({})}>New food</button>
          </div>
          <Seg<Tab> label="Show" value={tab} onChange={setTab} options={[{ id: 'recent', label: 'Recent' }, { id: 'meals', label: 'Meals' }, { id: 'mine', label: 'My foods' }]} />
          {tab === 'recent' && (recent.length ? <ul className="list">{recent.map((r) => row(r.food, r))}</ul> : <Empty><p>Foods you log show up here, ready to add again.</p></Empty>)}
          {tab === 'mine' && (mine.length ? <ul className="list">{mine.map((f) => row(f))}</ul> : <Empty><p>Foods you create or scan are kept here.</p></Empty>)}
          {tab === 'meals' && (meals.length ? (
            <ul className="list">
              {meals.map((m) => (
                <li key={m.id} className="item">
                  <button type="button" className="grow" onClick={() => {
                    const added = addEntries(m.items.map((i) => ({ ...i, date, meal })))
                    toast(`${m.name} added.`, () => removeEntries(added))
                  }}>{m.name}<br /><span className="small muted">{plural(m.items.length, 'item')}, {totalOf(m.items).kcal} kcal, {Math.round(totalOf(m.items).p)} g protein</span></button>
                  <IconButton name="trash" label={`Delete ${m.name}`} onClick={() => setDropMeal(m)} />
                </li>
              ))}
            </ul>
          ) : <Empty><p>Log a meal with two or more foods, then choose "Save as a meal" on the Food tab.</p></Empty>)}
        </div>
      )}
      {chosen && <Sheet title={chosen.name} onClose={() => setChosen(null)}><Portion food={chosen} start={usual(chosen)} meal={meal} action="Add" onSave={(g, u, m) => add(chosen, g, u, m)} /></Sheet>}
      {quick && <Sheet title="Quick add" onClose={() => setQuick(false)}><QuickForm action="Add" onSave={(name, m) => { const added = addEntries([{ date, meal, name, ...m }]); toast(`${name} added.`, () => removeEntries(added)); setQuick(false) }} /></Sheet>}
      {making && <NewFood name={q.trim()} barcode={making.barcode} onClose={() => setMaking(null)} onSaved={(f) => { setMaking(null); setChosen(f) }} />}
      {scan && <Scanner onCode={(c) => void scanned(c)} onClose={() => setScan(false)} />}
      {dropMeal && <Confirm title={`Delete ${dropMeal.name}?`} text="Days where you've already logged it don't change." action="Delete meal" onClose={() => setDropMeal(null)} onYes={() => void setState((s) => ({ savedMeals: s.savedMeals.filter((x) => x.id !== dropMeal.id) }))} />}
    </main>
  )
}
