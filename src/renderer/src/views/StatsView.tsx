import type { JSX } from 'react'
import { dateKey } from '../../../shared/pomodoro'
import type { History, Snapshot } from '../../../shared/types'
import { minutesLabel } from '../lib'

const DAY = 86_400_000

function lastDays(now: number, n: number): { key: string; label: string }[] {
  return Array.from({ length: n }, (_, i) => {
    const t = now - (n - 1 - i) * DAY
    return { key: dateKey(t), label: new Date(t).toLocaleDateString([], { weekday: 'short' }) }
  })
}

/** Consecutive days with at least one pomodoro, counting back from today (or yesterday if today is empty so far). */
export function streak(history: History, now: number): number {
  let n = 0
  let t = now
  if (!history[dateKey(t)]?.focusCount) t -= DAY
  while (history[dateKey(t)]?.focusCount) {
    n++
    t -= DAY
  }
  return n
}

export function StatsView({ snap, now }: { snap: Snapshot; now: number }): JSX.Element {
  const { history } = snap
  const days = lastDays(now, 7)
  const counts = days.map((d) => history[d.key]?.focusCount ?? 0)
  const max = Math.max(4, ...counts)
  const week = days.reduce((a, d) => a + (history[d.key]?.focusMinutes ?? 0), 0)
  const today = history[dateKey(now)]
  const total = Object.values(history).reduce((a, d) => a + d.focusCount, 0)

  return (
    <section className="stats">
      <div className="tiles">
        <Tile value={String(today?.focusCount ?? 0)} label="today" />
        <Tile value={minutesLabel(week * 60_000)} label="this week" />
        <Tile value={`${streak(history, now)} d`} label="streak" />
      </div>

      <div className="chart" role="img" aria-label="Pomodoros per day, last 7 days">
        {days.map((d, i) => (
          <div key={d.key} className={`bar-col ${i === days.length - 1 ? 'is-today' : ''}`}>
            <span className="bar-val">{counts[i] || ''}</span>
            <div className="bar" style={{ height: `${(counts[i]! / max) * 100}%` }} />
            <span className="bar-label">{d.label}</span>
          </div>
        ))}
      </div>

      <p className="muted center">{total} pomodoros all time</p>
    </section>
  )
}

function Tile({ value, label }: { value: string; label: string }): JSX.Element {
  return (
    <div className="tile">
      <div className="tile-value">{value}</div>
      <div className="tile-label">{label}</div>
    </div>
  )
}
