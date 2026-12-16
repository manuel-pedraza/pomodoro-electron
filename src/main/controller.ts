// Owns the app state in the main process. The timer keeps running when the window is
// hidden or closed, and the tray, taskbar and notifications all read from here.

import { randomUUID } from 'node:crypto'
import {
  activeTask,
  advance,
  dateKey,
  forget,
  idleTimer,
  remaining,
  sanitizeEstimate,
  sanitizeSettings,
  sanitizeTitle,
  start,
  switchPhase,
  toggle
} from '../shared/pomodoro'
import { scheduledStartToday } from '../shared/schedule'
import type { Action, Phase, PhaseEndedEvent, Snapshot, TaskPatch } from '../shared/types'
import type { PersistedData } from './store'

export interface ControllerHooks {
  save: (d: PersistedData) => void
  changed: (s: Snapshot) => void
  phaseEnded: (e: PhaseEndedEvent, s: Snapshot) => void
  scheduledStart: () => void
  now?: () => number
}

const PHASES: Phase[] = ['focus', 'shortBreak', 'longBreak']

export class Controller {
  compact = false
  private readonly now: () => number

  constructor(
    private data: PersistedData,
    private readonly hooks: ControllerHooks
  ) {
    this.now = hooks.now ?? Date.now
  }

  snapshot(): Snapshot {
    const { timer, settings, tasks, history } = this.data
    return { timer, settings, tasks, history, compact: this.compact }
  }

  get timer(): PersistedData['timer'] {
    return this.data.timer
  }

  /** Called about once a second: finishes phases that ran out and fires the daily schedule. */
  tick(): void {
    const now = this.now()
    const { timer, settings } = this.data

    if (timer.status === 'running' && remaining(timer, now) === 0) {
      this.finishPhase(true)
      return
    }

    const at = scheduledStartToday(now, settings.schedule)
    const today = dateKey(now)
    if (at !== null && now >= at && now - at < 60_000 && this.data.lastAutoStart !== today && timer.status === 'idle') {
      this.data.lastAutoStart = today
      this.data.timer = start(idleTimer('focus', settings, timer.cycle, forget(timer.saved, 'focus')), now)
      this.commit()
      this.hooks.scheduledStart()
    }
  }

  /** Applies an action from the renderer. The payload is untrusted: validate everything. */
  dispatch(raw: unknown): void {
    if (typeof raw !== 'object' || raw === null) return
    const a = raw as Action
    const now = this.now()
    const d = this.data

    switch (a.type) {
      case 'timer/toggle':
        d.timer = toggle(d.timer, now)
        break
      case 'timer/reset':
        d.timer = idleTimer(d.timer.phase, d.settings, d.timer.cycle, d.timer.saved)
        break
      case 'timer/skip':
        this.finishPhase(false)
        return
      case 'timer/setPhase':
        // switchPhase refuses while running and keeps a paused phase's time for later.
        if (!PHASES.includes(a.phase) || d.timer.status === 'running') return
        d.timer = switchPhase(d.timer, a.phase, d.settings)
        break
      case 'task/add': {
        const title = sanitizeTitle(a.title)
        if (!title) return
        d.tasks = [...d.tasks, { id: randomUUID(), title, estimate: sanitizeEstimate(a.estimate), done: 0, completed: false }]
        break
      }
      case 'task/update':
        d.tasks = d.tasks.map((t) => (t.id === a.id ? { ...t, ...this.cleanTaskPatch(a.patch, t) } : t))
        break
      case 'task/remove':
        d.tasks = d.tasks.filter((t) => t.id !== a.id)
        break
      case 'task/move': {
        const i = d.tasks.findIndex((t) => t.id === a.id)
        const j = i + (a.dir === -1 ? -1 : 1)
        if (i < 0 || j < 0 || j >= d.tasks.length) return
        const next = [...d.tasks]
        ;[next[i], next[j]] = [next[j]!, next[i]!]
        d.tasks = next
        break
      }
      case 'task/clearCompleted':
        d.tasks = d.tasks.filter((t) => !t.completed)
        break
      case 'settings/update': {
        if (typeof a.patch !== 'object' || a.patch === null) return
        const before = d.settings
        d.settings = sanitizeSettings(
          { ...before, ...a.patch, schedule: { ...before.schedule, ...(a.patch.schedule ?? {}) } },
          before
        )
        // New durations apply right away to a phase that hasn't started.
        if (d.timer.status === 'idle') d.timer = idleTimer(d.timer.phase, d.settings, d.timer.cycle, d.timer.saved)
        break
      }
      default:
        return // window/* and app/* are handled by the window layer
    }
    this.commit()
  }

  private cleanTaskPatch(p: TaskPatch, cur: { title: string; estimate: number; completed: boolean }): TaskPatch {
    if (typeof p !== 'object' || p === null) return {}
    return {
      title: p.title === undefined ? cur.title : (sanitizeTitle(p.title) ?? cur.title),
      estimate: p.estimate === undefined ? cur.estimate : sanitizeEstimate(p.estimate, cur.estimate),
      completed: typeof p.completed === 'boolean' ? p.completed : cur.completed
    }
  }

  private finishPhase(completed: boolean): void {
    const now = this.now()
    const d = this.data
    const focusMs = d.timer.durationMs
    const r = advance(d.timer, d.settings, now, completed)
    d.timer = r.timer

    if (r.credited) {
      const key = dateKey(now)
      const day = d.history[key] ?? { focusCount: 0, focusMinutes: 0 }
      d.history = { ...d.history, [key]: { focusCount: day.focusCount + 1, focusMinutes: day.focusMinutes + Math.round(focusMs / 60_000) } }
      const task = activeTask(d.tasks)
      if (task) d.tasks = d.tasks.map((t) => (t.id === task.id ? { ...t, done: t.done + 1 } : t))
    }

    this.commit()
    if (completed) this.hooks.phaseEnded({ finished: r.finished, next: r.next, autoStarted: r.autoStarted }, this.snapshot())
  }

  /** Persist + notify after every state change. */
  commit(): void {
    this.hooks.save(this.data)
    this.hooks.changed(this.snapshot())
  }
}
