import { describe, expect, test } from 'bun:test'
import { advance, DEFAULT_SETTINGS, idleTimer, pause, remaining, sanitizeSettings, start, switchPhase } from '../src/shared/pomodoro'

const s = DEFAULT_SETTINGS
const MIN = 60_000

describe('timer', () => {
  test('start sets an absolute deadline; pause keeps the time left', () => {
    const t0 = idleTimer('focus', s)
    const running = start(t0, 1_000)
    expect(running.endsAt).toBe(1_000 + 25 * MIN)
    expect(remaining(running, 1_000 + 10 * MIN)).toBe(15 * MIN)

    const paused = pause(running, 1_000 + 10 * MIN)
    expect(paused.status).toBe('paused')
    // Time passing while paused changes nothing.
    expect(remaining(paused, 1_000 + 60 * MIN)).toBe(15 * MIN)
    expect(start(paused, 0).endsAt).toBe(15 * MIN)
  })

  test('a late tick never goes negative', () => {
    const running = start(idleTimer('shortBreak', s), 0)
    expect(remaining(running, 999 * MIN)).toBe(0)
  })

  test('completed focus credits a cycle and auto-starts the break', () => {
    const r = advance(start(idleTimer('focus', s), 0), s, 25 * MIN, true)
    expect(r.credited).toBe(true)
    expect(r.next).toBe('shortBreak')
    expect(r.timer.cycle).toBe(1)
    expect(r.timer.status).toBe('running') // autoStartBreaks defaults to true
  })

  test('every Nth focus is followed by a long break, which resets the cycle', () => {
    const r = advance(idleTimer('focus', s, 3), s, 0, true)
    expect(r.next).toBe('longBreak')
    expect(r.timer.cycle).toBe(4)
    const back = advance(r.timer, s, 0, true)
    expect(back.next).toBe('focus')
    expect(back.timer.cycle).toBe(0)
    expect(back.timer.status).toBe('idle') // autoStartFocus defaults to false
  })

  test('skipping focus gives no credit and never auto-starts', () => {
    const r = advance(start(idleTimer('focus', s), 0), s, 5 * MIN, false)
    expect(r.credited).toBe(false)
    expect(r.timer.cycle).toBe(0)
    expect(r.next).toBe('shortBreak')
    expect(r.timer.status).toBe('idle')
  })
})

describe('switching phase', () => {
  test('is refused while running', () => {
    const running = start(idleTimer('focus', s), 0)
    expect(switchPhase(running, 'shortBreak', s)).toBe(running)
  })

  test('a paused phase keeps its time when you switch away and back', () => {
    const paused = pause(start(idleTimer('focus', s), 0), 10 * MIN) // 15 min left
    const onBreak = switchPhase(paused, 'longBreak', s)
    expect(onBreak.phase).toBe('longBreak')
    expect(onBreak.status).toBe('idle')
    expect(onBreak.remainingMs).toBe(15 * MIN)
    expect(onBreak.saved).toEqual({ focus: 15 * MIN })

    const back = switchPhase(onBreak, 'focus', s)
    expect(back.status).toBe('paused')
    expect(remaining(back, 999 * MIN)).toBe(15 * MIN)
    expect(back.saved).toEqual({})
  })

  test('an idle phase has nothing to keep', () => {
    const t = switchPhase(switchPhase(idleTimer('focus', s), 'shortBreak', s), 'focus', s)
    expect(t.status).toBe('idle')
    expect(t.remainingMs).toBe(25 * MIN)
  })

  test('finishing a break resumes the focus you left part-way', () => {
    const paused = pause(start(idleTimer('focus', s), 0), 10 * MIN)
    const brk = start(switchPhase(paused, 'shortBreak', s), 10 * MIN)
    const r = advance(brk, s, 15 * MIN, true)
    expect(r.next).toBe('focus')
    expect(r.timer.status).toBe('paused')
    expect(r.timer.remainingMs).toBe(15 * MIN)
  })
})

describe('sanitizeSettings', () => {
  test('clamps numbers, rejects bad times and days, keeps the rest', () => {
    const out = sanitizeSettings({ focusMin: 9999, shortBreakMin: 'x', schedule: { time: '25:00', days: [1, 1, 9, 3] } })
    expect(out.focusMin).toBe(180)
    expect(out.shortBreakMin).toBe(s.shortBreakMin)
    expect(out.schedule.time).toBe(s.schedule.time)
    expect(out.schedule.days).toEqual([1, 3])
  })
})
