import { getEventDayTimes } from '../calendar/utils/calendarOccurrences'
import type { CalendarEvent } from '../calendar/calendar'
import type { Task } from '../task-dispatch/model'

export function latestTaskResult(tasks: readonly Task[]) {
  let latest: { task: Task; time: number } | undefined
  for (const task of tasks) {
    if (task.status !== 'pendingReview' && task.status !== 'returned' && task.status !== 'completed') continue
    for (const submission of task.submissions) {
      const time = Date.parse(submission.review?.reviewedAt ?? submission.submittedAt)
      if (!Number.isFinite(time)) continue
      if (!latest || time > latest.time || (time === latest.time && task.id.localeCompare(latest.task.id) < 0)) {
        latest = { task, time }
      }
    }
  }
  return latest?.task
}

export function dailySchedule(day: string, events: readonly CalendarEvent[], tasks: readonly Task[]) {
  return [
    ...events.map((event) => ({
      id: `event-${event.id}-${event.date}`,
      title: event.title,
      time: event.allDay ? '' : getEventDayTimes(event, day).start,
      scope: event.scope,
    })),
    ...tasks
      .filter((task) => task.deadline === day && task.status !== 'cancelled' && task.status !== 'completed')
      .map((task) => ({ id: `task-${task.id}`, taskId: task.id, title: task.title, time: '', scope: 'task' as const })),
  ].sort((left, right) => left.time.localeCompare(right.time))
}
