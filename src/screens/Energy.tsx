import { Empty, Icon, IconButton, Section } from '../components/ui'
import { averageGap, dayBurn, energyDays, type DayEnergy } from '../lib/energy'
import { ACTIVITIES, latestKg, measuredBurn, totalOf } from '../lib/nutrition'
import { go, type Route } from '../lib/router'
import { useStore } from '../lib/store'
import { addDays, dayKey, dayLabel, duration, fromKey, plural } from '../lib/util'

const say = (n: number) => n.toLocaleString()

function useEnergy() {
  return {
    profile: useStore((s) => s.profile), weighIns: useStore((s) => s.weighIns), workouts: useStore((s) => s.workouts),
    healthWorkouts: useStore((s) => s.healthWorkouts), healthDays: useStore((s) => s.healthDays),
    customExercises: useStore((s) => s.customExercises), foodLog: useStore((s) => s.foodLog),
  }
}

/** Two bars on the same scale, eaten over burned. The numbers always sit beside them. */
function Pair({ eaten, burned, max }: { eaten: number; burned: number; max: number }) {
  return (
    <span className="pair" aria-hidden="true">
      {[eaten, burned].map((n, i) => <span key={i}>{n > 0 && <i className={i ? 'burned' : 'eaten'} style={{ width: `${(n / max) * 100}%` }} />}</span>)}
    </span>
  )
}

function Totals({ eaten, burned, soFar }: { eaten: number; burned: number; soFar: boolean }) {
  return (
    <span className="stack" style={{ gap: 12 }}>
      <span className="cols2">
        <span><span className="small muted key eaten">Eaten</span><br /><span className="num" style={{ fontSize: 28 }}>{say(eaten)}</span></span>
        <span><span className="small muted key burned">{soFar ? 'Burned so far' : 'Burned'}</span><br /><span className="num" style={{ fontSize: 28 }}>{say(burned)}</span></span>
      </span>
      <Pair eaten={eaten} burned={burned} max={Math.max(eaten, burned, 1)} />
    </span>
  )
}

const gap = (eaten: number, burned: number) => (Math.abs(eaten - burned) < 50
  ? 'You ate about as much as you burned.'
  : `You ate ${say(Math.abs(eaten - burned))} kcal ${eaten < burned ? 'less' : 'more'} than you burned.`)

/** Eaten against burned for one day. Shows nothing until Forge knows enough about you to work it out. */
export function EnergyCard({ date }: { date: string }) {
  const s = useEnergy()
  const today = dayKey()
  const burn = date > today ? null : dayBurn(s, date)
  if (!burn) return null
  const eaten = totalOf(s.foodLog.filter((e) => e.date === date)).kcal
  return (
    <button type="button" className="card stack" style={{ width: '100%', gap: 12 }} onClick={() => go(date === today ? '/energy' : `/energy?d=${date}`)}>
      <Totals eaten={eaten} burned={burn.total} soFar={date === today} />
      <span className="between">
        <span className="small muted">{date === today ? `About ${say(Math.round(burn.whole / 10) * 10)} by midnight` : eaten ? gap(eaten, burn.total) : 'No food logged'}</span>
        <Icon name="right" />
      </span>
    </button>
  )
}

function Week({ days, date, today }: { days: DayEnergy[]; date: string; today: string }) {
  const max = Math.max(...days.flatMap((d) => [d.eaten, d.burned]), 1)
  const avg = averageGap(days, today)
  return (
    <Section title="Last 7 days">
      <div className="card stack">
        {avg && <p>Over {plural(avg.days, 'full day')} of food, you ate {Math.abs(avg.kcal) < 50 ? 'about as much as' : <><strong>{say(Math.abs(avg.kcal))} kcal a day {avg.kcal < 0 ? 'less' : 'more'}</strong> than</>} you burned.</p>}
        <div className="legend"><span className="key eaten">Eaten</span><span className="key burned">Burned</span></div>
        <ul>
          {[...days].reverse().map((d) => (
            <li key={d.date}>
              <button
                type="button" className="dayrow" aria-current={d.date === date ? 'date' : undefined}
                aria-label={`${dayLabel(d.date)}, ${d.eaten ? `${say(d.eaten)} eaten` : 'no food logged'}, ${say(d.burned)} burned`}
                onClick={() => go(d.date === today ? '/energy' : `/energy?d=${d.date}`, true)}
              >
                <span>{d.date === today ? 'Today' : fromKey(d.date).toLocaleDateString(undefined, { weekday: 'short' })}</span>
                <Pair eaten={d.eaten} burned={d.burned} max={max} />
                <span className="small tnum"><span>{d.eaten ? say(d.eaten) : '–'}</span><br /><span>{say(d.burned)}</span></span>
              </button>
            </li>
          ))}
        </ul>
      </div>
    </Section>
  )
}

export function EnergyScreen({ route }: { route: Route }) {
  const s = useEnergy()
  const targets = useStore((x) => x.targets)
  const today = dayKey()
  const asked = route.query.get('d') ?? today
  const date = asked > today ? today : asked
  const isToday = date === today
  const to = (d: string) => go(d === today ? '/energy' : `/energy?d=${d}`, true)
  const burn = dayBurn(s, date)
  const eaten = totalOf(s.foodLog.filter((e) => e.date === date)).kcal
  const real = measuredBurn(s.foodLog, s.weighIns)
  const hasWatch = s.healthDays.some((d) => d.activeKcal !== undefined && d.date > addDays(today, -7))
  const activity = ACTIVITIES.find((a) => a.id === s.profile?.activity)

  return (
    <main className="screen">
      <header className="top">
        <IconButton name="left" label="Previous day" className="edge" onClick={() => to(addDays(date, -1))} />
        <h1 className="grow" style={{ textAlign: 'center', fontSize: 22 }}>{dayLabel(date)}</h1>
        {isToday ? <span style={{ width: 44 }} /> : <IconButton name="right" label="Next day" onClick={() => to(addDays(date, 1))} />}
      </header>
      {!burn ? (
        <Empty>
          <p>{s.profile ? 'Log your weight so Forge can work out what you burn.' : 'Forge works out what you burn from your age, height, weight and sex. Set a goal to add them.'}</p>
          <button type="button" className="btn main" onClick={() => go(s.profile ? '/progress' : '/start')}>{s.profile ? 'Log weight' : 'Set my goal'}</button>
        </Empty>
      ) : (
        <>
          <section className="card stack" aria-label="Eaten and burned">
            <Totals eaten={eaten} burned={burn.total} soFar={isToday} />
            <p className="muted">{isToday ? `You'll burn about ${say(Math.round(burn.whole / 10) * 10)} kcal by midnight, or more if you train.` : eaten ? gap(eaten, burn.total) : 'No food logged for this day.'}</p>
          </section>

          <Section title="What burned it">
            <ul className="list">
              <li className="item"><span className="grow">Resting<br /><span className="small muted">Keeping your body going, from your age, height, weight and sex</span></span><span className="num">{say(burn.resting)}</span></li>
              <li className="item"><span className="grow">Everyday movement<br /><span className="small muted">{burn.watch ? 'From Apple Health' : `Estimated for "${activity?.label.toLowerCase()}"`}</span></span><span className="num">{say(burn.moving)}</span></li>
              {burn.efforts.map((e) => {
                const inside = <><span className="grow"><span className="clip" style={{ display: 'block' }}>{e.name}</span><span className="small muted">{duration(e.end - e.start)}, {e.measured ? 'from your watch' : 'estimated'}</span></span><span className="num">{say(e.kcal)}</span></>
                return <li key={e.id}>{e.to ? <button type="button" className="item" onClick={() => go(e.to!)}>{inside}<Icon name="right" /></button> : <div className="item">{inside}</div>}</li>
              })}
              {!burn.efforts.length && <li className="item"><span className="grow muted">No exercise logged</span></li>}
            </ul>
          </Section>

          <Week days={energyDays(s, today)} date={date} today={today} />

          {!hasWatch && (
            <section className="card stack" style={{ marginTop: 10 }}>
              <div><h2>Got an Apple Watch?</h2><p className="muted">You don't need one. If you have one, bring in its Active Energy and Forge uses that instead of its own estimate.</p></div>
              <button type="button" className="btn" onClick={() => go('/health')}><Icon name="heart" />Set up Apple Health</button>
            </section>
          )}

          <Section title="Good to know">
            <div className="card stack">
              {targets && !targets.custom && <p>Your food target already allows for regular training, so you don't need to eat extra to make up for a workout.</p>}
              <p>{real ? `Going by your food and weight over the last four weeks, you really burn about ${say(real.kcal)} kcal a day. Trust that over any single day here.` : 'These are estimates, and so are the numbers on a watch. Log your food for 14 days and weigh in a few times a week, and Forge works out what you really burn.'}</p>
              {latestKg(s.weighIns) !== null && s.profile && <button type="button" className="link" onClick={() => go('/targets')}>See my food target</button>}
            </div>
          </Section>
        </>
      )}
    </main>
  )
}
