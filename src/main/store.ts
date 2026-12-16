import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'
import { DEFAULT_SETTINGS, idleTimer, pause, sanitizeSettings, sanitizeTasks } from '../shared/pomodoro'
import type { History, Phase, Settings, Task, TimerState } from '../shared/types'

export interface PersistedData {
  version: 1
  settings: Settings
  tasks: Task[]
  history: History
  timer: TimerState
  /** Date key of the last scheduled auto-start, so it fires once a day. */
  lastAutoStart: string | null
}

export function defaultData(): PersistedData {
  return {
    version: 1,
    settings: DEFAULT_SETTINGS,
    tasks: [],
    history: {},
    timer: idleTimer('focus', DEFAULT_SETTINGS),
    lastAutoStart: null
  }
}

function sanitizeHistory(v: unknown): History {
  if (typeof v !== 'object' || v === null) return {}
  const out: History = {}
  for (const [k, d] of Object.entries(v as Record<string, unknown>)) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(k) || typeof d !== 'object' || d === null) continue
    const { focusCount, focusMinutes } = d as Record<string, unknown>
    if (typeof focusCount === 'number' && typeof focusMinutes === 'number') out[k] = { focusCount, focusMinutes }
  }
  return out
}

function sanitizeTimer(v: unknown, s: Settings, now: number): TimerState {
  const t = v as Partial<TimerState> | null
  const phases = ['focus', 'shortBreak', 'longBreak']
  if (!t || typeof t !== 'object' || !phases.includes(t.phase as string)) return idleTimer('focus', s)
  const saved: TimerState['saved'] = {}
  if (t.saved && typeof t.saved === 'object') {
    for (const p of phases as Phase[]) {
      const ms = (t.saved as Record<string, unknown>)[p]
      if (p !== t.phase && typeof ms === 'number' && ms > 0) saved[p] = ms
    }
  }
  const base = idleTimer(t.phase!, s, typeof t.cycle === 'number' ? t.cycle : 0, saved)
  if (t.status === 'running' && typeof t.endsAt === 'number') {
    // App was quit mid-phase: come back paused with the time that was left.
    // If the phase would have ended while the app was closed, start that phase over (uncredited).
    if (t.endsAt <= now) return base
    return pause({ ...base, status: 'running', endsAt: t.endsAt, durationMs: t.durationMs ?? base.durationMs }, now)
  }
  if (t.status === 'paused' && typeof t.remainingMs === 'number') {
    return { ...base, status: 'paused', remainingMs: t.remainingMs, durationMs: t.durationMs ?? base.durationMs }
  }
  return base
}

/** Reads the data file. Missing or corrupt files fall back to defaults instead of crashing. */
export function loadData(file: string, now = Date.now()): PersistedData {
  try {
    const raw = JSON.parse(readFileSync(file, 'utf8')) as Record<string, unknown>
    const settings = sanitizeSettings(raw.settings)
    return {
      version: 1,
      settings,
      tasks: sanitizeTasks(raw.tasks),
      history: sanitizeHistory(raw.history),
      timer: sanitizeTimer(raw.timer, settings, now),
      lastAutoStart: typeof raw.lastAutoStart === 'string' ? raw.lastAutoStart : null
    }
  } catch {
    return defaultData()
  }
}

/** Debounced, atomic (write temp + rename) saver. Call flush() before quitting. */
export function createSaver(file: string, delayMs = 300): { save: (d: PersistedData) => void; flush: () => void } {
  let pending: PersistedData | null = null
  let timer: ReturnType<typeof setTimeout> | null = null

  const flush = (): void => {
    if (timer) clearTimeout(timer)
    timer = null
    if (!pending) return
    mkdirSync(dirname(file), { recursive: true })
    const tmp = `${file}.tmp`
    writeFileSync(tmp, JSON.stringify(pending, null, 2), 'utf8')
    renameSync(tmp, file)
    pending = null
  }

  return {
    save: (d) => {
      pending = d
      if (!timer) timer = setTimeout(flush, delayMs)
    },
    flush
  }
}
