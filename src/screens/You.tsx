import { useRef, useState } from 'react'
import { MusicBar } from '../components/Music'
import { Confirm, Empty, Field, Icon, IconButton, Meter, NumInput, Section, Seg, Sheet, Top, toast, type IconName } from '../components/ui'
import { exportBackup, readBackup, restoreBackup, shareText } from '../lib/backup'
import { useAccount } from '../lib/cloud/account'
import { hasAccounts } from '../lib/cloud/config'
import { importHevy, workoutsCsv } from '../lib/csv'
import { connectHealth, mergeHealth, stampEnergy, syncHealth } from '../lib/health'
import { importHealthExport } from '../lib/health/exportZip'
import { parseShortcut, type ShortcutData } from '../lib/health/shortcut'
import { isNative, Music } from '../lib/native'
import { autoTargets, latestKg, maintenance, measuredBurn } from '../lib/nutrition'
import { GOALS } from '../lib/program'
import { go } from '../lib/router'
import { getState, setState, useStore } from '../lib/store'
import type { Settings } from '../lib/types'
import { clock, dayKey, dayLabel, fmtKg, plural, uid } from '../lib/util'

const patch = (p: Partial<Settings>) => void setState((s) => ({ settings: { ...s.settings, ...p } }))

export function YouScreen() {
  const profile = useStore((s) => s.profile)
  const targets = useStore((s) => s.targets)
  const settings = useStore((s) => s.settings)
  const weighIns = useStore((s) => s.weighIns)
  const classes = useStore((s) => s.classes)
  const group = useStore((s) => s.group)
  const { user, status } = useAccount()
  const kg = latestKg(weighIns)
  const link = (to: string, title: string, note: string, icon: IconName) => (
    <li><button type="button" className="item" onClick={() => go(to)}><Icon name={icon} /><span className="grow"><span style={{ fontWeight: 600 }}>{title}</span><br /><span className="small muted">{note}</span></span><Icon name="right" /></button></li>
  )
  return (
    <main className="screen">
      <Top title="You" />
      {profile ? (
        <button type="button" className="card between" style={{ width: '100%' }} onClick={() => go('/start')}>
          <span><strong>{GOALS.find((g) => g.id === profile.goal)!.label}</strong><br /><span className="small muted">{plural(profile.daysPerWeek, 'day')} a week{kg && `, ${fmtKg(kg, settings.unit)} ${settings.unit}`}{profile.goalKg && `, aiming for ${fmtKg(profile.goalKg, settings.unit)} ${settings.unit}`}</span></span>
          <span className="link">Edit</span>
        </button>
      ) : <Empty><p>Set a goal to get a training plan and food targets.</p><button type="button" className="btn main" onClick={() => go('/start')}>Set my goal</button></Empty>}
      <ul className="list" style={{ marginTop: 12 }}>
        {hasAccounts && link('/account', 'Your account', !user ? 'Sign in to save everything online' : status === 'stopped' ? 'Not saving. Sign in again' : `Signed in as ${user.email}`, 'you')}
        {hasAccounts && link('/group', 'Group and check-ins', group ? group.name : 'Check in with friends every Monday', 'note')}
        {link('/classes', 'Gym classes', classes.length ? plural(classes.length, 'class', 'classes') : 'Bring in your bookings', 'timer')}
        {link('/targets', 'Food targets', targets ? `${targets.kcal.toLocaleString()} kcal, ${targets.p} g protein${targets.custom ? ', set by you' : ''}` : 'Not set yet', 'food')}
        {link('/health', 'Apple Health', settings.healthConnected && isNative ? `Connected${settings.healthSyncedAt ? `, synced ${dayLabel(dayKey(settings.healthSyncedAt)).toLowerCase()}` : ''}` : 'Steps, sleep, heart rate, weight', 'heart')}
        {link('/music', 'Apple Music', isNative ? 'Controls and playlists' : 'Open the app or a saved playlist', 'music')}
        {link('/data', 'Backup and import', settings.lastBackupAt ? `Last backup ${dayLabel(dayKey(settings.lastBackupAt)).toLowerCase()}` : 'No backup yet', 'note')}
      </ul>
      <Section title="Settings">
        <div className="card stack" style={{ gap: 18 }}>
          <div className="field"><span>Units</span><Seg label="Units" value={settings.unit} onChange={(unit) => patch({ unit })} options={[{ id: 'kg', label: 'Kilograms' }, { id: 'lb', label: 'Pounds' }]} /></div>
          <div className="field"><span>Appearance</span><Seg label="Appearance" value={settings.theme} onChange={(theme) => patch({ theme })} options={[{ id: 'system', label: 'Match phone' }, { id: 'dark', label: 'Dark' }, { id: 'light', label: 'Light' }]} /></div>
          <div className="field"><span>Usual rest between sets</span><Seg label="Usual rest" value={settings.restSec} onChange={(restSec) => patch({ restSec })} options={[60, 90, 120, 180].map((n) => ({ id: n, label: clock(n) }))} /></div>
          <label className="between"><span>Start the rest timer when I tick a set</span><input type="checkbox" className="switch" checked={settings.autoRest} onChange={(e) => patch({ autoRest: e.target.checked })} /></label>
          <label className="between"><span>Play a sound when rest is over</span><input type="checkbox" className="switch" checked={settings.sound} onChange={(e) => patch({ sound: e.target.checked })} /></label>
          <Field label="Daily water goal"><NumInput whole value={settings.waterMl} onChange={(n) => n && patch({ waterMl: n })} unit="ml" /></Field>
        </div>
      </Section>
      <p className="small muted" style={{ marginTop: 20 }}>{user ? 'What you log is saved on this phone and in your account.' : 'Everything you log stays on this phone.'} Forge gives general fitness guidance, not medical advice.</p>
    </main>
  )
}

export function TargetsScreen() {
  const profile = useStore((s) => s.profile)
  const targets = useStore((s) => s.targets)
  const weighIns = useStore((s) => s.weighIns)
  const log = useStore((s) => s.foodLog)
  const kg = latestKg(weighIns)
  const burn = measuredBurn(log, weighIns)
  const [t, setT] = useState(targets ?? { kcal: 2200, p: 150, c: 230, f: 70, fibre: 30, custom: true })
  const auto = profile && kg ? autoTargets(profile, kg, burn?.kcal) : null
  const fromMacros = t.p * 4 + t.c * 4 + t.f * 9
  const save = (next: typeof t, text: string) => { setT(next); void setState({ targets: next }); toast(text) }
  return (
    <main className="screen">
      <Top title="Food targets" back="/you" />
      {burn ? (
        <section className="card stack">
          <h2>You burn about {burn.kcal.toLocaleString()} kcal a day</h2>
          <p className="muted">Worked out from {burn.loggedDays} days of food and how your weight moved.{profile && kg && ` The formula guessed ${maintenance(profile, kg).toLocaleString()}.`}</p>
        </section>
      ) : <p className="muted">Log your food for 14 days and weigh in at least 4 times over two weeks. Forge then works out what you really burn.</p>}
      {auto && (!targets || targets.kcal !== auto.kcal || targets.p !== auto.p || targets.c !== auto.c || targets.f !== auto.f) && (
        <section className="card stack" style={{ marginTop: 10 }}>
          <p><strong>Suggested for your goal:</strong> {auto.kcal.toLocaleString()} kcal, {auto.p} g protein, {auto.c} g carbs, {auto.f} g fat.</p>
          <button type="button" className="btn main" onClick={() => save(auto, 'Targets updated.')}>Use these</button>
        </section>
      )}
      <Section title="Set your own">
        <form className="card stack" onSubmit={(e) => { e.preventDefault(); save({ ...t, custom: true }, 'Targets saved.') }}>
          <Field label="Calories"><NumInput whole value={t.kcal} onChange={(n) => setT({ ...t, kcal: n ?? 0 })} unit="kcal" /></Field>
          <div className="cols3">
            {([['p', 'Protein'], ['c', 'Carbs'], ['f', 'Fat']] as const).map(([k, label]) => <Field key={k} label={label}><NumInput whole value={t[k]} onChange={(n) => setT({ ...t, [k]: n ?? 0 })} unit="g" /></Field>)}
          </div>
          {Math.abs(fromMacros - t.kcal) > 60 && <p className="small muted">Those macros add up to {Math.round(fromMacros).toLocaleString()} kcal.</p>}
          <button className="btn wide" disabled={!t.kcal}>Save my targets</button>
        </form>
      </Section>
    </main>
  )
}

const LINES = [
  ['steps', 'Steps, sum of today'], ['active energy', 'Active Energy, sum of today'], ['sleep', 'Sleep, hours last night'],
  ['resting heart rate', 'Resting Heart Rate, latest'], ['weight', 'Weight, latest'],
]

export function HealthScreen() {
  const settings = useStore((s) => s.settings)
  const days = useStore((s) => s.healthDays)
  const [busy, setBusy] = useState(false)
  const [progress, setProgress] = useState<number | null>(null)
  const [manual, setManual] = useState<string | null>(null)
  const file = useRef<HTMLInputElement>(null)

  const attempt = async (work: () => Promise<void>, ok: string) => {
    setBusy(true)
    try {
      await work()
      toast(ok)
    } catch (e) {
      toast((e as Error).message || 'Apple Health is not responding.')
    }
    setBusy(false)
  }
  const take = (text: string) => {
    const data: ShortcutData | null = parseShortcut(text)
    if (!data) return false
    void setState((s) => mergeHealth(s, { days: stampEnergy([data.day]), workouts: [], weights: data.kg ? [{ id: `sc:${data.day.date}`, at: Date.now(), kg: data.kg }] : [] }))
    toast(`Apple Health updated for ${dayLabel(data.day.date).toLowerCase()}.`)
    return true
  }
  const paste = async () => {
    try {
      const text = await navigator.clipboard.readText()
      if (!take(text)) toast('Nothing from Apple Health on the clipboard. Run the shortcut first.')
    } catch {
      setManual('')
    }
  }
  const recent = [...days].reverse().slice(0, 14)

  return (
    <main className="screen">
      <Top title="Apple Health" back="/you" />
      {isNative ? (
        <section className="card stack">
          {settings.healthConnected ? (
            <>
              <h2>Connected</h2>
              <p className="muted">Steps, energy, sleep, heart rate, weight and watch workouts come in on their own. Your workouts, weigh-ins, food and water are saved to Health.</p>
              <button type="button" className="btn" disabled={busy} onClick={() => attempt(() => syncHealth(90), 'Synced.')}>{busy ? 'Syncing…' : 'Sync now'}</button>
              <p className="small muted">Something missing? In the Health app, tap your picture, then Apps, then Forge, and turn it on.</p>
              <button type="button" className="link" onClick={() => patch({ healthConnected: false })}>Stop syncing</button>
            </>
          ) : (
            <>
              <h2>Connect Apple Health</h2>
              <p className="muted">Forge reads your steps, energy, sleep, heart rate, weight and watch workouts, and saves what you log here back to Health.</p>
              <button type="button" className="btn main" disabled={busy} onClick={() => attempt(connectHealth, 'Apple Health connected.')}>{busy ? 'Connecting…' : 'Connect'}</button>
            </>
          )}
        </section>
      ) : (
        <>
          <section className="card stack">
            <h2>Today's numbers</h2>
            <p className="muted">iPhones only let installed apps read Health directly. In this web version, a shortcut copies your numbers and you paste them here.</p>
            <button type="button" className="btn main" onClick={() => void paste()}>Paste from my shortcut</button>
            <details>
              <summary>Make the shortcut (about 5 minutes, once)</summary>
              <ol className="steps" style={{ padding: '8px 0' }}>
                <li><span>Open the Shortcuts app, tap +, and name it "Forge Health".</span></li>
                <li><span>For each number you want, add <strong>Find Health Samples</strong>, choose the type, and set the date to today. For steps and energy, add <strong>Calculate Statistics</strong> set to Sum.</span></li>
                <li><span>Add a <strong>Text</strong> action with one line for each, then drop in the result after the colon:</span></li>
              </ol>
              <table className="table" style={{ marginBottom: 10 }}><tbody>{LINES.map(([k, v]) => <tr key={k}><td><code>{k}:</code></td><td style={{ textAlign: 'left' }}>{v}</td></tr>)}</tbody></table>
              <p className="small">Finish with <strong>Copy to Clipboard</strong>. Run it, come back here, and tap Paste. Leave out any lines you don't need.</p>
            </details>
            <button type="button" className="link" onClick={() => setManual('')}>Type them in instead</button>
          </section>
          <section className="card stack" style={{ marginTop: 10 }}>
            <h2>Your whole history</h2>
            <p className="muted">In the Health app, tap your picture, then Export All Health Data. Save the zip to Files and choose it here. It's read on this phone and never uploaded.</p>
            <input ref={file} type="file" accept=".zip,.xml,application/zip,text/xml" hidden onChange={async (e) => {
              const f = e.target.files?.[0]
              e.target.value = ''
              if (!f) return
              setProgress(0)
              try {
                const data = await importHealthExport(f, setProgress)
                await setState((s) => mergeHealth(s, { ...data, days: stampEnergy(data.days, f.lastModified) }))
                toast(`Imported ${plural(data.days.length, 'day')}, ${plural(data.weights.length, 'weigh-in')} and ${plural(data.workouts.length, 'workout')}.`)
              } catch (err) {
                toast((err as Error).message)
              }
              setProgress(null)
            }} />
            {progress === null
              ? <button type="button" className="btn" onClick={() => file.current!.click()}>Choose export file</button>
              : <><Meter value={progress} max={1} label="Import progress" /><p className="small muted" role="status">Reading… {Math.round(progress * 100)}%</p></>}
          </section>
        </>
      )}
      {recent.length > 0 && (
        <Section title="Last two weeks">
          <div className="card" style={{ overflowX: 'auto' }}>
            <table className="table">
              <thead><tr><th>Day</th><th>Steps</th><th>kcal</th><th>Sleep</th><th>Rest HR</th></tr></thead>
              <tbody>{recent.map((d) => <tr key={d.date}><td>{dayLabel(d.date)}</td><td>{d.steps?.toLocaleString() ?? '–'}</td><td>{d.activeKcal?.toLocaleString() ?? '–'}</td><td>{d.sleepH ? `${d.sleepH} h` : '–'}</td><td>{d.restingHr ?? '–'}</td></tr>)}</tbody>
            </table>
          </div>
        </Section>
      )}
      {manual !== null && (
        <Sheet title="Health numbers" onClose={() => setManual(null)}>
          <form className="stack" onSubmit={(e) => { e.preventDefault(); if (take(manual)) setManual(null); else toast('Write one per line, like "steps: 8200".') }}>
            <Field label="One per line, or paste from your shortcut">
              <textarea className="input" rows={6} value={manual} onChange={(e) => setManual(e.target.value)} placeholder={'steps: 8200\nactive energy: 540\nsleep: 7.5\nresting heart rate: 58'} />
            </Field>
            <button className="btn main wide" disabled={!manual.trim()}>Save</button>
          </form>
        </Sheet>
      )}
    </main>
  )
}

export function MusicScreen() {
  const links = useStore((s) => s.music)
  const [name, setName] = useState('')
  const [url, setUrl] = useState('')
  const [lists, setLists] = useState<{ id: string; name: string; count: number }[] | null>(null)
  const valid = /^https:\/\/(music\.apple\.com|itunes\.apple\.com)\//.test(url.trim())
  return (
    <main className="screen">
      <Top title="Apple Music" back="/you" />
      {isNative ? <MusicBar /> : (
        <section className="card stack">
          <a className="btn main" href="music://"><Icon name="music" />Open Apple Music</a>
          <p className="small muted">Your music keeps playing while you log. For play and skip without leaving Forge, use the iPhone app version, or swipe down for Control Centre.</p>
        </section>
      )}
      {isNative && (
        <Section title="Play a playlist">
          {lists ? (lists.length ? (
            <ul className="list">{lists.map((l) => <li key={l.id}><button type="button" className="item" onClick={() => Music.playPlaylist({ id: l.id }).then(() => toast(`Playing ${l.name}.`), () => toast("That playlist couldn't be played."))}><Icon name="play" /><span className="grow">{l.name}<br /><span className="small muted">{plural(l.count, 'song')}</span></span></button></li>)}</ul>
          ) : <Empty><p>No playlists in your library yet.</p></Empty>) : (
            <button type="button" className="btn wide" onClick={async () => {
              try {
                const { authorized } = await Music.requestAccess()
                if (!authorized) return toast('Turn on Media & Apple Music for Forge in Settings.')
                setLists((await Music.playlists()).playlists)
              } catch { toast("Couldn't load your playlists.") }
            }}>Show my playlists</button>
          )}
        </Section>
      )}
      <Section title="Saved links">
        <div className="stack">
          {links.length > 0 && (
            <ul className="list">{links.map((l) => (
              <li className="item" key={l.id}>
                <a className="grow" href={l.url} target="_blank" rel="noreferrer" style={{ fontWeight: 600, textDecoration: 'none' }}>{l.name}</a>
                <IconButton name="trash" label={`Remove ${l.name}`} onClick={() => { const old = links; void setState({ music: links.filter((x) => x.id !== l.id) }); toast(`${l.name} removed.`, () => void setState({ music: old })) }} />
              </li>
            ))}</ul>
          )}
          <form className="card stack" onSubmit={(e) => { e.preventDefault(); void setState({ music: [...links, { id: uid(), name: name.trim(), url: url.trim() }] }); setName(''); setUrl('') }}>
            <Field label="Name"><input className="input" value={name} placeholder="Leg day" onChange={(e) => setName(e.target.value)} /></Field>
            <Field label="Link from Apple Music"><input className="input" type="url" inputMode="url" value={url} placeholder="https://music.apple.com/…" onChange={(e) => setUrl(e.target.value)} /></Field>
            {url && !valid && <p className="small muted">In Apple Music, tap ••• on a playlist, then Share, then Copy Link.</p>}
            <button className="btn wide" disabled={!name.trim() || !valid}>Save link</button>
          </form>
        </div>
      </Section>
    </main>
  )
}

export function DataScreen() {
  const { user } = useAccount()
  const settings = useStore((s) => s.settings)
  const restore = useRef<HTMLInputElement>(null)
  const hevy = useRef<HTMLInputElement>(null)
  const [pending, setPending] = useState<ReturnType<typeof readBackup> | null>(null)
  const fail = (e: unknown) => toast((e as Error).message || 'Something went wrong. Nothing was changed.')
  return (
    <main className="screen">
      <Top title="Backup and import" back="/you" />
      <section className="card stack">
        <h2>Back up</h2>
        <p className="muted">{isNative ? 'Forge saves a copy every day in Files, under On My iPhone, then Forge. Share one to iCloud Drive to keep it safe if you lose your phone.' : user ? 'Your account keeps everything except progress photos. A backup is a second copy, with the photos in it.' : 'Your data lives only on this phone. Deleting the app from your home screen deletes it too, so save a backup to iCloud Drive now and then.'}</p>
        <button type="button" className="btn main" onClick={() => exportBackup().then((ok) => ok && toast('Backup made.'), fail)}>Save a backup</button>
        {settings.lastBackupAt && <p className="small muted">Last one: {dayLabel(dayKey(settings.lastBackupAt)).toLowerCase()}</p>}
        <input ref={restore} type="file" accept=".json,application/json" hidden onChange={async (e) => {
          const f = e.target.files?.[0]
          e.target.value = ''
          if (f) try { setPending(readBackup(await f.text())) } catch (err) { fail(err) }
        }} />
        <button type="button" className="btn" onClick={() => restore.current!.click()}>Restore a backup</button>
      </section>
      <section className="card stack" style={{ marginTop: 10 }}>
        <h2>Bring your Hevy history</h2>
        <p className="muted">In Hevy: Settings, Export & Import Data, Export Workouts. Then choose the file here. Workouts you already have are skipped.</p>
        <input ref={hevy} type="file" accept=".csv,text/csv" hidden onChange={async (e) => {
          const f = e.target.files?.[0]
          e.target.value = ''
          if (!f) return
          try {
            const { workouts, customExercises } = getState()
            const got = importHevy(await f.text(), workouts, customExercises)
            await setState((s) => ({
              workouts: [...s.workouts, ...got.workouts].sort((a, b) => a.start - b.start),
              customExercises: [...s.customExercises, ...got.newExercises],
            }))
            toast(got.workouts.length ? `Imported ${plural(got.workouts.length, 'workout')}${got.skipped ? `. ${plural(got.skipped, 'row')} couldn't be read` : ''}.` : 'Nothing new to import.')
          } catch (err) { fail(err) }
        }} />
        <button type="button" className="btn" onClick={() => hevy.current!.click()}>Choose Hevy file</button>
      </section>
      <section className="card stack" style={{ marginTop: 10 }}>
        <h2>Export workouts</h2>
        <p className="muted">A spreadsheet of every set, for Numbers or Excel.</p>
        <button type="button" className="btn" onClick={() => { const { workouts, customExercises } = getState(); void shareText(`forge-workouts-${dayKey()}.csv`, workoutsCsv(workouts, customExercises), 'text/csv').catch(fail) }}>Export as CSV</button>
      </section>
      {pending && (
        <Confirm title="Restore this backup?" action="Replace and restore" onClose={() => setPending(null)}
          text={`It's from ${dayLabel(dayKey(Date.parse(pending.savedAt))).toLowerCase()}, with ${plural(pending.state.workouts.length, 'workout')} and ${plural(pending.state.foodLog.length, 'food entry', 'food entries')}. It replaces everything in Forge now.`}
          onYes={() => void restoreBackup(pending).then(() => { toast('Backup restored.'); go('/') }, fail)} />
      )}
    </main>
  )
}
