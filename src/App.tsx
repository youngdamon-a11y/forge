import { useEffect } from 'react'
import { useNow, useRest } from './components/Rest'
import { Safe } from './components/Safe'
import { Icon, Toast, toast, type IconName } from './components/ui'
import { autoBackup } from './lib/backup'
import { hasAccounts } from './lib/cloud/config'
import { syncHealth } from './lib/health'
import { useRoute } from './lib/router'
import { setSaveErrorHandler, useStore } from './lib/store'
import { clock } from './lib/util'
import { AccountScreen } from './screens/Account'
import { BlastScreen } from './screens/Blast'
import { ClassesScreen } from './screens/Classes'
import { AddFoodScreen, FoodScreen } from './screens/Food'
import { EnergyScreen } from './screens/Energy'
import { CheckInScreen, GroupScreen, JoinScreen } from './screens/Group'
import { ProgressScreen, WeightsScreen } from './screens/Progress'
import { StartScreen } from './screens/Start'
import { TodayScreen } from './screens/Today'
import { ToolsScreen } from './screens/Tools'
import { ExerciseScreen, ExercisesScreen, HistoryScreen, LogScreen, PlanScreen, RoutineScreen, TrainScreen } from './screens/Train'
import { WorkoutScreen } from './screens/Workout'
import { DataScreen, HealthScreen, MusicScreen, TargetsScreen, YouScreen } from './screens/You'

const TABS: { to: string; label: string; icon: IconName; owns: string[] }[] = [
  { to: '/', label: 'Today', icon: 'today', owns: ['group', 'check-in', 'join'] },
  { to: '/train', label: 'Train', icon: 'train', owns: ['train', 'exercises', 'exercise', 'routine', 'plan', 'history', 'log', 'tools', 'blast'] },
  { to: '/food', label: 'Food', icon: 'food', owns: ['food', 'energy'] },
  { to: '/progress', label: 'Progress', icon: 'progress', owns: ['progress', 'weights'] },
  { to: '/you', label: 'You', icon: 'you', owns: ['you', 'targets', 'health', 'music', 'data', 'account', 'classes'] },
]

setSaveErrorHandler((e) => {
  console.error('Save failed', e)
  toast("That didn't save. Your phone may be low on space.")
})

function Resume() {
  const active = useStore((s) => s.active)!
  const now = useNow(true, 1000)
  const rest = useRest()
  return (
    <a className="resume" href="#/workout">
      <span className="grow clip" style={{ flex: 1 }}>{active.end ? 'Editing ' : ''}{active.name}</span>
      <span className="tnum">{rest ? `Rest ${clock(Math.ceil(rest.left))}` : active.end ? '' : clock((now - active.start) / 1000)}</span>
      <Icon name="up" />
    </a>
  )
}

export function App() {
  const route = useRoute()
  const theme = useStore((s) => s.settings.theme)
  const active = useStore((s) => s.active)
  const [name = '', id = ''] = route.parts

  useEffect(() => {
    const dark = window.matchMedia('(prefers-color-scheme: dark)')
    const apply = () => {
      const look = theme === 'system' ? (dark.matches ? 'dark' : 'light') : theme
      document.documentElement.dataset.theme = look
      document.querySelector('meta[name=theme-color]')?.setAttribute('content', look === 'dark' ? '#111215' : '#eceef1')
    }
    apply()
    dark.addEventListener('change', apply)
    return () => dark.removeEventListener('change', apply)
  }, [theme])

  useEffect(() => {
    // Braces matter: newer browsers return a promise here, and React would try to run it as a cleanup.
    window.scrollTo(0, 0)
  }, [route.path])

  useEffect(() => {
    const wake = () => {
      if (document.visibilityState !== 'visible') return
      syncHealth().catch((e) => console.warn('Health sync failed', e))
      autoBackup().catch((e) => console.warn('Backup failed', e))
    }
    wake()
    document.addEventListener('visibilitychange', wake)
    return () => document.removeEventListener('visibilitychange', wake)
  }, [])

  const screen = () => {
    switch (name) {
      case '': return <TodayScreen />
      case 'start': return <StartScreen />
      case 'train': return <TrainScreen />
      case 'workout': return <WorkoutScreen />
      case 'exercises': return <ExercisesScreen route={route} />
      case 'exercise': return <ExerciseScreen key={id} id={id} />
      case 'routine': return <RoutineScreen key={id} id={id} />
      case 'plan': return <PlanScreen />
      case 'blast': return <BlastScreen id={id} route={route} />
      case 'history': return <HistoryScreen />
      case 'log': return <LogScreen key={id} id={id} route={route} />
      case 'tools': return <ToolsScreen />
      case 'food': return id === 'add' ? <AddFoodScreen route={route} /> : <FoodScreen route={route} />
      case 'energy': return <EnergyScreen route={route} />
      case 'progress': return <ProgressScreen />
      case 'weights': return <WeightsScreen />
      case 'you': return <YouScreen />
      case 'targets': return <TargetsScreen />
      case 'health': return <HealthScreen />
      case 'music': return <MusicScreen />
      case 'data': return <DataScreen />
      case 'classes': return <ClassesScreen />
      case 'account': if (hasAccounts) return <AccountScreen />; break
      case 'group': if (hasAccounts) return <GroupScreen />; break
      case 'check-in': if (hasAccounts) return <CheckInScreen />; break
      case 'join': if (hasAccounts) return <JoinScreen route={route} />; break
    }
    return <TodayScreen />
  }
  const bare = name === 'workout' || name === 'start'
  return (
    <>
      <Safe key={route.path}>{screen()}</Safe>
      {!bare && (
        <div className="dock">
          {active && <Resume />}
          <nav className="tabs" aria-label="Main">
            {TABS.map((t) => (
              <a key={t.to} className="tab" href={`#${t.to}`} aria-current={t.owns.includes(name) || (t.to === '/' && !name) ? 'page' : undefined}><Icon name={t.icon} />{t.label}</a>
            ))}
          </nav>
        </div>
      )}
      <Toast />
    </>
  )
}
