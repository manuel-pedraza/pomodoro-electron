// The "clock that schedules": turns the task list into a timeline of real clock times,
// accounting for the phase in progress, the break pattern and the daily start time.

import { breakAfter, phaseMs, remaining } from './pomodoro'
import type { Schedule, Settings, Task, TimerState } from './types'

export interface PlanItem {
  taskId: string
  start: number
  end: number
  pomodoros: number
}

export interface Plan {
  items: PlanItem[]
  /** When the first planned focus session begins. */
  startsAt: number | null
  /** When the last planned focus session ends. */
  finishAt: number | null
  /** True when the plan waits for today's scheduled start time. */
  waitingForSchedule: boolean
}

export function parseHHMM(hhmm: string): { h: number; m: number } {
  const [h, m] = hhmm.split(':').map(Number)
  return { h: h ?? 0, m: m ?? 0 }
}

/** Epoch ms of today's scheduled start, or null if the schedule is off or not for today. */
export function scheduledStartToday(now: number, schedule: Schedule): number | null {
  if (!schedule.enabled) return null
  const d = new Date(now)
  if (!schedule.days.includes(d.getDay())) return null
  const { h, m } = parseHHMM(schedule.time)
  d.setHours(h, m, 0, 0)
  return d.getTime()
}

/** Remaining pomodoros for a task: what's left of the estimate, at least one while it is open. */
export function pomodorosLeft(t: Task): number {
  return t.completed ? 0 : Math.max(t.estimate - t.done, 1)
}

export function projectPlan(now: number, timer: TimerState, s: Settings, tasks: Task[]): Plan {
  const units: string[] = []
  for (const t of tasks) for (let i = 0; i < pomodorosLeft(t); i++) units.push(t.id)

  const scheduled = scheduledStartToday(now, s.schedule)
  const waitingForSchedule = timer.status === 'idle' && scheduled !== null && scheduled > now
  let t = waitingForSchedule ? scheduled! : now
  let cycle = timer.cycle

  // The phase in progress comes first. A break in progress delays everything;
  // a focus in progress is the first unit of work, already partly done.
  const left = remaining(timer, now)
  let firstFocusMs: number | null = null
  if (timer.phase === 'focus') firstFocusMs = left
  else t += left

  const items: PlanItem[] = []
  let startsAt: number | null = null
  let finishAt: number | null = null

  units.forEach((taskId, i) => {
    const dur = i === 0 && firstFocusMs !== null ? firstFocusMs : phaseMs('focus', s)
    const start = t
    t += dur
    finishAt = t
    startsAt ??= start
    cycle += 1

    const last = items[items.length - 1]
    if (last && last.taskId === taskId) {
      last.end = t
      last.pomodoros += 1
    } else {
      items.push({ taskId, start, end: t, pomodoros: 1 })
    }

    if (i < units.length - 1) {
      const br = breakAfter(cycle, s)
      t += phaseMs(br, s)
      if (br === 'longBreak') cycle = 0
    }
  })

  return { items, startsAt, finishAt, waitingForSchedule }
}
