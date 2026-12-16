import { useState, type JSX } from 'react'
import type { AppInfo, Settings, SettingsPatch, Snapshot } from '../../../shared/types'
import { dispatch, formatShortcut } from '../lib'

const DAYS = ['S', 'M', 'T', 'W', 'T', 'F', 'S']
const update = (patch: SettingsPatch): void => dispatch({ type: 'settings/update', patch })

type NumKey = 'focusMin' | 'shortBreakMin' | 'longBreakMin' | 'longBreakEvery'
type BoolKey = 'autoStartBreaks' | 'autoStartFocus' | 'alwaysOnTop' | 'sound'

export function SettingsView({ snap, info }: { snap: Snapshot; info: AppInfo | null }): JSX.Element {
  const s = snap.settings
  const toggleDay = (d: number): void => {
    const days = s.schedule.days.includes(d) ? s.schedule.days.filter((x) => x !== d) : [...s.schedule.days, d]
    update({ schedule: { days } })
  }

  return (
    <section className="settings">
      <h3>Timer</h3>
      <Num s={s} k="focusMin" label="Focus" unit="min" min={1} max={180} />
      <Num s={s} k="shortBreakMin" label="Short break" unit="min" min={1} max={60} />
      <Num s={s} k="longBreakMin" label="Long break" unit="min" min={1} max={120} />
      <Num s={s} k="longBreakEvery" label="Long break every" unit="sessions" min={2} max={12} />
      <Bool s={s} k="autoStartBreaks" label="Start breaks automatically" />
      <Bool s={s} k="autoStartFocus" label="Start focus automatically after a break" />

      <h3>Daily schedule</h3>
      <label className="row">
        <span>Start my day automatically</span>
        <input type="checkbox" checked={s.schedule.enabled} onChange={(e) => update({ schedule: { enabled: e.target.checked } })} />
      </label>
      <label className="row">
        <span>At</span>
        <input
          type="time"
          value={s.schedule.time}
          disabled={!s.schedule.enabled}
          onChange={(e) => e.target.value && update({ schedule: { time: e.target.value } })}
        />
      </label>
      <div className="row">
        <span>On</span>
        <div className="days">
          {DAYS.map((d, i) => (
            <button
              key={i}
              type="button"
              disabled={!s.schedule.enabled}
              aria-pressed={s.schedule.days.includes(i)}
              onClick={() => toggleDay(i)}
            >
              {d}
            </button>
          ))}
        </div>
      </div>

      <h3>Window</h3>
      <Bool s={s} k="alwaysOnTop" label="Keep on top of other windows" />
      <Bool s={s} k="sound" label="Chime when a phase ends" />

      {info && (
        <>
          <h3>Global shortcuts</h3>
          <dl className="keys">
            <dt>Start / pause</dt>
            <dd>{formatShortcut(info.shortcuts.toggleTimer, info.platform)}</dd>
            <dt>Skip phase</dt>
            <dd>{formatShortcut(info.shortcuts.skip, info.platform)}</dd>
            <dt>Show / hide</dt>
            <dd>{formatShortcut(info.shortcuts.toggleWindow, info.platform)}</dd>
          </dl>
          <p className="muted center">
            Ripe v{info.version} ·{' '}
            <button className="link" onClick={() => dispatch({ type: 'app/quit' })}>
              Quit
            </button>
          </p>
        </>
      )}
    </section>
  )
}

// Keeps what you type in a local draft and only applies it on Enter or blur.
// Applying every keystroke made main clamp intermediate values ("" or "0" -> 1) and
// push them straight back into the field, so it could never be emptied.
function Num({ s, k, label, unit, min, max }: { s: Settings; k: NumKey; label: string; unit: string; min: number; max: number }): JSX.Element {
  const [draft, setDraft] = useState<string | null>(null)

  const commit = (): void => {
    if (draft === null) return
    const n = Number(draft)
    if (draft.trim() !== '' && Number.isFinite(n)) {
      update({ [k]: Math.min(max, Math.max(min, Math.round(n))) })
    }
    setDraft(null) // empty or invalid: fall back to the saved value
  }

  return (
    <label className="row">
      <span>{label}</span>
      <span className="num">
        <input
          type="number"
          inputMode="numeric"
          min={min}
          max={max}
          value={draft ?? String(s[k])}
          onFocus={(e) => e.target.select()}
          onChange={(e) => setDraft(e.target.value)}
          onBlur={commit}
          onKeyDown={(e) => {
            if (e.key === 'Enter') e.currentTarget.blur()
            if (e.key === 'Escape') {
              setDraft(null)
              e.currentTarget.blur()
            }
          }}
        />
        <span className="muted">{unit}</span>
      </span>
    </label>
  )
}

function Bool({ s, k, label }: { s: Settings; k: BoolKey; label: string }): JSX.Element {
  return (
    <label className="row">
      <span>{label}</span>
      <input type="checkbox" checked={s[k]} onChange={(e) => update({ [k]: e.target.checked })} />
    </label>
  )
}
