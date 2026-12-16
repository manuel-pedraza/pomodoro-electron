import { useEffect, useRef, useState, type JSX } from 'react'
import { chime, clock, dispatch, useInfo, useNow, useSnapshot } from './lib'
import { CompactView } from './views/CompactView'
import { PlanView } from './views/PlanView'
import { SettingsView } from './views/SettingsView'
import { StatsView } from './views/StatsView'
import { TimerView } from './views/TimerView'

type Tab = 'timer' | 'plan' | 'stats' | 'settings'
const TABS: { id: Tab; label: string }[] = [
  { id: 'timer', label: 'Timer' },
  { id: 'plan', label: 'Plan' },
  { id: 'stats', label: 'Stats' },
  { id: 'settings', label: 'Settings' }
]

export function App(): JSX.Element {
  const snap = useSnapshot()
  const info = useInfo()
  const now = useNow(250)
  const [tab, setTab] = useState<Tab>('timer')

  const sound = useRef(true)
  sound.current = snap?.settings.sound ?? true
  useEffect(
    () =>
      window.ripe.onPhaseEnded((e) => {
        if (sound.current) chime(e.next === 'focus' ? 'toFocus' : 'toBreak')
      }),
    []
  )

  if (!snap) return <div className="loading" />

  const phaseClass = `phase-${snap.timer.phase}`

  if (snap.compact) {
    return (
      <div className={`app compact ${phaseClass}`}>
        <CompactView snap={snap} now={now} />
      </div>
    )
  }

  return (
    <div className={`app ${phaseClass}`}>
      <header className="titlebar">
        <span className="brand">
          <span className="dot" /> Ripe
        </span>
        <span className="now">{clock(now)}</span>
        <div className="spacer" />
        <button className="icon" title="Compact mode" onClick={() => dispatch({ type: 'window/compact', on: true })}>
          ▭
        </button>
        <button className="icon" title="Hide to tray" onClick={() => dispatch({ type: 'window/hide' })}>
          –
        </button>
      </header>

      <nav className="tabs" role="tablist">
        {TABS.map((t) => (
          <button key={t.id} role="tab" aria-selected={tab === t.id} onClick={() => setTab(t.id)}>
            {t.label}
          </button>
        ))}
      </nav>

      <main className="content">
        {tab === 'timer' && <TimerView snap={snap} now={now} info={info} onOpenPlan={() => setTab('plan')} />}
        {tab === 'plan' && <PlanView snap={snap} now={now} />}
        {tab === 'stats' && <StatsView snap={snap} now={now} />}
        {tab === 'settings' && <SettingsView snap={snap} info={info} />}
      </main>
    </div>
  )
}
