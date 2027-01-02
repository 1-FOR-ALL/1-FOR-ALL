/** EIP 行事曆，提供月／週／日導覽、範圍篩選與示範行程。 */
import { Button } from '../../components/ui/Button'
import { CalendarHolidayLabel } from './components/CalendarHolidayLabel'
import { listEvents, queryRange, recoverWrite, savePersonal, removePersonal } from './calendarApi'

import { Dialog } from '../../components/ui/Dialog'
import { ApiError } from '../../lib/api/client'
import { useEffect, useMemo, useRef, useState } from 'react'
import { useCurrentUser } from '../../auth/currentUserContext'
import { CalendarDatePicker } from './components/CalendarDatePicker'
import { CalendarEventDetail } from './components/CalendarEventDetail'
import { CalendarEventForm } from './components/CalendarEventForm'
import { CalendarExport } from './components/CalendarExport'
import { CalendarTimeline } from './components/CalendarTimeline'
import {
  ALL_DAY_LABEL,
  canChangeEventScope,
  canEditEvent,
  canViewEvent,
  type CalendarEvent,
  type CalendarEventDraft,
  type EventScope,
} from './calendar'
import { useCalendarEvents } from './calendarEventsContext'
import { addDays, companyDateTime, getCalendarCells, getDateKey, getWeekDates, WEEK_COLUMNS } from './utils/calendarDates'
import { getCalendarOccurrences, getEventDayTimes, getOccurrenceKey } from './utils/calendarOccurrences'
import { useTopBarTabs, type TopBarTab } from '../../components/topBar/topBarTabsContext'
import './CalendarPage.css'

type CalendarFilter = 'all' | EventScope

const VIEW_LABELS = { month: '月', week: '週', day: '日' } as const
type CalendarView = keyof typeof VIEW_LABELS

const FILTERS: { id: CalendarFilter; label: string; color?: string }[] = [
  { id: 'all', label: '全部' },
  { id: 'personal', label: '個人', color: 'personal' },
  { id: 'department', label: '部門', color: 'department' },
  { id: 'company', label: '全公司', color: 'company' },
]

// 組合目前日期、檢視及篩選狀態。
export function CalendarPage({ requestedDay }: { requestedDay?: string }) {
  const { currentUser } = useCurrentUser()
  const { remote, events, dispatch, unreadNoticesByEvent, markEventRead } = useCalendarEvents()
  const todayKey = remote?.today ?? companyDateTime().date
  const [visibleDate, setVisibleDate] = useState(() => new Date(`${requestedDay ?? todayKey}T00:00:00`))
  const [view, setView] = useState<CalendarView>(requestedDay ? 'day' : 'month')
  const [previousRequestedDay, setPreviousRequestedDay] = useState(requestedDay)
  const [isCreateTabOpen, setIsCreateTabOpen] = useState(false)
  const [selectedTab, setActiveTab] = useState<'calendar' | 'create' | 'edit' | 'export'>('calendar')
  const [exportRange, setExportRange] = useState<{ start: string; end: string; scope: CalendarFilter } | null>(null)
  const [editingEvent, setEditingEvent] = useState<CalendarEvent | null>(null)
  const [check, setCheck] = useState<{ draft: CalendarEventDraft | null; source?: CalendarEvent; reviewed: boolean }>()
  const [series, setSeries] = useState<{ draft: CalendarEventDraft; source?: CalendarEvent }>()
  const [success, setSuccess] = useState('')
  useEffect(() => {
    if (!success || remote?.loading || remote?.error) return
    const timer = window.setTimeout(() => setSuccess(''), 5000)
    return () => window.clearTimeout(timer)
  }, [success, remote?.loading, remote?.error])
  const [busy, setBusy] = useState(false)
  const writeLocked = busy || !!check
  const [writeMessage, setWriteMessage] = useState('')
  const inFlight = useRef<AbortController | null>(null)
  useEffect(
    () => () => {
      inFlight.current?.abort()
      inFlight.current = null
    },
    [currentUser.id],
  )

  const canEditDraft = Boolean(editingEvent && canEditEvent(editingEvent, currentUser))
  const activeTab = selectedTab === 'edit' && !canEditDraft ? 'calendar' : selectedTab
  const [selectedEvent, setOpenedEvent] = useState<CalendarEvent | null>(null)
  const visibleEvents = events.filter((event) => canViewEvent(event, currentUser))
  const originalEvent = visibleEvents.find((event) => event.id === selectedEvent?.id)
  let openedEvent = originalEvent ? selectedEvent : null
  if (remote && originalEvent && selectedEvent) {
    const { date } = selectedEvent
    openedEvent = getCalendarOccurrences([originalEvent], date, date)[date]?.find((item) => item.date === date) ?? null
  }
  if (remote && selectedEvent && !openedEvent && !remote.loading && !remote.error) setOpenedEvent(null)
  const editableEvent = originalEvent && canEditEvent(originalEvent, currentUser) ? originalEvent : undefined
  const [returnFocusKey, setReturnFocusKey] = useState<string | null>(null)
  const [selectedDateKey, setSelectedDateKey] = useState<string | null>(requestedDay ?? null)
  const [filter, setFilter] = useState<CalendarFilter>('all')
  const [previousUserId, setPreviousUserId] = useState(currentUser.id)
  if (currentUser.id !== previousUserId) {
    setPreviousUserId(currentUser.id)
    setSeries(undefined)
    setCheck(undefined)
    setWriteMessage('')
    setSuccess('')
    setBusy(false)
    setIsCreateTabOpen(false)
    setEditingEvent(null)
    setExportRange(null)
    setOpenedEvent(null)
    setReturnFocusKey(null)
    setActiveTab('calendar')
  }
  if (requestedDay !== previousRequestedDay) {
    setPreviousRequestedDay(requestedDay)
    // 清除網址參數時保留目前檢視與已開啟的草稿頁籤。
    if (requestedDay) {
      setVisibleDate(new Date(`${requestedDay}T00:00:00`))
      setSelectedDateKey(requestedDay)
      setView('day')
      setOpenedEvent(null)
      setReturnFocusKey(null)
      setActiveTab('calendar')
    }
  }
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
  const setRange = remote?.setRange
  useEffect(() => {
    setRange?.(queryRange(from, to))
    return () => setRange?.('')
  }, [from, to, setRange])

  // 月／週套用範圍篩選，日檢視顯示當天各範圍的行程。
  const eventsByDate = getCalendarOccurrences(
    visibleEvents.filter((event) => view === 'day' || filter === 'all' || event.scope === filter),
    from,
    to,
  )
  const unreadEventIds = new Set(unreadNoticesByEvent.keys())
  const hiddenUnreadScopes = new Set<EventScope>()
  if (view !== 'day' && filter !== 'all') {
    const hiddenUnreadByDate = getCalendarOccurrences(
      visibleEvents.filter((event) => unreadEventIds.has(event.id) && event.scope !== filter),
      from,
      to,
    )
    for (const dayEvents of Object.values(hiddenUnreadByDate)) {
      for (const event of dayEvents) hiddenUnreadScopes.add(event.scope)
    }
  }

  // 打開行程詳情時，只清除目前使用者對該行程的紅點。
  function openEvent(event: CalendarEvent) {
    setSuccess('')
    markEventRead(event.id)
    setOpenedEvent(event)
  }

  // 依檢視移動一個月、一週或一天。
  function movePeriod(amount: number) {
    setSuccess('')
    setVisibleDate(view === 'month' ? new Date(year, month + amount, 1) : addDays(visibleDate, amount * (view === 'week' ? 7 : 1)))
    setSelectedDateKey(null)
  }

  // 依目前模式的日期移動到包含今天的檢視。
  function returnToToday() {
    const today = new Date(`${todayKey}T00:00:00`)
    setVisibleDate(today)
    setSelectedDateKey(null)
  }

  // 套用日期選擇器的日期並標出對應的日期格。
  function selectDate(date: Date) {
    setSuccess('')
    setVisibleDate(date)
    setSelectedDateKey(getDateKey(date))
  }

  // 從月份日期格或週檢視欄位開啟指定日期。
  function openDay(date: Date) {
    selectDate(date)
    setReturnFocusKey(null)
    setView('day')
  }

  // 返回同一天的時間軸並聚焦原本的行程。
  function returnToDay() {
    setReturnFocusKey(openedEvent && getOccurrenceKey(openedEvent))
    setOpenedEvent(null)
  }

  // 刪除行程時，使用者可能還有另一筆未送出的編輯草稿。
  function closeAffectedTab(source?: CalendarEvent) {
    if (!source) closeCreateTab()
    else if (editingEvent?.id === source.id) closeEditTab()
  }

  // 依回應保留或清除草稿，寫入狀態不明時先核對。
  async function reconcile(error: unknown, draft: CalendarEventDraft | null, source: CalendarEvent | undefined, signal: AbortSignal) {
    const recovery = await recoverWrite(error, draft, source)
    if (signal.aborted || !remote) return
    setWriteMessage(recovery.message)
    if (recovery.kind === 'discard') {
      if (error instanceof ApiError && error.status === 401) {
        setEditingEvent(null)
        setIsCreateTabOpen(false)
        setActiveTab('calendar')
      } else closeAffectedTab(source)
      setOpenedEvent(null)
      setCheck(undefined)
      remote.refresh()
    } else if (recovery.kind === 'review' || recovery.kind === 'blocked') {
      setCheck({ draft, source, reviewed: recovery.kind === 'review' })
      remote.refresh()
    }
  }

  async function persist(draft: CalendarEventDraft | null, source?: CalendarEvent, confirmed = false) {
    if (!remote || check || inFlight.current || (!draft && !source)) return
    if (source && !canEditEvent(source, currentUser)) return
    if (draft && (source?.repeat || draft.repeat) && !confirmed) {
      setSeries({ draft, source })
      return
    }
    const controller = new AbortController()
    inFlight.current = controller
    setBusy(true)
    setWriteMessage('')
    setSuccess('')
    try {
      const saved = draft ? await savePersonal(draft, source) : undefined
      if (!draft && source) await removePersonal(source)
      if (controller.signal.aborted) return
      closeAffectedTab(source)
      setOpenedEvent(null)
      setReturnFocusKey(null)
      if (saved) openDay(new Date(saved.date + 'T00:00'))
      setSuccess(saved ? '行程已儲存' : '行程已刪除')
      remote.refresh()
    } catch (error) {
      if (!controller.signal.aborted) await reconcile(error, draft, source, controller.signal)
    } finally {
      if (!controller.signal.aborted) {
        inFlight.current = null
        setBusy(false)
      }
    }
  }

  function createEvent(draft: CalendarEventDraft) {
    if (remote) return void persist(draft)
    const event = {
      ...draft,
      id: crypto.randomUUID(),
      creatorId: currentUser.id,
      creator: currentUser.name,
    }
    dispatch({ type: 'create', event, actor: currentUser, noticeId: event.id, time: new Date().toISOString() })
    setOpenedEvent(null)
    openDay(new Date(`${event.date}T00:00`))
    setReturnFocusKey(getOccurrenceKey(event))
    closeCreateTab()
  }

  // 關閉才丟棄草稿，切換頁籤時表單會保持掛載。
  function closeCreateTab() {
    setIsCreateTabOpen(false)
    setActiveTab('calendar')
  }

  // 從原始行程編輯，讓重複或跨日的小卡共用同一筆資料。
  function openEditTab() {
    setSuccess('')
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
    if (!editingEvent || !canEditDraft || !canChangeEventScope(editingEvent, currentUser, draft.scope)) return
    if (remote) return void persist(draft, editingEvent)
    const updated = { ...editingEvent, ...draft }
    dispatch({
      type: 'update',
      eventId: updated.id,
      draft,
      actor: currentUser,
      noticeId: crypto.randomUUID(),
      time: new Date().toISOString(),
    })
    setOpenedEvent(updated)
    openDay(new Date(`${updated.date}T00:00`))
    closeEditTab()
  }

  // 移除原始行程後，從同一天的時間軸繼續瀏覽。
  function deleteEvent() {
    if (!editableEvent) return
    if (remote) return void persist(null, editableEvent)
    dispatch({
      type: 'cancel',
      eventId: editableEvent.id,
      actor: currentUser,
      noticeId: crypto.randomUUID(),
      time: new Date().toISOString(),
    })
    if (editingEvent?.id === editableEvent.id) setEditingEvent(null)
    setOpenedEvent(null)
    setReturnFocusKey(null)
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
          if (busy || check) return
          if (id === 'create') setIsCreateTabOpen(false)
          if (id === 'edit') setEditingEvent(null)
          if (id === 'export') setExportRange(null)
          setActiveTab('calendar')
        },
      })
    }
    return items
  }, [busy, check, activeTab, canEditDraft, exportRange, isCreateTabOpen])
  useTopBarTabs(tabs)

  return (
    <div className="calendar-page" aria-busy={busy}>
      {series && (
        <Dialog
          title="儲存整個重複系列？"
          onClose={() => setSeries(undefined)}
          actions={
            <>
              <Button variant="secondary" autoFocus onClick={() => setSeries(undefined)}>
                取消
              </Button>
              <Button
                disabled={busy}
                onClick={() => {
                  setSeries(undefined)
                  void persist(series.draft, series.source, true)
                }}
              >
                儲存整個系列
              </Button>
            </>
          }
        >
          <p>「{series.draft.title}」的變更會套用至整個重複系列。</p>
        </Dialog>
      )}
      {success && (
        <p role="status" className="p-3 text-sm text-ink-2">
          {success}
          {remote?.error && '，清單更新失敗，請重新載入。'}
        </p>
      )}
      {busy && (
        <p role="status" className="p-3 text-sm text-ink-2">
          正在更新行程…
        </p>
      )}
      {writeMessage && (
        <div role="alert" className="flex flex-wrap items-center gap-3 rounded border border-line p-3 text-sm">
          {writeMessage}
          {check && (
            <button
              type="button"
              disabled={busy}
              onClick={async () => {
                if (check.reviewed) {
                  setCheck(undefined)
                  setWriteMessage('')
                  return
                }
                const operation = new AbortController()
                inFlight.current = operation
                setBusy(true)
                try {
                  await reconcile(new Error('核對'), check.draft, check.source, operation.signal)
                } finally {
                  if (!operation.signal.aborted) {
                    inFlight.current = null
                    setBusy(false)
                  }
                }
              }}
            >
              {check.reviewed ? '已核對，解除送出鎖定' : '重新核對行程'}
            </button>
          )}
        </div>
      )}
      {remote?.inbox?.error && (
        <p aria-live="polite" className="flex items-center gap-3 rounded border border-line p-3 text-sm">
          {remote.inbox.error}
          <Button variant="secondary" onClick={remote.inbox.retry}>
            重新查詢未讀
          </Button>
        </p>
      )}
      {remote?.loading && (
        <p role="status" className="p-3 text-sm text-ink-2">
          載入行程中…
        </p>
      )}
      {remote?.error && (
        <p role="alert" className="flex items-center gap-3 rounded border border-line p-3 text-sm">
          {remote.error}{' '}
          <Button variant="secondary" onClick={remote.retry}>
            重新載入
          </Button>
        </p>
      )}
      {remote && view !== 'day' && !remote.loading && !remote.error && !Object.values(eventsByDate).some((day) => day.length) && (
        <p role="status" className="p-3 text-sm text-ink-2">
          {filter === 'all' ? '此區間沒有行程' : '此區間沒有符合篩選的行程'}
        </p>
      )}
      {isCreateTabOpen && (
        <div hidden={activeTab !== 'create'}>
          <CalendarEventForm
            busy={writeLocked}
            personalOnly={!!remote}
            initialDate={getDateKey(visibleDate)}
            onSave={createEvent}
            onCancel={closeCreateTab}
          />
        </div>
      )}
      {editingEvent && canEditDraft && (
        <div hidden={activeTab !== 'edit'}>
          <CalendarEventForm
            busy={writeLocked}
            personalOnly={!!remote}
            key={editingEvent.id}
            initialDate={editingEvent.date}
            editingEvent={editingEvent}
            disablePersonal={!canChangeEventScope(editingEvent, currentUser, 'personal')}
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
            loadEvents={
              remote
                ? async (start, end, signal) =>
                    (await listEvents(start, end, signal)).filter(
                      (item) => canViewEvent(item, currentUser) && (exportRange.scope === 'all' || item.scope === exportRange.scope),
                    )
                : undefined
            }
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
            onEdit={!writeLocked && editableEvent ? openEditTab : undefined}
            onDelete={!writeLocked && editableEvent ? deleteEvent : undefined}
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
                        setReturnFocusKey(null)
                        setSuccess('')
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
                    setSuccess('')
                    setIsCreateTabOpen(true)
                    setActiveTab('create')
                  }}
                >
                  新增行程
                </button>
              </div>

              {view === 'month' ? (
                <div className="calendar-grid" role="grid" aria-label={`${year} 年 ${month + 1} 月`}>
                  {WEEK_COLUMNS.map((weekday) => (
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
                              title={event.allDay ? `${event.title} · ${ALL_DAY_LABEL}` : event.title}
                              onClick={() => openDay(date)}
                            >
                              {event.allDay ? (
                                <span className="event-card-all-day">{ALL_DAY_LABEL}</span>
                              ) : (
                                <time>{getEventDayTimes(event, dateKey).start}</time>
                              )}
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
                  showEmpty={!remote || (!remote.loading && !remote.error)}
                  onOpenDay={openDay}
                  onOpenEvent={openEvent}
                  unreadEventIds={unreadEventIds}
                  returnFocusKey={returnFocusKey}
                />
              )}
              {!remote && <p className="demo-note">畫面行程為假資料，僅供展示</p>}
            </section>
          </>
        )}
      </div>
    </div>
  )
}
