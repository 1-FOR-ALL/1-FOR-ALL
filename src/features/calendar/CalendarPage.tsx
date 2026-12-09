/** EIP 行事曆，提供月／週／日導覽、範圍篩選與示範行程。 */
import { CalendarHolidayLabel } from './components/CalendarHolidayLabel'
import { useEffect, useMemo, useState } from 'react'
import { useCurrentUser } from '../../auth/currentUserContext'
import { CalendarDatePicker } from './components/CalendarDatePicker'
import { CalendarEventDetail } from './components/CalendarEventDetail'
import { CalendarEventForm } from './components/CalendarEventForm'
import { CalendarExport } from './components/CalendarExport'
import { CalendarTimeline } from './components/CalendarTimeline'
import { WORKDAY_LABEL, type CalendarEvent, type CalendarEventDraft, type EventScope } from './calendar'
import { MOCK_CALENDAR_EVENTS } from './data/mockEvents'
import { addDays, getCalendarCells, getDateKey, getWeekDates, WEEKDAYS } from './utils/calendarDates'
import { getCalendarOccurrences, getEventDayTimes } from './utils/calendarOccurrences'
import {
  addReadInvitation,
  isUnreadInvitation,
  loadReadInvitations,
  saveReadInvitation,
  subscribeToReadInvitations,
} from './utils/calendarInvitations'
import type { User } from '../../types'
import { useTopBarTabs, type TopBarTab } from '../../components/topBar/topBarTabsContext'
import './CalendarPage.css'

type CalendarFilter = 'all' | EventScope

// 全公司行程公開；個人行程限建立者，部門行程另開放給受邀者及管理員。
function canViewEvent(event: CalendarEvent, user: User) {
  if (event.scope === 'company' || event.creatorId === user.id) return true
  if (event.scope !== 'department') return false
  return user.role === 'admin' || (event.participants?.includes(user.name) ?? false)
}
const VIEW_LABELS = { month: '月', week: '週', day: '日' } as const
type CalendarView = keyof typeof VIEW_LABELS

const FILTERS: { id: CalendarFilter; label: string; color?: string }[] = [
  { id: 'all', label: '全部' },
  { id: 'personal', label: '個人', color: 'personal' },
  { id: 'department', label: '部門', color: 'department' },
  { id: 'company', label: '全公司', color: 'company' },
]

// 組合目前日期、檢視及篩選狀態。
export function CalendarPage() {
  const { currentUser } = useCurrentUser()
  const [visibleDate, setVisibleDate] = useState(() => new Date())
  const [view, setView] = useState<CalendarView>('month')
  const [events, setEvents] = useState(MOCK_CALENDAR_EVENTS)
  const [readInvitations, setReadInvitations] = useState(loadReadInvitations)
  useEffect(
    () => subscribeToReadInvitations((userId, eventId) => setReadInvitations((current) => addReadInvitation(current, userId, eventId))),
    [],
  )
  const [isCreateTabOpen, setIsCreateTabOpen] = useState(false)
  const [selectedTab, setActiveTab] = useState<'calendar' | 'create' | 'edit' | 'export'>('calendar')
  const [exportRange, setExportRange] = useState<{ start: string; end: string; scope: CalendarFilter } | null>(null)
  const [editingEvent, setEditingEvent] = useState<CalendarEvent | null>(null)
  const canEditDraft = Boolean(
    editingEvent && canViewEvent(editingEvent, currentUser) && (currentUser.role === 'admin' || editingEvent.creatorId === currentUser.id),
  )
  const activeTab = selectedTab === 'edit' && !canEditDraft ? 'calendar' : selectedTab
  const [selectedEvent, setOpenedEvent] = useState<CalendarEvent | null>(null)
  const visibleEvents = events.filter((event) => canViewEvent(event, currentUser))
  const originalEvent = visibleEvents.find((event) => event.id === selectedEvent?.id)
  const openedEvent = originalEvent ? selectedEvent : null
  const ownedEvent = originalEvent?.creatorId === currentUser.id ? originalEvent : undefined
  const editableEvent = currentUser.role === 'admin' ? originalEvent : ownedEvent
  const [returnFocusId, setReturnFocusId] = useState<string | null>(null)
  const [selectedDateKey, setSelectedDateKey] = useState<string | null>(null)
  const [filter, setFilter] = useState<CalendarFilter>('all')
  const todayKey = getDateKey(new Date())
  const year = visibleDate.getFullYear()
  const month = visibleDate.getMonth()
  const label = VIEW_LABELS[view]
  const weekDates = getWeekDates(visibleDate)
  const dateFormat = new Intl.DateTimeFormat('zh-TW', { year: 'numeric', month: 'long', day: 'numeric' })
  const dateLabel =
    view === 'month'
      ? `${year} 年 ${month + 1} 月`
      : view === 'week'
        ? dateFormat.formatRange(weekDates[0], weekDates[6])
        : `${year} 年 ${month + 1} 月 ${visibleDate.getDate()} 日`
  const calendarCells = getCalendarCells(year, month)
  const shownDates = view === 'month' ? calendarCells.map(({ date }) => date) : view === 'week' ? weekDates : [visibleDate]
  const from = getDateKey(shownDates[0])
  const to = getDateKey(shownDates[shownDates.length - 1])

  // 月／週套用範圍篩選，日檢視顯示當天各範圍的行程。
  const eventsByDate = getCalendarOccurrences(
    visibleEvents.filter((event) => view === 'day' || filter === 'all' || event.scope === filter),
    from,
    to,
  )
  const unreadEvents = visibleEvents.filter((event) => isUnreadInvitation(event, currentUser, readInvitations))
  const unreadEventIds = new Set(unreadEvents.map(({ id }) => id))
  const hiddenUnreadScopes = new Set<EventScope>()
  if (view !== 'day' && filter !== 'all') {
    const hiddenUnreadByDate = getCalendarOccurrences(
      unreadEvents.filter((event) => event.scope !== filter),
      from,
      to,
    )
    for (const dayEvents of Object.values(hiddenUnreadByDate)) {
      for (const event of dayEvents) hiddenUnreadScopes.add(event.scope)
    }
  }

  // 打開行程詳情時，只清除目前使用者對該行程的紅點。
  function openEvent(event: CalendarEvent) {
    if (unreadEventIds.has(event.id)) {
      setReadInvitations((current) => addReadInvitation(current, String(currentUser.id), event.id))
      saveReadInvitation(currentUser.id, event.id)
    }
    setOpenedEvent(event)
  }

  // 依檢視移動一個月、一週或一天。
  function movePeriod(amount: number) {
    setVisibleDate(view === 'month' ? new Date(year, month + amount, 1) : addDays(visibleDate, amount * (view === 'week' ? 7 : 1)))
    setSelectedDateKey(null)
  }

  // 讀取電腦的當地日期並移動到包含今天的檢視。
  function returnToToday() {
    const today = new Date()
    setVisibleDate(today)
    setSelectedDateKey(null)
  }

  // 套用日期選擇器的日期並標出對應的日期格。
  function selectDate(date: Date) {
    setVisibleDate(date)
    setSelectedDateKey(getDateKey(date))
  }

  // 從月份日期格或週檢視欄位開啟指定日期。
  function openDay(date: Date) {
    selectDate(date)
    setReturnFocusId(null)
    setView('day')
  }

  // 返回同一天的時間軸並聚焦原本的行程。
  function returnToDay() {
    setReturnFocusId(openedEvent?.id ?? null)
    setOpenedEvent(null)
  }

  // 建立本次頁面使用的示範行程，並回到可看到它的日檢視。
  function createEvent(draft: CalendarEventDraft) {
    const event = { ...draft, id: crypto.randomUUID(), creatorId: currentUser.id, creator: currentUser.name }
    setEvents((current) => [...current, event])
    setOpenedEvent(null)
    openDay(new Date(`${event.date}T00:00`))
    setReturnFocusId(event.id)
    closeCreateTab()
  }

  // 關閉才丟棄草稿，切換頁籤時表單會保持掛載。
  function closeCreateTab() {
    setIsCreateTabOpen(false)
    setActiveTab('calendar')
  }

  // 從原始行程編輯，讓重複或跨日的小卡共用同一筆資料。
  function openEditTab() {
    if (!editableEvent) return
    if (editingEvent?.id !== editableEvent.id) setEditingEvent(editableEvent)
    setActiveTab('edit')
  }

  // 關閉編輯分頁後顯示行事曆分頁。
  function closeEditTab() {
    setEditingEvent(null)
    setActiveTab('calendar')
  }

  // 開啟匯出時，以目前檢視的日期和篩選作為起點。
  function openExportTab() {
    if (!exportRange)
      setExportRange({
        start: view === 'month' ? getDateKey(new Date(year, month, 1)) : from,
        end: view === 'month' ? getDateKey(new Date(year, month + 1, 0)) : to,
        scope: view === 'day' ? 'all' : filter,
      })
    setActiveTab('export')
  }

  // 關閉匯出後，返回原本的行事曆檢視。
  function closeExportTab() {
    setExportRange(null)
    setActiveTab('calendar')
  }

  // 覆寫同一筆本機行程，並移到修改後的開始日期。
  function updateEvent(draft: CalendarEventDraft) {
    if (!editingEvent || !canEditDraft) return
    const updated = { ...editingEvent, ...draft }
    setEvents((current) => current.map((event) => (event.id === updated.id ? updated : event)))
    setOpenedEvent(updated)
    openDay(new Date(`${updated.date}T00:00`))
    closeEditTab()
  }

  // 移除原始行程後，從同一天的時間軸繼續瀏覽。
  function deleteEvent() {
    if (!editableEvent) return
    setEvents((current) => current.filter((event) => event.id !== editableEvent.id))
    if (editingEvent?.id === editableEvent.id) setEditingEvent(null)
    setOpenedEvent(null)
    setReturnFocusId(null)
  }

  const tabs = useMemo<TopBarTab[]>(() => {
    const items: TopBarTab[] = [
      { id: 'calendar', label: '行事曆', selected: activeTab === 'calendar', onSelect: () => setActiveTab('calendar') },
    ]
    const extraTabs = [
      { id: 'create', label: '新增行程', open: isCreateTabOpen },
      { id: 'edit', label: '編輯行程', open: canEditDraft },
      { id: 'export', label: '匯出行事曆', open: Boolean(exportRange) },
    ] as const
    for (const { id, label, open } of extraTabs) {
      if (!open) continue
      items.push({
        id,
        label,
        selected: activeTab === id,
        onSelect: () => setActiveTab(id),
        onClose: () => {
          if (id === 'create') setIsCreateTabOpen(false)
          if (id === 'edit') setEditingEvent(null)
          if (id === 'export') setExportRange(null)
          setActiveTab('calendar')
        },
      })
    }
    return items
  }, [activeTab, canEditDraft, exportRange, isCreateTabOpen])
  useTopBarTabs(tabs)

  return (
    <div className="calendar-page">
      {isCreateTabOpen && (
        <div hidden={activeTab !== 'create'}>
          <CalendarEventForm initialDate={getDateKey(visibleDate)} onSave={createEvent} onCancel={closeCreateTab} />
        </div>
      )}
      {editingEvent && canEditDraft && (
        <div hidden={activeTab !== 'edit'}>
          <CalendarEventForm
            key={editingEvent.id}
            initialDate={editingEvent.date}
            editingEvent={editingEvent}
            onSave={updateEvent}
            onCancel={closeEditTab}
          />
        </div>
      )}
      {exportRange && (
        <div className="calendar-export-panel" hidden={activeTab !== 'export'}>
          <CalendarExport
            key={currentUser.id}
            initialStart={exportRange.start}
            initialEnd={exportRange.end}
            events={visibleEvents.filter(({ scope }) => exportRange.scope === 'all' || scope === exportRange.scope)}
            scopeLabel={FILTERS.find(({ id }) => id === exportRange.scope)?.label ?? '全部'}
            onCancel={closeExportTab}
          />
        </div>
      )}
      <div hidden={activeTab !== 'calendar'}>
        {openedEvent ? (
          <CalendarEventDetail
            event={openedEvent}
            onBack={returnToDay}
            onEdit={editableEvent ? openEditTab : undefined}
            onDelete={editableEvent ? deleteEvent : undefined}
          />
        ) : (
          <>
            <section className="month-toolbar" aria-label="日期導覽">
              <button className="icon-button month-arrow" type="button" onClick={() => movePeriod(-1)} aria-label={`上一個${label}`}>
                ‹
              </button>
              <CalendarDatePicker value={visibleDate} label={dateLabel} onSelect={selectDate} />
              <button className="icon-button month-arrow" type="button" onClick={() => movePeriod(1)} aria-label={`下一個${label}`}>
                ›
              </button>
              <button className="today-button" type="button" onClick={returnToToday}>
                回到今天
              </button>
            </section>

            <section className="calendar-content" aria-label={`${label}檢視行事曆`}>
              <div className="calendar-controls">
                {view === 'day' ? (
                  <ul className="filter-list calendar-scope-legend" aria-label="行程顏色圖例">
                    {FILTERS.map(
                      ({ id, label }) =>
                        id !== 'all' && (
                          <li key={id}>
                            <span className={`dot ${id}`} aria-hidden="true" />
                            {label}
                          </li>
                        ),
                    )}
                    <li>
                      <span className="dot holiday" aria-hidden="true" />
                      國定假日
                    </li>
                  </ul>
                ) : (
                  <div className="filter-list" role="group" aria-label="行程篩選">
                    {FILTERS.map((item) => (
                      <button
                        className={`filter-button${filter === item.id ? ' selected' : ''}`}
                        data-scope={item.id}
                        type="button"
                        key={item.id}
                        aria-pressed={filter === item.id}
                        onClick={() => setFilter(item.id)}
                      >
                        {item.color && <i className={`dot ${item.color}`} aria-hidden="true" />}
                        {item.label}
                        {item.id !== 'all' && hiddenUnreadScopes.has(item.id) && (
                          <span className="dot calendar-invitation-dot" role="img" aria-label="有未讀行程通知" />
                        )}
                      </button>
                    ))}
                    <span className="calendar-holiday-legend">
                      <span className="dot holiday" aria-hidden="true" />
                      國定假日
                    </span>
                  </div>
                )}
                <div className="calendar-views" role="group" aria-label="行事曆檢視">
                  {(Object.keys(VIEW_LABELS) as CalendarView[]).map((option) => (
                    <button
                      type="button"
                      key={option}
                      className={view === option ? 'view-label' : undefined}
                      aria-pressed={view === option}
                      onClick={() => {
                        setReturnFocusId(null)
                        setView(option)
                      }}
                    >
                      {VIEW_LABELS[option]}檢視
                    </button>
                  ))}
                </div>
              </div>

              <div className="calendar-actions" role="group" aria-label="行程操作">
                <button type="button" onClick={openExportTab}>
                  匯出行事曆
                </button>
                <button
                  type="button"
                  className="event-form-primary"
                  onClick={() => {
                    setIsCreateTabOpen(true)
                    setActiveTab('create')
                  }}
                >
                  新增行程
                </button>
              </div>

              {view === 'month' ? (
                <div className="calendar-grid" role="grid" aria-label={`${year} 年 ${month + 1} 月`}>
                  {WEEKDAYS.map((weekday) => (
                    <div className="weekday" role="columnheader" key={weekday}>
                      {weekday}
                    </div>
                  ))}
                  {calendarCells.map(({ date, inMonth }) => {
                    const dateKey = getDateKey(date)
                    const dayEvents = eventsByDate[dateKey] ?? []
                    const isToday = dateKey === todayKey
                    const isSelected = dateKey === selectedDateKey
                    return (
                      <div
                        className={`day-cell${inMonth ? '' : ' outside-month'}${isToday ? ' today' : ''}`}
                        role="gridcell"
                        aria-label={`${date.getFullYear()} 年 ${date.getMonth() + 1} 月 ${date.getDate()} 日${isToday ? '，今天' : ''}`}
                        aria-selected={isSelected || undefined}
                        key={dateKey}
                      >
                        <div className="day-heading">
                          <button
                            type="button"
                            className="day-number"
                            onClick={() => openDay(date)}
                            aria-label={`查看 ${date.getMonth() + 1} 月 ${date.getDate()} 日行程`}
                          >
                            {date.getDate()}
                          </button>
                          {isToday && <span className="today-label">今天</span>}
                          {dayEvents.some((event) => unreadEventIds.has(event.id)) && (
                            <span className="dot calendar-invitation-dot" role="img" aria-label="有未讀行程通知" />
                          )}
                        </div>
                        <CalendarHolidayLabel date={dateKey} />
                        <div className="event-list">
                          {dayEvents.slice(0, 3).map((event) => (
                            <button
                              type="button"
                              className={`event-card ${event.scope}`}
                              key={`${event.id}-${event.date}`}
                              title={event.allDay ? `${event.title} · ${WORKDAY_LABEL}（${event.time}–${event.endTime}）` : event.title}
                              onClick={() => openDay(date)}
                            >
                              <time>{getEventDayTimes(event, dateKey).start}</time>
                              <span>{event.title}</span>
                            </button>
                          ))}
                          {dayEvents.length > 3 && (
                            <button className="more-events" type="button" onClick={() => openDay(date)}>
                              ＋ {dayEvents.length - 3} 筆行程
                            </button>
                          )}
                        </div>
                      </div>
                    )
                  })}
                </div>
              ) : (
                <CalendarTimeline
                  dates={view === 'week' ? weekDates : [visibleDate]}
                  eventsByDate={eventsByDate}
                  todayKey={todayKey}
                  onOpenDay={openDay}
                  onOpenEvent={openEvent}
                  unreadEventIds={unreadEventIds}
                  returnFocusId={returnFocusId}
                />
              )}
              <p className="demo-note">畫面行程為假資料，僅供展示</p>
            </section>
          </>
        )}
      </div>
    </div>
  )
}
