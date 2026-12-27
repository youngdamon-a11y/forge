import { useState } from 'react'
import { Empty, Field, Icon, IconButton, NumInput, Section, Seg, Sheet, Top, toast } from '../components/ui'
import { mergeClasses, readClasses, sessions, setWent, went, type Session } from '../lib/classes'
import { setState, useStore } from '../lib/store'
import type { GymClass } from '../lib/types'
import { addDays, dayKey, dayLabel, plural, uid } from '../lib/util'

const time = (ms: number) => new Date(ms).toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' })

export function SessionRow({ x, showDay = true }: { x: Session; showDay?: boolean }) {
  const healthWorkouts = useStore((s) => s.healthWorkouts)
  const did = went({ healthWorkouts }, x)
  return (
    <li className="item">
      <span className="grow"><span className="clip" style={{ display: 'block', fontWeight: 600 }}>{x.name}</span><span className="small muted">{showDay && `${dayLabel(x.date)}, `}{time(x.start)} to {time(x.end)}</span></span>
      {x.start <= Date.now() && <button type="button" className={`btn slim${did ? ' done' : ''}`} aria-pressed={did} aria-label={`I went to ${x.name}, ${dayLabel(x.date)}`} onClick={() => setWent(x, !did)}>{did && <Icon name="check" />}{did ? 'Went' : 'I went'}</button>}
    </li>
  )
}

export function ClassesScreen() {
  const classes = useStore((s) => s.classes)
  const [adding, setAdding] = useState(false)
  const [found, setFound] = useState<{ all: GymClass[]; skip: Set<string> } | null>(null)
  const [manual, setManual] = useState<string | null>(null)
  const today = dayKey()
  const next = sessions(classes, today, addDays(today, 14))
  const past = sessions(classes, addDays(today, -14), addDays(today, -1)).reverse()
  const series = classes.filter((c) => c.weekly || (c.source === 'manual' && c.start > Date.now()))

  const take = (text: string) => {
    const all = readClasses(text)
    if (!all.length) return false
    setFound({ all, skip: new Set() })
    return true
  }
  const paste = async () => {
    try {
      if (!take(await navigator.clipboard.readText())) toast('No classes on the clipboard. Run the shortcut first.')
    } catch {
      setManual('')
    }
  }
  return (
    <main className="screen">
      <Top title="Gym classes" back="/you"><IconButton name="plus" label="Add a class" className="fill" onClick={() => setAdding(true)} /></Top>
      {next.length ? <Section title="Coming up"><ul className="list">{next.map((x) => <SessionRow key={x.id} x={x} />)}</ul></Section>
        : <Empty><p>No classes in the next two weeks.</p><button type="button" className="btn main" onClick={() => setAdding(true)}>Add a class</button></Empty>}
      {past.length > 0 && <Section title="Last two weeks"><ul className="list">{past.map((x) => <SessionRow key={x.id} x={x} />)}</ul></Section>}
      <section className="card stack" style={{ marginTop: 26 }}>
        <h2>Bring in your bookings</h2>
        <p className="muted">If your gym's app adds bookings to your iPhone calendar, as Nuffield Health's does, a shortcut can copy them and you paste them here. Paste again whenever you book or cancel.</p>
        <button type="button" className="btn main" onClick={() => void paste()}>Paste from my shortcut</button>
        <details>
          <summary>Make the shortcut (about 5 minutes, once)</summary>
          <ol className="steps" style={{ padding: '8px 0' }}>
            <li><span>Open the Shortcuts app, tap +, and name it "Forge Classes".</span></li>
            <li><span>Add <strong>Find Calendar Events</strong>. Add the filter <strong>Start Date</strong>, <strong>is in the next</strong>, 14 days. If your classes have their own calendar, filter by that too.</span></li>
            <li><span>Add <strong>Repeat with Each</strong>. Inside it, add a <strong>Text</strong> action with the event's Title, Start Date and End Date, with a | between them:<br /><code>Title | Start Date | End Date</code></span></li>
            <li><span>After End Repeat, add <strong>Combine Text</strong> with New Lines, then <strong>Copy to Clipboard</strong>.</span></li>
          </ol>
          <p className="small">Run it, come back here, and tap Paste. You choose which events are classes before anything is added.</p>
        </details>
        <button type="button" className="link" onClick={() => setManual('')}>Paste as text instead</button>
      </section>
      {series.length > 0 && (
        <Section title="Added by you">
          <ul className="list">{series.map((c) => (
            <li className="item" key={c.id}>
              <span className="grow"><span style={{ fontWeight: 600 }}>{c.name}</span><br /><span className="small muted">{c.weekly ? `Every ${new Date(c.start).toLocaleDateString(undefined, { weekday: 'long' })}` : dayLabel(dayKey(c.start))}, {time(c.start)}</span></span>
              <IconButton name="trash" label={`Remove ${c.name}`} onClick={() => { const old = classes; void setState({ classes: classes.filter((x) => x.id !== c.id) }); toast(`${c.name} removed.`, () => void setState({ classes: old })) }} />
            </li>
          ))}</ul>
        </Section>
      )}
      {adding && <AddClass onClose={() => setAdding(false)} />}
      {manual !== null && (
        <Sheet title="Paste classes" onClose={() => setManual(null)}>
          <form className="stack" onSubmit={(e) => { e.preventDefault(); if (take(manual)) setManual(null); else toast('Write one per line, like "Spin | 29 Dec 2026 at 18:00".') }}>
            <Field label="One class per line"><textarea className="input" rows={6} value={manual} onChange={(e) => setManual(e.target.value)} placeholder="Spin | 29 Dec 2026 at 18:00 | 29 Dec 2026 at 18:45" /></Field>
            <button className="btn main wide" disabled={!manual.trim()}>Continue</button>
          </form>
        </Sheet>
      )}
      {found && (
        <Sheet title="Which are classes?" onClose={() => setFound(null)}>
          <div className="stack">
            <ul className="list" style={{ background: 'var(--raised)' }}>{found.all.map((c) => (
              <li key={c.id}><label className="item"><span className="grow">{c.name}<br /><span className="small muted">{dayLabel(dayKey(c.start))}, {time(c.start)}</span></span>
                <input type="checkbox" className="switch" checked={!found.skip.has(c.id)} onChange={(e) => { const skip = new Set(found.skip); if (e.target.checked) skip.delete(c.id); else skip.add(c.id); setFound({ ...found, skip }) }} /></label></li>
            ))}</ul>
            <button type="button" className="btn main wide" onClick={() => {
              const chosen = found.all.filter((c) => !found.skip.has(c.id))
              void setState((s) => ({ classes: mergeClasses(s.classes, chosen) }))
              setFound(null)
              toast(chosen.length ? `${plural(chosen.length, 'class', 'classes')} added.` : 'No classes added.')
            }}>Add {plural(found.all.length - found.skip.size, 'class', 'classes')}</button>
          </div>
        </Sheet>
      )}
    </main>
  )
}

function AddClass({ onClose }: { onClose: () => void }) {
  const [name, setName] = useState('')
  const [date, setDate] = useState(dayKey())
  const [at, setAt] = useState('18:00')
  const [mins, setMins] = useState<number | null>(45)
  const [weekly, setWeekly] = useState<'once' | 'weekly'>('weekly')
  const start = new Date(`${date}T${at}`).getTime()
  return (
    <Sheet title="Add a class" onClose={onClose}>
      <form className="stack" style={{ gap: 14 }} onSubmit={(e) => {
        e.preventDefault()
        const c: GymClass = { id: uid(), name: name.trim(), start, mins: mins!, weekly: weekly === 'weekly', source: 'manual' }
        void setState((s) => ({ classes: [...s.classes, c].sort((a, b) => a.start - b.start) }))
        toast(`${c.name} added.`)
        onClose()
      }}>
        <Field label="Class"><input className="input" value={name} maxLength={60} placeholder="Spin" onChange={(e) => setName(e.target.value)} /></Field>
        <div className="cols2">
          <Field label="Day"><input className="input" type="date" value={date} onChange={(e) => setDate(e.target.value)} /></Field>
          <Field label="Starts"><input className="input" type="time" value={at} onChange={(e) => setAt(e.target.value)} /></Field>
        </div>
        <Field label="Length"><NumInput whole value={mins} onChange={setMins} unit="min" /></Field>
        <Seg label="How often" value={weekly} onChange={setWeekly} options={[{ id: 'weekly', label: 'Every week' }, { id: 'once', label: 'Just once' }]} />
        <button className="btn main wide" disabled={!name.trim() || !Number.isFinite(start) || !mins || mins < 5 || mins > 300}>Add class</button>
      </form>
    </Sheet>
  )
}
