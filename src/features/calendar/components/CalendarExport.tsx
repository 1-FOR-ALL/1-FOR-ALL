/** 匯出目前可見範圍的行程，提供 A4 預覽並使用瀏覽器列印。 */
import { useEffect, useRef, useState, type FormEvent } from 'react'
import { validateEventRange } from '../calendarApi'
import { flushSync } from 'react-dom'
import { ALL_DAY_LABEL, EVENT_SCOPE_LABELS, type CalendarEvent } from '../calendar'
import { getCalendarCells, getDateKey, WEEK_COLUMNS } from '../utils/calendarDates'
import { getCalendarOccurrences, getEventDayTimes, getOccurrenceKey } from '../utils/calendarOccurrences'

type DayEvents = ReturnType<typeof getCalendarOccurrences>
type ExportRow = { date: string; event: CalendarEvent }
type ExportPage = { month: string; index: number; rows: ExportRow[] }
const MAX_ROWS_PER_PAGE = 10

function groupByMonth(grouped: DayEvents): ExportPage[] {
  const months = new Map<string, ExportRow[]>()
  for (const [date, events] of Object.entries(grouped).sort(([a], [b]) => a.localeCompare(b))) {
    const month = date.slice(0, -3)
    const rows = months.get(month) ?? []
    for (const event of events) rows.push({ date, event })
    months.set(month, rows)
  }
  return Array.from(months, ([month, rows]) => ({ month, index: 0, rows }))
}

// 預覽和列印使用同一個版寬，依明細實際換行後的高度分頁。
function paginate(months: ExportPage[], container: HTMLDivElement) {
  const papers = container.querySelectorAll('.calendar-export-paper')
  const heightLimit = container.querySelector('.calendar-export-page-limit')!.getBoundingClientRect().height

  return months.flatMap(({ month, rows }, monthIndex) => {
    const paper = papers[monthIndex]
    const tableBody = paper.querySelector('.calendar-export-list tbody')!
    const calendarHeight = paper.querySelector('.calendar-export-month')!.getBoundingClientRect().height
    const contentHeight = paper.querySelector('footer')!.getBoundingClientRect().bottom - paper.getBoundingClientRect().top
    const firstPageHeaderHeight = contentHeight - tableBody.getBoundingClientRect().height
    const nextPageHeaderHeight = firstPageHeaderHeight - calendarHeight
    let height = firstPageHeaderHeight
    let page: ExportPage = { month, index: 0, rows: [] }
    const pages = [page]

    rows.forEach((row, index) => {
      const rowHeight = tableBody.children[index].getBoundingClientRect().height
      if (page.rows.length && (page.rows.length >= MAX_ROWS_PER_PAGE || height + rowHeight > heightLimit)) {
        page = { month, index: pages.length, rows: [] }
        pages.push(page)
        height = nextPageHeaderHeight
      }
      page.rows.push(row)
      height += rowHeight
    })
    return pages
  })
}

// 預覽採用提交時的日期和行程，返回後仍保留原本選填的日期。
export function CalendarExport({
  initialStart,
  initialEnd,
  events,
  loadEvents,
  scopeLabel,
  onCancel,
}: {
  initialStart: string
  initialEnd: string
  events: CalendarEvent[]
  loadEvents?: (from: string, to: string, signal: AbortSignal) => Promise<CalendarEvent[]>
  scopeLabel: string
  onCancel: () => void
}) {
  const request = useRef<AbortController | null>(null)
  const [loading, setLoading] = useState(false)
  useEffect(() => () => request.current?.abort(), [])
  const startField = useRef<HTMLInputElement>(null)
  const endField = useRef<HTMLInputElement>(null)
  const papers = useRef<HTMLDivElement>(null)
  const [start, setStart] = useState(initialStart)
  const [end, setEnd] = useState(initialEnd)
  const [preview, setPreview] = useState<{ grouped: DayEvents; pages: ExportPage[] } | null>(null)
  const [error, setError] = useState('')
  const [empty, setEmpty] = useState(false)
  const isPreview = preview !== null

  useEffect(() => {
    const container = papers.current
    const paper = container?.querySelector('.calendar-export-paper')
    if (!isPreview || !container || !paper) return

    // 分頁完成後才縮放螢幕上的紙張，列印仍使用原本的 A4 版寬。
    const paperWidth = parseFloat(getComputedStyle(paper).width)
    if (!paperWidth) return
    let frame = 0
    let zoom = 1
    const observer = new ResizeObserver(([{ contentRect }]) => {
      if (contentRect.width <= 0) return
      const nextZoom = Math.min(1, contentRect.width / paperWidth)
      if (nextZoom === zoom) return
      zoom = nextZoom
      cancelAnimationFrame(frame)
      // 縮放也會改變容器高度，延到下一幀更新可避免在觀察回呼內反覆排版。
      frame = requestAnimationFrame(() => container.style.setProperty('--calendar-export-zoom', String(zoom)))
    })
    observer.observe(container)
    return () => {
      observer.disconnect()
      cancelAnimationFrame(frame)
    }
  }, [isPreview])

  // 先驗證日期，再展開這段期間的重複及跨日行程。
  async function showPreview(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!start || !end || end < start) {
      setError(!start || !end ? '請填寫開始及結束日期' : '結束日期須等於或晚於開始日期')
      setEmpty(false)
      if (!start) startField.current?.focus()
      else endField.current?.focus()
      return
    }
    let rows = events
    if (loadEvents) {
      if (request.current) return
      const controller = new AbortController()
      request.current = controller
      setLoading(true)
      setError('')
      setEmpty(false)
      try {
        validateEventRange(start, end)
        rows = await loadEvents(start, end, controller.signal)
        if (controller.signal.aborted) return
      } catch (reason) {
        if (!controller.signal.aborted)
          setError(reason instanceof RangeError ? '請選擇 2000 至 2100 年，起訖相差最多 366 天' : '行程查詢失敗，請再按一次預覽 PDF')
        return
      } finally {
        request.current = null
        if (!controller.signal.aborted) setLoading(false)
      }
    }
    const grouped = getCalendarOccurrences(rows, start, end)
    setError('')
    const months = groupByMonth(grouped)
    setEmpty(months.length === 0)
    if (months.length) {
      // 先將完整明細放進文件量測，下一次繪製前套用正式頁數。
      flushSync(() => setPreview({ grouped, pages: months }))
      if (papers.current) setPreview({ grouped, pages: paginate(months, papers.current) })
    }
  }

  return (
    <section className="calendar-detail calendar-export" aria-labelledby="calendar-export-title">
      <h1 id="calendar-export-title">{preview ? 'PDF 預覽' : '匯出行事曆'}</h1>
      {preview ? (
        <ExportPreview {...preview} papers={papers} start={start} end={end} scopeLabel={scopeLabel} onBack={() => setPreview(null)} />
      ) : (
        <form noValidate onSubmit={showPreview}>
          <div className="calendar-export-fields">
            <label>
              開始日期 *
              <input
                disabled={loading}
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
                disabled={loading}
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
            <button className="event-form-primary" type="submit" disabled={loading}>
              {loading ? '查詢行程中…' : '預覽 PDF'}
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
  pages,
  papers,
  start,
  end,
  scopeLabel,
  onBack,
}: {
  grouped: DayEvents
  pages: ExportPage[]
  papers: React.Ref<HTMLDivElement>
  start: string
  end: string
  scopeLabel: string
  onBack: () => void
}) {
  return (
    <div className="calendar-export-preview">
      <div className="calendar-export-pages" ref={papers}>
        <div className="calendar-export-page-limit" aria-hidden="true" />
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
                      {WEEK_COLUMNS.map((day) => (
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
                                  <span key={getOccurrenceKey(event)} className={event.scope}>
                                    {event.allDay ? `${ALL_DAY_LABEL} · ` : ''}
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
                      <tr key={`${date}-${getOccurrenceKey(event)}`}>
                        <td>{date.slice(-5).replace('-', '/')}</td>
                        <td>{event.allDay ? ALL_DAY_LABEL : `${start}–${end}`}</td>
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
