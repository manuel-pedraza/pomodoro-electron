// Types shared by main, preload and renderer. The main process owns all state;
// the renderer only displays snapshots and sends actions.

export type Phase = 'focus' | 'shortBreak' | 'longBreak'
export type TimerStatus = 'idle' | 'running' | 'paused'

export interface TimerState {
  phase: Phase
  status: TimerStatus
  /** Epoch ms when the running phase ends. Only set while running. */
  endsAt: number | null
  /** Time left while idle or paused. */
  remainingMs: number
  /** Full length of the current phase. */
  durationMs: number
  /** Focus sessions finished since the last long break. */
  cycle: number
  /** Time left in phases that were paused and switched away from, restored when you switch back. */
  saved: Partial<Record<Phase, number>>
}

export interface Schedule {
  enabled: boolean
  /** Local start time, "HH:MM". */
  time: string
  /** Days it applies to, 0 = Sunday ... 6 = Saturday. */
  days: number[]
}

export interface Settings {
  focusMin: number
  shortBreakMin: number
  longBreakMin: number
  longBreakEvery: number
  autoStartBreaks: boolean
  autoStartFocus: boolean
  alwaysOnTop: boolean
  sound: boolean
  schedule: Schedule
}

export interface Task {
  id: string
  title: string
  /** Planned pomodoros. */
  estimate: number
  /** Pomodoros actually finished on this task. */
  done: number
  completed: boolean
}

export interface DayStats {
  focusCount: number
  focusMinutes: number
}

/** Keyed by local date, "YYYY-MM-DD". */
export type History = Record<string, DayStats>

export interface Snapshot {
  timer: TimerState
  settings: Settings
  tasks: Task[]
  history: History
  compact: boolean
}

export type TaskPatch = Partial<Pick<Task, 'title' | 'estimate' | 'completed'>>
export type SettingsPatch = Partial<Omit<Settings, 'schedule'>> & { schedule?: Partial<Schedule> }

export type Action =
  | { type: 'timer/toggle' }
  | { type: 'timer/reset' }
  | { type: 'timer/skip' }
  | { type: 'timer/setPhase'; phase: Phase }
  | { type: 'task/add'; title: string; estimate: number }
  | { type: 'task/update'; id: string; patch: TaskPatch }
  | { type: 'task/remove'; id: string }
  | { type: 'task/move'; id: string; dir: -1 | 1 }
  | { type: 'task/clearCompleted' }
  | { type: 'settings/update'; patch: SettingsPatch }
  | { type: 'window/compact'; on: boolean }
  | { type: 'window/hide' }
  | { type: 'app/quit' }

export interface PhaseEndedEvent {
  finished: Phase
  next: Phase
  autoStarted: boolean
}

export type ShortcutName = 'toggleTimer' | 'skip' | 'toggleWindow'

export interface AppInfo {
  platform: string
  version: string
  shortcuts: Record<ShortcutName, string>
}

export interface PomoApi {
  info: () => Promise<AppInfo>
  getSnapshot: () => Promise<Snapshot>
  dispatch: (action: Action) => Promise<void>
  onSnapshot: (cb: (s: Snapshot) => void) => () => void
  onPhaseEnded: (cb: (e: PhaseEndedEvent) => void) => () => void
}

export const IPC = {
  info: 'app:info',
  snapshot: 'state:get',
  dispatch: 'state:dispatch',
  // main -> renderer
  snapshotChanged: 'state:changed',
  phaseEnded: 'timer:phase-ended'
} as const
