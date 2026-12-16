import { describe, expect, test } from 'bun:test'
import { Controller } from '../src/main/controller'
import { defaultData } from '../src/main/store'
import type { PhaseEndedEvent } from '../src/shared/types'

const MIN = 60_000

function setup(start = new Date(2026, 11, 16, 8, 0).getTime()) {
  let now = start
  const ended: PhaseEndedEvent[] = []
  let scheduled = 0
  const c = new Controller(defaultData(), {
    save: () => undefined,
    changed: () => undefined,
    phaseEnded: (e) => ended.push(e),
    scheduledStart: () => scheduled++,
    now: () => now
  })
  return { c, ended, advance: (ms: number) => (now += ms), scheduled: () => scheduled }
}

describe('Controller', () => {
  test('a finished focus credits the top open task and today', () => {
    const { c, ended, advance } = setup()
    c.dispatch({ type: 'task/add', title: 'Write report', estimate: 2 })
    c.dispatch({ type: 'timer/toggle' })
    advance(25 * MIN)
    c.tick()

    const s = c.snapshot()
    expect(ended).toEqual([{ finished: 'focus', next: 'shortBreak', autoStarted: true }])
    expect(s.tasks[0]!.done).toBe(1)
    expect(Object.values(s.history)).toEqual([{ focusCount: 1, focusMinutes: 25 }])
  })

  test('ignores malformed actions from the renderer', () => {
    const { c } = setup()
    c.dispatch(null)
    c.dispatch({ type: 'task/add', title: '   ' })
    c.dispatch({ type: 'timer/setPhase', phase: 'nap' })
    c.dispatch({ type: 'settings/update', patch: { focusMin: -5 } })
    const s = c.snapshot()
    expect(s.tasks).toEqual([])
    expect(s.timer.phase).toBe('focus')
    expect(s.settings.focusMin).toBe(1)
  })

  test('the daily schedule starts focus once, at the set time', () => {
    const { c, advance, scheduled } = setup(new Date(2026, 11, 16, 8, 59, 30).getTime()) // Wednesday
    c.dispatch({ type: 'settings/update', patch: { schedule: { enabled: true, time: '09:00', days: [3] } } })
    c.tick()
    expect(c.snapshot().timer.status).toBe('idle')

    advance(40_000) // 09:00:10
    c.tick()
    expect(c.snapshot().timer.status).toBe('running')
    expect(scheduled()).toBe(1)

    c.dispatch({ type: 'timer/reset' })
    advance(5_000)
    c.tick()
    expect(scheduled()).toBe(1) // not again today
  })
})

describe('Controller phase switching', () => {
  test('setPhase is ignored while running, and a paused focus survives a round trip', () => {
    const { c, advance } = setup()
    c.dispatch({ type: 'timer/toggle' })
    advance(10 * MIN)
    c.dispatch({ type: 'timer/setPhase', phase: 'longBreak' })
    expect(c.snapshot().timer.phase).toBe('focus')

    c.dispatch({ type: 'timer/toggle' }) // pause at 15:00 left
    c.dispatch({ type: 'timer/setPhase', phase: 'longBreak' })
    c.dispatch({ type: 'timer/setPhase', phase: 'focus' })
    const t = c.snapshot().timer
    expect(t.status).toBe('paused')
    expect(t.remainingMs).toBe(15 * MIN)
  })
})
