import type { JSX } from 'react'
import { activeTask, dateKey, remaining } from '../../../shared/pomodoro'
import type { AppInfo, Phase, Snapshot } from '../../../shared/types'
import { clock, dispatch, formatShortcut, mmss, PHASE_LABEL } from '../lib'

const PHASES: Phase[] = ['focus', 'shortBreak', 'longBreak']
const R = 92
const CIRC = 2 * Math.PI * R

interface Props {
  snap: Snapshot
  now: number
  info: AppInfo | null
  onOpenPlan: () => void
}

export function TimerView({ snap, now, info, onOpenPlan }: Props): JSX.Element {
  const { timer, settings, tasks, history } = snap
  const left = remaining(timer, now)
  const progress = timer.durationMs > 0 ? 1 - left / timer.durationMs : 0
  const task = activeTask(tasks)
  const today = history[dateKey(now)]
  const running = timer.status === 'running'

  let sub: string
  if (running) sub = `ends ${clock(now + left)}`
  else if (timer.status === 'paused') sub = 'paused'
  else sub = `ready · ends ${clock(now + left)} if started now`

  return (
    <section className="timer">
      <div className="phase-pills" role="radiogroup" aria-label="Phase" title={running ? 'Pause the timer to switch' : undefined}>
        {PHASES.map((p) => {
          const kept = timer.saved[p]
          return (
            <button
              key={p}
              role="radio"
              aria-checked={timer.phase === p}
              disabled={running && timer.phase !== p}
              className={`pill pill-${p}`}
              title={kept !== undefined ? `Paused at ${mmss(kept)}` : undefined}
              onClick={() => dispatch({ type: 'timer/setPhase', phase: p })}
            >
              {PHASE_LABEL[p]}
              {kept !== undefined && <span className="pill-kept">{mmss(kept)}</span>}
            </button>
          )
        })}
      </div>

      <div className="ring-wrap">
        <svg className="ring" viewBox="0 0 220 220" aria-hidden>
          <circle className="ring-track" cx="110" cy="110" r={R} />
          <circle
            className="ring-fill"
            cx="110"
            cy="110"
            r={R}
            strokeDasharray={CIRC}
            strokeDashoffset={CIRC * (1 - progress)}
            transform="rotate(-90 110 110)"
          />
        </svg>
        <div className="ring-center">
          <div className="time" aria-live="off">
            {mmss(left)}
          </div>
          <div className="sub">{sub}</div>
        </div>
      </div>

      <div className="controls">
        <button className="ghost" onClick={() => dispatch({ type: 'timer/reset' })} title="Reset this phase">
          Reset
        </button>
        <button className="primary" onClick={() => dispatch({ type: 'timer/toggle' })}>
          {running ? 'Pause' : timer.status === 'paused' ? 'Resume' : 'Start'}
        </button>
        <button className="ghost" onClick={() => dispatch({ type: 'timer/skip' })} title="Skip to the next phase">
          Skip
        </button>
      </div>

      <div className="cycle" title={`Long break after ${settings.longBreakEvery} focus sessions`}>
        {Array.from({ length: settings.longBreakEvery }, (_, i) => (
          <span key={i} className={`cycle-dot ${i < timer.cycle ? 'on' : ''}`} />
        ))}
      </div>

      <button className="current-task" onClick={onOpenPlan}>
        {task ? (
          <>
            <span className="label">Working on</span>
            <span className="title">{task.title}</span>
            <span className="count">
              {task.done}/{task.estimate} 🍅
            </span>
          </>
        ) : (
          <span className="label">No task yet. Plan your day →</span>
        )}
      </button>

      <footer className="today">
        <span>
          Today: <strong>{today?.focusCount ?? 0}</strong> 🍅 · {today?.focusMinutes ?? 0} min focused
        </span>
        {info && (
          <span className="hint">
            {formatShortcut(info.shortcuts.toggleTimer, info.platform)} start/pause from anywhere
          </span>
        )}
      </footer>
    </section>
  )
}
