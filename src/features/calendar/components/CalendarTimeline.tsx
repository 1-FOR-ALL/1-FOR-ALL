/** 週／日檢視共用時間軸，將同日重疊行程分欄顯示。 */
import { CalendarHolidayLabel } from './CalendarHolidayLabel'
import { useEffect, useRef, type CSSProperties } from 'react'
import { EVENT_SCOPE_LABELS, ALL_DAY_LABEL, type CalendarEvent } from '../calendar'
import { getDateKey, WEEKDAYS } from '../utils/calendarDates'
import { getEventDayTimes, getOccurrenceKey } from '../utils/calendarOccurrences'

// 將本機示範資料的 HH:mm 轉為分鐘，供時間軸定位。
function toMinutes(time: string) {
  const [hour, minute] = time.split(':').map(Number)
  return hour * 60 + minute
}

const WEEK_MINIMUM_MINUTES = 32
// 週檢視每小時 66.4px，至少約 13 分鐘才放得下一行 14px 的標題。
const WEEK_TITLE_MINIMUM_MINUTES = 13
const MINUTES_PER_DAY = 1440

// 依畫面上的區間分欄，讓需要最小高度的短行程也不遮住下一筆。
function layoutDay(events: CalendarEvent[], date: string, isWeek: boolean) {
  const minimumMinutes = isWeek ? WEEK_MINIMUM_MINUTES : 48
  const sorted = events
    .map((event) => {
      const times = getEventDayTimes(event, date)
      const start = toMinutes(times.start)
      const end = toMinutes(times.end)
      const displayStart = isWeek ? start : Math.min(start, MINUTES_PER_DAY - minimumMinutes)
      const displayEnd = Math.min(MINUTES_PER_DAY, Math.max(end, displayStart + minimumMinutes))
      return { event, times, start, end, displayStart, displayEnd }
    })
    .sort((a, b) => a.start - b.start || b.end - a.end)
  const groups: { items: ((typeof sorted)[number] & { lane: number })[]; ends: number[]; end: number }[] = []

  for (const item of sorted) {
    let group = groups.at(-1)
    if (!group || item.displayStart >= group.end) {
      group = { items: [], ends: [], end: item.displayEnd }
      groups.push(group)
    }
    const freeLane = group.ends.findIndex((end) => end <= item.displayStart)
    const lane = freeLane === -1 ? group.ends.length : freeLane
    group.ends[lane] = item.displayEnd
    group.end = Math.max(group.end, item.displayEnd)
    group.items.push({ ...item, lane })
  }

  return groups.flatMap((group) => group.items.map((item) => ({ ...item, lanes: group.ends.length })))
}

// 顯示日期、時間刻度、行程的起訖時間和空狀態。
export function CalendarTimeline({
  dates,
  eventsByDate,
  todayKey,
  showEmpty = true,
  onOpenDay,
  onOpenEvent,
  unreadEventIds,
  returnFocusKey,
}: {
  dates: Date[]
  eventsByDate: Record<string, CalendarEvent[]>
  todayKey: string
  showEmpty?: boolean
  onOpenDay: (date: Date) => void
  onOpenEvent: (event: CalendarEvent) => void
  unreadEventIds: ReadonlySet<string>
  returnFocusKey: string | null
}) {
  const returnFocus = useRef<HTMLButtonElement>(null)
  const dayHeading = useRef<HTMLHeadingElement>(null)
  const isWeek = dates.length > 1
  const columns = dates.map((date) => {
    const key = getDateKey(date)
    const daily = eventsByDate[key] ?? []
    const allDayEvents = daily.filter((event) => event.allDay)
    const events = layoutDay(
      daily.filter((event) => !event.allDay),
      key,
      isWeek,
    ).map((item) => {
      const unread = unreadEventIds.has(item.event.id)
      const timeRange = `${item.times.start}–${item.times.end}`
      return {
        ...item,
        unread,
        timeRange,
        weekLabel: `${item.event.title} ${timeRange}${unread ? '，未讀行程通知' : ''}，開啟日檢視`,
        markerOnly: isWeek && item.displayEnd - item.displayStart < WEEK_TITLE_MINIMUM_MINUTES,
      }
    })
    return { date, events, allDayEvents, shortEvents: events.filter(({ markerOnly }) => markerOnly) }
  })
  const events = columns.flatMap((column) => column.events)
  const earliestHour = Math.min(9, ...events.map((event) => Math.floor(event.displayStart / 60)))
  const firstHour = isWeek ? earliestHour : 0
  const lastHour = isWeek ? Math.min(23, Math.max(18, ...events.map((event) => Math.ceil(event.displayEnd / 60)))) : 23
  const hourCount = lastHour - firstHour + 1
  const hoursPerRow = isWeek ? 1 : 2
  const hours = Array.from({ length: hourCount / hoursPerRow }, (_, index) => firstHour + index * hoursPerRow)
  const day = dates[0]

  // 進入日檢視時聚焦日期，從詳情返回時聚焦原行程小卡。
  useEffect(() => {
    if (isWeek) return
    const target = returnFocus.current ?? dayHeading.current
    target?.focus()
  }, [isWeek, returnFocusKey])

  return (
    <section className={`calendar-timeline${isWeek ? ' is-week' : ''}`} aria-label={isWeek ? '週行程時間軸' : '日行程時間軸'}>
      {isWeek ? (
        <div className="timeline-week-heading">
          <span />
          {dates.map((date) => (
            <button
              type="button"
              key={getDateKey(date)}
              onClick={() => onOpenDay(date)}
              aria-current={getDateKey(date) === todayKey ? 'date' : undefined}
            >
              星期{WEEKDAYS[date.getDay()]} {date.getMonth() + 1}/{date.getDate()}
              <CalendarHolidayLabel date={getDateKey(date)} />
            </button>
          ))}
        </div>
      ) : (
        <h2 className="timeline-day-heading" ref={dayHeading} tabIndex={-1}>
          {day.getMonth() + 1} 月 {day.getDate()} 日 星期{WEEKDAYS[day.getDay()]}
          {getDateKey(day) === todayKey && <span>今天</span>}
          <CalendarHolidayLabel date={getDateKey(day)} />
        </h2>
      )}
      {columns.some(({ allDayEvents }) => allDayEvents.length > 0) && (
        <div className="timeline-short-events" aria-label="全天行程">
          <span>{ALL_DAY_LABEL}</span>
          {columns.map(({ date, allDayEvents }) => (
            <ul key={getDateKey(date)} aria-label={getDateKey(date)}>
              {allDayEvents.map((event) => {
                const key = getOccurrenceKey(event)
                const unread = unreadEventIds.has(event.id)
                return (
                  <li key={key}>
                    <button
                      type="button"
                      className={event.scope}
                      aria-label={`${event.title} ${ALL_DAY_LABEL}${unread ? '，未讀行程通知' : ''}`}
                      ref={!isWeek && key === returnFocusKey ? returnFocus : undefined}
                      onClick={() => (isWeek ? onOpenDay(date) : onOpenEvent(event))}
                    >
                      <strong>
                        {unread && <span className="dot calendar-invitation-dot" aria-hidden="true" />}
                        {event.title}
                      </strong>
                      <small>
                        {ALL_DAY_LABEL} · {event.department ?? EVENT_SCOPE_LABELS[event.scope]}
                      </small>
                    </button>
                  </li>
                )
              })}
            </ul>
          ))}
        </div>
      )}
      {showEmpty && !isWeek && events.length === 0 && columns.every(({ allDayEvents }) => allDayEvents.length === 0) && (
        <p className="timeline-empty">當天沒有行程</p>
      )}
      <div className="timeline-body" style={{ '--timeline-rows': hours.length } as CSSProperties}>
        <div className="timeline-hours" aria-hidden="true">
          {hours.map((hour) => (
            <span key={hour}>{String(hour).padStart(2, '0')}:00</span>
          ))}
        </div>
        {columns.map(({ date, events: dayEvents }) => (
          <div className="timeline-column" key={getDateKey(date)} aria-label={getDateKey(date)}>
            {dayEvents.map(({ event, start, end, displayStart, displayEnd, lane, lanes, timeRange, unread, weekLabel, markerOnly }) => {
              const key = getOccurrenceKey(event)
              const title = `${event.title} · ${timeRange}`
              const style = {
                top: `${((displayStart - firstHour * 60) / (hourCount * 60)) * 100}%`,
                height: `${((displayEnd - displayStart) / (hourCount * 60)) * 100}%`,
                insetInlineStart: `${(lane / lanes) * 100}%`,
                width: `${100 / lanes}%`,
              }
              if (markerOnly) {
                return (
                  <span
                    className={`timeline-event timeline-event-marker ${event.scope}`}
                    key={key}
                    title={title}
                    style={style}
                    aria-hidden="true"
                  />
                )
              }
              return (
                <button
                  type="button"
                  className={`timeline-event ${event.scope}${!isWeek && end - start >= 120 ? ' timeline-event-stacked' : ''}`}
                  data-compact={isWeek && displayEnd - displayStart < WEEK_MINIMUM_MINUTES ? true : undefined}
                  key={key}
                  title={title}
                  aria-label={isWeek ? weekLabel : undefined}
                  ref={!isWeek && key === returnFocusKey ? returnFocus : undefined}
                  onClick={() => (isWeek ? onOpenDay(date) : onOpenEvent(event))}
                  style={style}
                >
                  <strong>
                    {unread && (
                      <span
                        className="dot calendar-invitation-dot"
                        role="img"
                        aria-label="未讀行程通知"
                        aria-hidden={isWeek || undefined}
                      />
                    )}
                    {event.title}
                  </strong>
                  <small>
                    <span className="timeline-event-time">{timeRange}</span>
                    {isWeek ? ' · ' : '　｜　'}
                    {event.department ?? EVENT_SCOPE_LABELS[event.scope]}
                  </small>
                </button>
              )
            })}
          </div>
        ))}
      </div>
      {columns.some(({ shortEvents }) => shortEvents.length > 0) && (
        <div className="timeline-short-events">
          <span aria-hidden="true">24:00</span>
          {columns.map(({ date, shortEvents }) =>
            shortEvents.length ? (
              <ul key={getDateKey(date)} aria-label={`${getDateKey(date)} 的短行程`}>
                {shortEvents.map(({ event, timeRange, unread, weekLabel }) => (
                  <li key={getOccurrenceKey(event)}>
                    <button className={event.scope} type="button" aria-label={weekLabel} onClick={() => onOpenDay(date)}>
                      <strong>
                        {unread && <span className="dot calendar-invitation-dot" aria-hidden="true" />}
                        {event.title}
                      </strong>
                      <small>{timeRange}</small>
                    </button>
                  </li>
                ))}
              </ul>
            ) : (
              <span key={getDateKey(date)} aria-hidden="true" />
            ),
          )}
        </div>
      )}
    </section>
  )
}
