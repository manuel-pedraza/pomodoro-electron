import { describe, expect, test } from 'bun:test'
import { DEFAULT_SETTINGS, idleTimer, start } from '../src/shared/pomodoro'
import { projectPlan, scheduledStartToday } from '../src/shared/schedule'
import type { Settings, Task } from '../src/shared/types'

const MIN = 60_000
const s = DEFAULT_SETTINGS
const task = (id: string, estimate: number, done = 0, completed = false): Task => ({ id, title: id, estimate, done, completed })
// A fixed local time: Wednesday 2026-12-16 10:00.
const WED_10 = new Date(2026, 11, 16, 10, 0, 0, 0).getTime()

describe('projectPlan', () => {
  test('lays tasks out back to back with short breaks between pomodoros', () => {
    const plan = projectPlan(WED_10, idleTimer('focus', s), s, [task('a', 2), task('b', 1)])
    // a: 25 focus + 5 break + 25 focus; then 5 break; b: 25 focus
    expect(plan.items).toEqual([
      { taskId: 'a', start: WED_10, end: WED_10 + 55 * MIN, pomodoros: 2 },
      { taskId: 'b', start: WED_10 + 60 * MIN, end: WED_10 + 85 * MIN, pomodoros: 1 }
    ])
    expect(plan.finishAt).toBe(WED_10 + 85 * MIN)
  })

  test('inserts the long break after every 4th pomodoro', () => {
    const plan = projectPlan(WED_10, idleTimer('focus', s), s, [task('a', 5)])
    // 4 focus (100) + 3 short (15) + 1 long (15) + 1 focus (25) = 155
    expect(plan.finishAt).toBe(WED_10 + 155 * MIN)
  })

  test('a focus in progress counts as the first pomodoro, already partly done', () => {
    const running = start(idleTimer('focus', s), WED_10 - 20 * MIN) // 5 min left
    const plan = projectPlan(WED_10, running, s, [task('a', 1)])
    expect(plan.items[0]).toEqual({ taskId: 'a', start: WED_10, end: WED_10 + 5 * MIN, pomodoros: 1 })
  })

  test('a break in progress pushes the plan back', () => {
    const brk = start(idleTimer('shortBreak', s, 1), WED_10 - 2 * MIN) // 3 min left
    const plan = projectPlan(WED_10, brk, s, [task('a', 1)])
    expect(plan.startsAt).toBe(WED_10 + 3 * MIN)
  })

  test('skips completed tasks; an over-estimate task still gets one more pomodoro', () => {
    const plan = projectPlan(WED_10, idleTimer('focus', s), s, [task('done', 2, 2, true), task('over', 2, 3)])
    expect(plan.items.map((i) => [i.taskId, i.pomodoros])).toEqual([['over', 1]])
  })

  test('waits for the scheduled start when idle before it', () => {
    const sched: Settings = { ...s, schedule: { enabled: true, time: '11:30', days: [3] } }
    const plan = projectPlan(WED_10, idleTimer('focus', sched), sched, [task('a', 1)])
    expect(plan.waitingForSchedule).toBe(true)
    expect(plan.startsAt).toBe(WED_10 + 90 * MIN)
  })

  test('empty list gives an empty plan', () => {
    const plan = projectPlan(WED_10, idleTimer('focus', s), s, [])
    expect(plan.items).toEqual([])
    expect(plan.finishAt).toBeNull()
  })
})

describe('scheduledStartToday', () => {
  test('only on enabled days', () => {
    const on = { enabled: true, time: '09:15', days: [3] }
    expect(scheduledStartToday(WED_10, on)).toBe(new Date(2026, 11, 16, 9, 15).getTime())
    expect(scheduledStartToday(WED_10, { ...on, days: [1] })).toBeNull()
    expect(scheduledStartToday(WED_10, { ...on, enabled: false })).toBeNull()
  })
})
