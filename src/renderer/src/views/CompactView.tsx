import type { JSX } from 'react'
import { activeTask, remaining } from '../../../shared/pomodoro'
import type { Snapshot } from '../../../shared/types'
import { dispatch, mmss, PHASE_LABEL } from '../lib'

// A thin always-on-top strip: phase, countdown, current task, play/pause.
export function CompactView({ snap, now }: { snap: Snapshot; now: number }): JSX.Element {
  const { timer, tasks } = snap
  const left = remaining(timer, now)
  const progress = timer.durationMs > 0 ? 1 - left / timer.durationMs : 0
  const task = timer.phase === 'focus' ? activeTask(tasks) : undefined

  return (
    <div className="strip">
      <div className="strip-progress" style={{ width: `${progress * 100}%` }} />
      <span className="dot" />
      <div className="strip-text">
        <span className="strip-time">{mmss(left)}</span>
        <span className="strip-label">{task ? task.title : PHASE_LABEL[timer.phase]}</span>
      </div>
      <button className="icon" title={timer.status === 'running' ? 'Pause' : 'Start'} onClick={() => dispatch({ type: 'timer/toggle' })}>
        {timer.status === 'running' ? '❚❚' : '▶'}
      </button>
      <button className="icon" title="Expand" onClick={() => dispatch({ type: 'window/compact', on: false })}>
        ⤢
      </button>
    </div>
  )
}
