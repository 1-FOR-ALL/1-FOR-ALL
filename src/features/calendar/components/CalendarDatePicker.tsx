/** 行事曆日期選擇器，依 Penpot 畫板切換日期、月份與年份。 */
import { useEffect, useId, useRef, useState } from 'react'
import { getCalendarCells, getDateKey, WEEK_COLUMNS } from '../utils/calendarDates'

type PickerView = 'day' | 'month' | 'year'

// 暫存正在瀏覽的月份，直到使用者選取日期才更新主月曆。
export function CalendarDatePicker({ value, label, onSelect }: { value: Date; label: string; onSelect: (date: Date) => void }) {
  const panelId = useId()
  const root = useRef<HTMLDivElement>(null)
  const trigger = useRef<HTMLButtonElement>(null)
  const panel = useRef<HTMLDivElement>(null)
  const [view, setView] = useState<PickerView | null>(null)
  const [draft, setDraft] = useState(value)
  const year = draft.getFullYear()
  const month = draft.getMonth()
  const firstYear = year - ((((year - 2024) % 6) + 6) % 6)

  // 點到浮層外即關閉，Escape 則將鍵盤焦點還給開啟按鈕。
  useEffect(() => {
    if (!view) return

    function dismissOutside(event: PointerEvent) {
      if (event.target instanceof Node && !root.current?.contains(event.target)) setView(null)
    }

    function dismissOnEscape(event: KeyboardEvent) {
      if (event.key !== 'Escape') return
      event.preventDefault()
      setView(null)
      trigger.current?.focus()
    }

    document.addEventListener('pointerdown', dismissOutside)
    document.addEventListener('keydown', dismissOnEscape)
    return () => {
      document.removeEventListener('pointerdown', dismissOutside)
      document.removeEventListener('keydown', dismissOnEscape)
    }
  }, [view])

  // 開啟或切換層級時，讓鍵盤使用者直接進入選擇區。
  useEffect(() => {
    if (!view) return
    const active = panel.current?.querySelector<HTMLButtonElement>('button[aria-pressed="true"]')
    const focusTarget = active ?? panel.current
    focusTarget?.focus()
  }, [view])

  // 每次開啟都從主月曆目前顯示的月份開始。
  function togglePicker() {
    if (!view) setDraft(value)
    setView(view ? null : 'day')
  }

  // 依目前層級翻一個月、一年或六年。
  function movePeriod(direction: number) {
    if (view === 'day') setDraft(new Date(year, month + direction, 1))
    else setDraft(new Date(year + direction * (view === 'year' ? 6 : 1), month, 1))
  }

  // 套用選擇並將焦點移回月份標題。
  function selectDay(date: Date) {
    onSelect(date)
    setView(null)
    trigger.current?.focus()
  }

  const periodLabel = view === 'day' ? '月' : view === 'month' ? '年' : '組年份'

  return (
    <div className="calendar-date-picker" ref={root}>
      <h1>
        <button
          ref={trigger}
          className="date-picker-trigger"
          type="button"
          aria-expanded={view !== null}
          aria-controls={view ? panelId : undefined}
          onClick={togglePicker}
        >
          {label} <span aria-hidden="true">▾</span>
        </button>
      </h1>
      {view && (
        <div ref={panel} id={panelId} className="date-picker-panel" role="group" aria-label="選擇日期" tabIndex={-1}>
          <div className="date-picker-header">
            <button type="button" aria-label={`選擇器上個${periodLabel}`} onClick={() => movePeriod(-1)}>
              ‹
            </button>
            <div className="date-picker-period">
              {view === 'year' ? (
                <span>
                  {firstYear}–{firstYear + 5}
                </span>
              ) : (
                <button type="button" onClick={() => setView('year')}>
                  {year} 年 ▾
                </button>
              )}
              {view === 'day' && (
                <button type="button" onClick={() => setView('month')}>
                  {month + 1} 月 ▾
                </button>
              )}
            </div>
            <button type="button" aria-label={`選擇器下個${periodLabel}`} onClick={() => movePeriod(1)}>
              ›
            </button>
          </div>
          {view === 'year' && (
            <div className="date-picker-options">
              {Array.from({ length: 6 }, (_, index) => firstYear + index).map((option) => (
                <button
                  type="button"
                  key={option}
                  aria-pressed={option === year}
                  onClick={() => {
                    setDraft(new Date(option, month, 1))
                    setView('month')
                  }}
                >
                  {option}
                </button>
              ))}
            </div>
          )}
          {view === 'month' && (
            <div className="date-picker-options">
              {Array.from({ length: 12 }, (_, option) => (
                <button
                  type="button"
                  key={option}
                  aria-pressed={option === month}
                  onClick={() => {
                    setDraft(new Date(year, option, 1))
                    setView('day')
                  }}
                >
                  {option + 1} 月
                </button>
              ))}
            </div>
          )}
          {view === 'day' && (
            <div className="date-picker-days">
              {WEEK_COLUMNS.map((day) => (
                <span key={day}>{day}</span>
              ))}
              {getCalendarCells(year, month, 6).map(({ date, inMonth }) => {
                const key = getDateKey(date)
                return (
                  <button
                    type="button"
                    key={key}
                    className={inMonth ? undefined : 'outside-month'}
                    aria-label={`${date.getFullYear()} 年 ${date.getMonth() + 1} 月 ${date.getDate()} 日`}
                    aria-pressed={key === getDateKey(value)}
                    onClick={() => selectDay(date)}
                  >
                    {date.getDate()}
                  </button>
                )
              })}
            </div>
          )}
        </div>
      )}
    </div>
  )
}
