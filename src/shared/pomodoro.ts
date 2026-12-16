// Pure timer logic: no Electron, no clocks of its own (callers pass `now`).
// That keeps it deterministic and unit-testable with bun test.

import type { Phase, Settings, Task, TimerState } from './types'

export const DEFAULT_SETTINGS: Settings = {
  focusMin: 25,
  shortBreakMin: 5,
  longBreakMin: 15,
  longBreakEvery: 4,
  autoStartBreaks: true,
  autoStartFocus: false,
  alwaysOnTop: true,
  sound: true,
  schedule: { enabled: false, time: '09:00', days: [1, 2, 3, 4, 5] }
}

const MIN = 60_000

export function phaseMs(phase: Phase, s: Settings): number {
  if (phase === 'focus') return s.focusMin * MIN
  if (phase === 'shortBreak') return s.shortBreakMin * MIN
  return s.longBreakMin * MIN
}

export function idleTimer(phase: Phase, s: Settings, cycle = 0, saved: TimerState['saved'] = {}): TimerState {
  const d = phaseMs(phase, s)
  return { phase, status: 'idle', endsAt: null, remainingMs: d, durationMs: d, cycle, saved }
}

/** `saved` without one phase's entry. */
export function forget(saved: TimerState['saved'], phase: Phase): TimerState['saved'] {
  const { [phase]: _dropped, ...rest } = saved
  return rest
}

/**
 * Opens a phase: paused at its saved time if it was left part-way, otherwise fresh.
 * A saved time that no longer fits (the duration was shortened in settings) starts fresh.
 */
export function openPhase(phase: Phase, s: Settings, cycle: number, saved: TimerState['saved']): TimerState {
  const base = idleTimer(phase, s, cycle, forget(saved, phase))
  const left = saved[phase]
  if (left === undefined || left <= 0 || left >= base.durationMs) return base
  return { ...base, status: 'paused', remainingMs: left }
}

/**
 * Switches phase from the pills. Not allowed while running: pause first.
 * A paused phase keeps its time, so switching away and back changes nothing.
 */
export function switchPhase(t: TimerState, phase: Phase, s: Settings): TimerState {
  if (t.status === 'running' || phase === t.phase) return t
  const saved = t.status === 'paused' ? { ...t.saved, [t.phase]: t.remainingMs } : forget(t.saved, t.phase)
  return openPhase(phase, s, t.cycle, saved)
}

export function remaining(t: TimerState, now: number): number {
  if (t.status === 'running' && t.endsAt !== null) return Math.max(0, t.endsAt - now)
  return t.remainingMs
}

export function start(t: TimerState, now: number): TimerState {
  if (t.status === 'running') return t
  return { ...t, status: 'running', endsAt: now + t.remainingMs }
}

export function pause(t: TimerState, now: number): TimerState {
  if (t.status !== 'running') return t
  return { ...t, status: 'paused', endsAt: null, remainingMs: remaining(t, now) }
}

export function toggle(t: TimerState, now: number): TimerState {
  return t.status === 'running' ? pause(t, now) : start(t, now)
}

/** Which break follows a focus session, given focus sessions done since the last long break. */
export function breakAfter(cycle: number, s: Settings): Phase {
  return cycle > 0 && cycle % s.longBreakEvery === 0 ? 'longBreak' : 'shortBreak'
}

export interface Advance {
  timer: TimerState
  finished: Phase
  next: Phase
  /** True when a focus session was completed (not skipped) and should be credited. */
  credited: boolean
  autoStarted: boolean
}

/**
 * Moves to the next phase. `completed` = the clock ran out (credits focus, honours auto-start);
 * false = the user skipped (no credit, never auto-starts).
 */
export function advance(t: TimerState, s: Settings, now: number, completed: boolean): Advance {
  const finished = t.phase
  let cycle = t.cycle
  let next: Phase
  if (finished === 'focus') {
    if (completed) cycle += 1
    next = breakAfter(cycle, s)
  } else {
    if (finished === 'longBreak') cycle = 0
    next = 'focus'
  }
  const auto = completed && (next === 'focus' ? s.autoStartFocus : s.autoStartBreaks)
  // The finished phase is done, so drop anything saved for it; the next phase resumes where it was left.
  let timer = openPhase(next, s, cycle, forget(t.saved, finished))
  if (auto) timer = start(timer, now)
  return { timer, finished, next, credited: completed && finished === 'focus', autoStarted: auto }
}

/** The task a focus session counts toward: the first open task in the list. */
export function activeTask(tasks: Task[]): Task | undefined {
  return tasks.find((t) => !t.completed)
}

/** Local calendar date, "YYYY-MM-DD". */
export function dateKey(epoch: number): string {
  const d = new Date(epoch)
  const p = (n: number): string => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`
}

// ---------- input sanitising (everything from the renderer or disk passes through here) ----------

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)
const int = (v: unknown, min: number, max: number, d: number): number =>
  typeof v === 'number' && Number.isFinite(v) ? Math.min(max, Math.max(min, Math.round(v))) : d
const bool = (v: unknown, d: boolean): boolean => (typeof v === 'boolean' ? v : d)
const HHMM = /^([01]\d|2[0-3]):[0-5]\d$/

export function sanitizeSettings(input: unknown, base: Settings = DEFAULT_SETTINGS): Settings {
  const o = isObj(input) ? input : {}
  const sc = isObj(o.schedule) ? o.schedule : {}
  const days = Array.isArray(sc.days)
    ? [...new Set(sc.days.filter((d): d is number => Number.isInteger(d) && d >= 0 && d <= 6))].sort()
    : base.schedule.days
  return {
    focusMin: int(o.focusMin, 1, 180, base.focusMin),
    shortBreakMin: int(o.shortBreakMin, 1, 60, base.shortBreakMin),
    longBreakMin: int(o.longBreakMin, 1, 120, base.longBreakMin),
    longBreakEvery: int(o.longBreakEvery, 2, 12, base.longBreakEvery),
    autoStartBreaks: bool(o.autoStartBreaks, base.autoStartBreaks),
    autoStartFocus: bool(o.autoStartFocus, base.autoStartFocus),
    alwaysOnTop: bool(o.alwaysOnTop, base.alwaysOnTop),
    sound: bool(o.sound, base.sound),
    schedule: {
      enabled: bool(sc.enabled, base.schedule.enabled),
      time: typeof sc.time === 'string' && HHMM.test(sc.time) ? sc.time : base.schedule.time,
      days
    }
  }
}

export function sanitizeTitle(v: unknown): string | null {
  if (typeof v !== 'string') return null
  const t = v.trim().slice(0, 200)
  return t.length > 0 ? t : null
}

export const sanitizeEstimate = (v: unknown, d = 1): number => int(v, 1, 20, d)

export function sanitizeTasks(input: unknown): Task[] {
  if (!Array.isArray(input)) return []
  const out: Task[] = []
  for (const x of input) {
    if (!isObj(x) || typeof x.id !== 'string') continue
    const title = sanitizeTitle(x.title)
    if (!title) continue
    out.push({
      id: x.id,
      title,
      estimate: sanitizeEstimate(x.estimate),
      done: int(x.done, 0, 999, 0),
      completed: bool(x.completed, false)
    })
  }
  return out
}
