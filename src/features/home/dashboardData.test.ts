import { expect, it } from 'vitest'
import type { CalendarEvent } from '../calendar/calendar'
import { demoTaskSnapshot } from '../task-dispatch/demo'
import { dailySchedule, latestTaskResult } from './dashboardData'

it('以最近的成果提交或審核時間挑選任務，忽略已取消的任務', () => {
  const tasks = demoTaskSnapshot().tasks
  const submitted = tasks.find(({ id }) => id === 'demo-07')!
  const completed = tasks.find(({ id }) => id === 'demo-02')!

  expect(latestTaskResult([submitted, completed])?.id).toBe(completed.id)
  submitted.submissions[0].submittedAt = '2026-12-15T03:00:00Z'
  expect(latestTaskResult([submitted, completed])?.id).toBe(submitted.id)
  expect(latestTaskResult([{ ...submitted, status: 'cancelled' }, completed])?.id).toBe(completed.id)
  expect(latestTaskResult([])).toBeUndefined()
})

it('當日行程將全天排在前面，跨日行程從當日午夜開始，其他行程依時間排列', () => {
  const day = '2026-12-15'
  const timed: CalendarEvent = {
    id: 'meeting',
    date: day,
    time: '13:00',
    endTime: '14:00',
    title: '會議',
    scope: 'company',
  }
  const events: CalendarEvent[] = [
    timed,
    { ...timed, id: 'morning', time: '09:00', endTime: '10:00' },
    { ...timed, id: 'overnight', date: '2026-12-14', endDate: day, time: '23:00', endTime: '01:00' },
    { ...timed, id: 'all-day', allDay: true },
  ]

  expect(dailySchedule(day, events).map(({ id, time }) => [id, time])).toEqual([
    ['all-day-2026-12-15', ''],
    ['overnight-2026-12-14', '00:00'],
    ['morning-2026-12-15', '09:00'],
    ['meeting-2026-12-15', '13:00'],
  ])
})
