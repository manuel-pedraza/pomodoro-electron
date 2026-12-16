import { useEffect, useState } from 'react'
import type { Action, AppInfo, Phase, Snapshot } from '../../shared/types'

export const dispatch = (a: Action): void => void window.ripe.dispatch(a)

export const PHASE_LABEL: Record<Phase, string> = {
  focus: 'Focus',
  shortBreak: 'Short break',
  longBreak: 'Long break'
}

export function mmss(ms: number): string {
  const total = Math.ceil(ms / 1000)
  return `${String(Math.floor(total / 60)).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`
}

export function clock(epoch: number): string {
  return new Date(epoch).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })
}

export function minutesLabel(ms: number): string {
  const m = Math.round(ms / 60_000)
  if (m < 60) return `${m} min`
  return `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, '0')} min`
}

/** Re-renders every `ms` so countdowns and clocks stay live. */
export function useNow(ms = 250): number {
  const [now, setNow] = useState(Date.now)
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), ms)
    return () => clearInterval(id)
  }, [ms])
  return now
}

/** Subscribes to the state that lives in the main process. */
export function useSnapshot(): Snapshot | null {
  const [s, setS] = useState<Snapshot | null>(null)
  useEffect(() => {
    void window.ripe.getSnapshot().then(setS)
    return window.ripe.onSnapshot(setS)
  }, [])
  return s
}

export function useInfo(): AppInfo | null {
  const [info, setInfo] = useState<AppInfo | null>(null)
  useEffect(() => {
    void window.ripe.info().then(setInfo)
  }, [])
  return info
}

export function formatShortcut(accel: string, platform: string): string {
  const mac = platform === 'darwin'
  const map: Record<string, string> = mac
    ? { CommandOrControl: '⌘', Alt: '⌥', Shift: '⇧' }
    : { CommandOrControl: 'Ctrl', Alt: 'Alt', Shift: 'Shift' }
  return accel
    .split('+')
    .map((k) => map[k] ?? k)
    .join(mac ? '' : '+')
}

let audio: AudioContext | null = null
/** A short two-note chime, synthesised so there's no audio file to ship. */
export function chime(kind: 'toBreak' | 'toFocus'): void {
  audio ??= new AudioContext()
  const notes = kind === 'toBreak' ? [784, 1047] : [1047, 784]
  notes.forEach((f, i) => {
    const t = audio!.currentTime + i * 0.22
    const osc = audio!.createOscillator()
    const gain = audio!.createGain()
    osc.type = 'sine'
    osc.frequency.value = f
    gain.gain.setValueAtTime(0.0001, t)
    gain.gain.exponentialRampToValueAtTime(0.25, t + 0.02)
    gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.6)
    osc.connect(gain).connect(audio!.destination)
    osc.start(t)
    osc.stop(t + 0.65)
  })
}
