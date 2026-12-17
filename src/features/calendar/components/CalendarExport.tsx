/** 匯出目前可見範圍的行程，提供 A4 預覽並使用瀏覽器列印。 */
import { useRef, useState, type FormEvent } from 'react'
import { EVENT_SCOPE_LABELS, type CalendarEvent } from '../calendar'
import { getCalendarCells, getDateKey, WEEKDAYS } from '../utils/calendarDates'
import { getCalendarOccurrences, getEventDayTimes } from '../utils/calendarOccurrences'

type DayEvents = ReturnType<typeof getCalendarOccurrences>
const ROWS_PER_PAGE = 10

// 依月份分頁，讓每張月曆和行程明細保持相同的日期範圍。
function makePages(grouped: DayEvents) {
  const months = new Map<string, { date: string; event: CalendarEvent }[]>()
  for (const [date, events] of Object.entries(grouped).sort(([a], [b]) => a.localeCompare(b))) {
    const month = date.slice(0, -3)
    const rows = months.get(month) ?? []
    for (const event of events) rows.push({ date, event })
    months.set(month, rows)
  }
  return Array.from(months, ([month, rows]) =>
    Array.from({ length: Math.ceil(rows.length / ROWS_PER_PAGE) }, (_, index) => ({
      month,
      index,
      rows: rows.slice(index * ROWS_PER_PAGE, (index + 1) * ROWS_PER_PAGE),
    })),
  ).flat()
}

// 預覽採用提交時的日期和行程，返回後仍保留原本選填的日期。
export function CalendarExport({
  initialStart,
  initialEnd,
  events,
  scopeLabel,
  onCancel,
}: {
  initialStart: string
  initialEnd: string
  events: CalendarEvent[]
  scopeLabel: string
  onCancel: () => void
}) {
  const startField = useRef<HTMLInputElement>(null)
  const endField = useRef<HTMLInputElement>(null)
  const [start, setStart] = useState(initialStart)
  const [end, setEnd] = useState(initialEnd)
  const [preview, setPreview] = useState<DayEvents | null>(null)
  const [error, setError] = useState('')
  const [empty, setEmpty] = useState(false)

  // 先驗證日期，再展開這段期間的重複及跨日行程。
  function showPreview(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!start || !end || end < start) {
      setError(!start || !end ? '請填寫開始及結束日期' : '結束日期須等於或晚於開始日期')
      setEmpty(false)
      if (!start) startField.current?.focus()
      else endField.current?.focus()
      return
    }
    const grouped = getCalendarOccurrences(events, start, end)
    setError('')
    setEmpty(Object.keys(grouped).length === 0)
    if (Object.keys(grouped).length) {
      setPreview(grouped)
    }
  }

  return (
    <section className="calendar-detail calendar-export" aria-labelledby="calendar-export-title">
      <h1 id="calendar-export-title">{preview ? 'PDF 預覽' : '匯出行事曆'}</h1>
      {preview ? (
        <ExportPreview grouped={preview} start={start} end={end} scopeLabel={scopeLabel} onBack={() => setPreview(null)} />
      ) : (
        <form noValidate onSubmit={showPreview}>
          <div className="calendar-export-fields">
            <label>
              開始日期 *
              <input
                ref={startField}
                type="date"
                required
                value={start}
                autoFocus
                aria-describedby={error ? 'calendar-export-error' : undefined}
                onChange={(event) => {
                  setStart(event.target.value)
                  setError('')
                  setEmpty(false)
                }}
              />
            </label>
            <label>
              結束日期 *
              <input
                ref={endField}
                type="date"
                required
                min={start || undefined}
                value={end}
                aria-invalid={Boolean(error)}
                aria-describedby={error ? 'calendar-export-error' : undefined}
                onChange={(event) => {
                  setEnd(event.target.value)
                  setError('')
                  setEmpty(false)
                }}
              />
            </label>
            {error && (
              <p id="calendar-export-error" className="calendar-export-error" role="alert">
                {error}
              </p>
            )}
            <div>
              <strong>匯出範圍</strong>
              <p>{scopeLabel === '全部' ? '全部可見行程' : scopeLabel}</p>
            </div>
          </div>
          {empty && (
            <div className="calendar-export-empty" role="status">
              <strong>所選期間沒有行程</strong>
              <p>請修改日期範圍。</p>
              <button type="button" onClick={() => startField.current?.focus()}>
                修改日期
              </button>
            </div>
          )}
          <footer className="event-form-footer">
            <button type="button" onClick={onCancel}>
              取消
            </button>
            <button className="event-form-primary" type="submit">
              預覽 PDF
            </button>
          </footer>
        </form>
      )}
    </section>
  )
}

// 預覽和實際列印共用同一份文件內容。
function ExportPreview({
  grouped,
  start,
  end,
  scopeLabel,
  onBack,
}: {
  grouped: DayEvents
  start: string
  end: string
  scopeLabel: string
  onBack: () => void
}) {
  const pages = makePages(grouped)
  return (
    <div className="calendar-export-preview">
      <div className="calendar-export-pages">
        {pages.map(({ month, index, rows }, pageIndex) => {
          const [year, monthNumber] = month.split('-').map(Number)
          const cells = getCalendarCells(year, monthNumber - 1)
          return (
            <article className="calendar-export-paper" key={`${month}-${index}`}>
              <h2>
                {year} 年 {monthNumber} 月行事曆
              </h2>
              <p>
                {start.replaceAll('-', '/')}–{end.replaceAll('-', '/')} ｜ {scopeLabel}
              </p>
              {index === 0 && (
                <table className="calendar-export-month" aria-label="月曆">
                  <thead>
                    <tr>
                      {WEEKDAYS.map((day) => (
                        <th key={day} scope="col">
                          {day}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {cells
                      .filter((_, cell) => cell % 7 === 0)
                      .map(({ date }, week) => (
                        <tr key={getDateKey(date)}>
                          {cells.slice(week * 7, week * 7 + 7).map(({ date, inMonth }) => {
                            const day = getDateKey(date)
                            const events = inMonth ? (grouped[day] ?? []) : []
                            return (
                              <td key={day}>
                                {inMonth && date.getDate()}
                                {events.slice(0, 2).map((event) => (
                                  <span key={`${event.id}-${event.date}`} className={event.scope}>
                                    {event.title}
                                  </span>
                                ))}
                                {events.length > 2 && <small>另 {events.length - 2} 筆</small>}
                              </td>
                            )
                          })}
                        </tr>
                      ))}
                  </tbody>
                </table>
              )}
              <h3>行程明細</h3>
              <table className="calendar-export-list">
                <thead>
                  <tr>
                    {['日期', '時間', '行程', '範圍'].map((label) => (
                      <th key={label} scope="col">
                        {label}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {rows.map(({ date, event }) => {
                    const { start, end } = getEventDayTimes(event, date)
                    return (
                      <tr key={`${date}-${event.id}-${event.date}`}>
                        <td>{date.slice(-5).replace('-', '/')}</td>
                        <td>
                          {start}–{end}
                        </td>
                        <td>{event.title}</td>
                        <td>{event.department ?? EVENT_SCOPE_LABELS[event.scope]}</td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
              <footer>
                <span>本頁 {rows.length} 筆行程</span>
                <span>
                  {pageIndex + 1} / {pages.length}
                </span>
              </footer>
            </article>
          )
        })}
      </div>
      <aside className="calendar-export-settings" aria-label="預覽設定">
        <div className="calendar-export-actions">
          <button type="button" onClick={() => window.print()}>
            另存 PDF
          </button>
          <button type="button" className="event-form-primary" onClick={() => window.print()}>
            列印
          </button>
        </div>
        <button type="button" onClick={onBack}>
          返回日期範圍
        </button>
        <p className="demo-note">另存時，請在瀏覽器的列印視窗選擇「另存為 PDF」。</p>
      </aside>
    </div>
  )
}
