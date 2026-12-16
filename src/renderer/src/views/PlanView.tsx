import { useMemo, useState, type FormEvent, type JSX, type ReactNode } from 'react'
import { projectPlan, type PlanItem } from '../../../shared/schedule'
import type { Snapshot, Task } from '../../../shared/types'
import { clock, dispatch, minutesLabel } from '../lib'

const DAY_SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']

export function PlanView({ snap, now }: { snap: Snapshot; now: number }): JSX.Element {
  const { tasks, settings, timer } = snap
  const [title, setTitle] = useState('')
  const [estimate, setEstimate] = useState(1)

  // Recompute at most once per second; the plan shifts as the clock moves.
  const second = Math.floor(now / 1000)
  const plan = useMemo(() => projectPlan(second * 1000, timer, settings, tasks), [second, timer, settings, tasks])
  const byTask = useMemo(() => new Map<string, PlanItem>(plan.items.map((i) => [i.taskId, i])), [plan])

  const add = (e: FormEvent): void => {
    e.preventDefault()
    if (!title.trim()) return
    dispatch({ type: 'task/add', title, estimate })
    setTitle('')
    setEstimate(1)
  }

  const open = tasks.filter((t) => !t.completed).length
  const completed = tasks.length - open
  const sched = settings.schedule

  return (
    <section className="plan">
      <div className="plan-head">
        <div>
          <div className="plan-title">Today's plan</div>
          <div className="muted">
            {sched.enabled
              ? `Day starts ${sched.time} · ${sched.days.map((d) => DAY_SHORT[d]).join(' ')}`
              : 'Times are projected from now'}
          </div>
        </div>
        {plan.finishAt !== null && (
          <div className="finish">
            <div className="muted">Done by</div>
            <div className="finish-time">{clock(plan.finishAt)}</div>
          </div>
        )}
      </div>

      {plan.waitingForSchedule && plan.startsAt !== null && (
        <div className="banner">Starts automatically at {clock(plan.startsAt)}</div>
      )}

      <form className="add" onSubmit={add}>
        <input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Add a task…" maxLength={200} />
        <Stepper value={estimate} onChange={setEstimate} label="Pomodoros" />
        <button className="primary" type="submit" disabled={!title.trim()}>
          Add
        </button>
      </form>

      <ol className="tasks">
        {tasks.map((t, i) => (
          <TaskRow key={t.id} task={t} item={byTask.get(t.id)} first={i === 0} last={i === tasks.length - 1} active={t.id === tasks.find((x) => !x.completed)?.id} />
        ))}
      </ol>

      {tasks.length === 0 && (
        <p className="empty">
          Add what you want to get done today and how many {settings.focusMin}-minute pomodoros each takes. Ripe lays them out on the clock,
          breaks included.
        </p>
      )}

      <footer className="plan-foot">
        {plan.startsAt !== null && plan.finishAt !== null && (
          <span className="muted">
            {open} task{open === 1 ? '' : 's'} · {minutesLabel(plan.finishAt - plan.startsAt)} incl. breaks
          </span>
        )}
        <div className="spacer" />
        {completed > 0 && (
          <button className="ghost" onClick={() => dispatch({ type: 'task/clearCompleted' })}>
            Clear {completed} done
          </button>
        )}
      </footer>
    </section>
  )
}

interface RowProps {
  task: Task
  item: PlanItem | undefined
  first: boolean
  last: boolean
  active: boolean
}

function TaskRow({ task, item, first, last, active }: RowProps): JSX.Element {
  const [draft, setDraft] = useState<string | null>(null)
  const commit = (): void => {
    if (draft !== null && draft.trim() && draft !== task.title) {
      dispatch({ type: 'task/update', id: task.id, patch: { title: draft } })
    }
    setDraft(null)
  }

  return (
    <li className={`task ${task.completed ? 'done' : ''} ${active ? 'active' : ''}`}>
      <input
        type="checkbox"
        checked={task.completed}
        aria-label="Completed"
        onChange={(e) => dispatch({ type: 'task/update', id: task.id, patch: { completed: e.target.checked } })}
      />
      <input
        className="task-title"
        value={draft ?? task.title}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.key === 'Enter') e.currentTarget.blur()
          if (e.key === 'Escape') setDraft(null)
        }}
      />
      <div className="task-meta">
        <Stepper
          value={task.estimate}
          onChange={(n) => dispatch({ type: 'task/update', id: task.id, patch: { estimate: n } })}
          label="Estimate"
        >
          <span className={task.done >= task.estimate ? 'over' : ''}>
            {task.done}/{task.estimate} 🍅
          </span>
        </Stepper>
        {item && (
          <span className="when">
            {clock(item.start)} – {clock(item.end)}
          </span>
        )}
      </div>
      <div className="task-actions">
        <button className="icon" disabled={first} title="Move up" onClick={() => dispatch({ type: 'task/move', id: task.id, dir: -1 })}>
          ↑
        </button>
        <button className="icon" disabled={last} title="Move down" onClick={() => dispatch({ type: 'task/move', id: task.id, dir: 1 })}>
          ↓
        </button>
        <button className="icon danger" title="Delete" onClick={() => dispatch({ type: 'task/remove', id: task.id })}>
          ×
        </button>
      </div>
    </li>
  )
}

interface StepperProps {
  value: number
  onChange: (n: number) => void
  label: string
  children?: ReactNode
}

function Stepper({ value, onChange, label, children }: StepperProps): JSX.Element {
  return (
    <div className="stepper" aria-label={label}>
      <button type="button" className="icon" disabled={value <= 1} onClick={() => onChange(value - 1)}>
        −
      </button>
      {children ?? <span>{value}</span>}
      <button type="button" className="icon" disabled={value >= 20} onClick={() => onChange(value + 1)}>
        +
      </button>
    </div>
  )
}
