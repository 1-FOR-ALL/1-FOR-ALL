/** Penpot 新增行程表單，含日期、全天、重複及部門參與者設定。 */
import { useId, useRef, useState, type FormEvent, type MouseEvent } from 'react'
import {
  EVENT_SCOPE_LABELS,
  ALL_DAY_LABEL,
  EVENT_FIELD_LIMITS,
  type CalendarEvent,
  type CalendarEventDraft,
  type CalendarRepeat,
  type EventScope,
} from '../calendar'
import { DEMO_DEPARTMENTS } from '../data/mockEvents'
import { getCalendarDepartments } from '../utils/calendarDepartments'
import { getDateKey, WEEKDAYS } from '../utils/calendarDates'
import { CalendarParticipantPicker } from './CalendarParticipantPicker'

const SCOPES = Object.keys(EVENT_SCOPE_LABELS) as EventScope[]

// 讓整個欄位開啟原生選擇器，並保留瀏覽器原本的鍵盤輸入。
function openDateTimePicker({ currentTarget }: MouseEvent<HTMLInputElement>) {
  try {
    currentTarget.showPicker?.()
  } catch (error) {
    // 瀏覽器拒絕開啟時，保留原生欄位的操作方式。
    if (!(error instanceof DOMException)) throw error
  }
}
type FieldErrors = Partial<
  Record<'title' | 'date' | 'endDate' | 'time' | 'endTime' | 'repeatInterval' | 'description' | 'location' | 'meetingLink', string>
>
const ORDINALS = ['一', '二', '三', '四', '五']

// 當日期是今天，預填下一個半小時及其結束時間。
function companyNow() {
  const parts = new Intl.DateTimeFormat('sv-SE', {
    timeZone: 'Asia/Taipei',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(new Date())
  const read = (field: string) => Number(parts.find((p) => p.type === field)?.value)
  return new Date(read('year'), read('month') - 1, read('day'), read('hour'), read('minute'), read('second'))
}
function getInitialTimes(initialDate: string, personalOnly: boolean) {
  const now = personalOnly ? companyNow() : new Date()
  const today = getDateKey(now)
  if (initialDate > today) return { date: initialDate, endDate: initialDate, time: '09:00', endTime: '09:30', allDayDate: initialDate }
  const halfHour = 30 * 60_000
  const start = new Date((Math.floor(now.getTime() / halfHour) + 1) * halfHour)
  const end = new Date(start.getTime() + halfHour)
  return {
    date: getDateKey(start),
    endDate: getDateKey(end),
    allDayDate: today,
    time: start.toTimeString().slice(0, 5),
    endTime: end.toTimeString().slice(0, 5),
  }
}

// 讀取欄位並檢查必填資料與時間順序，成功後交給日曆顯示。
export function CalendarEventForm({
  initialDate,
  editingEvent,
  onSave,
  onCancel,
  busy = false,
  personalOnly = false,
  disablePersonal = false,
}: {
  initialDate: string
  editingEvent?: CalendarEvent
  busy?: boolean
  personalOnly?: boolean
  disablePersonal?: boolean
  onSave: (event: CalendarEventDraft) => void
  onCancel: () => void
}) {
  const fieldId = useId()
  const today = getDateKey(personalOnly ? companyNow() : new Date())
  const [initial] = useState(() =>
    editingEvent
      ? {
          ...editingEvent,
          endDate: editingEvent.endDate ?? editingEvent.date,
          allDayDate: editingEvent.date,
          time: editingEvent.allDay ? '09:00' : editingEvent.time,
          endTime: editingEvent.allDay ? '09:30' : editingEvent.endTime,
        }
      : getInitialTimes(initialDate, personalOnly),
  )
  const [date, setDate] = useState(initial.date)
  const [endDate, setEndDate] = useState(initial.endDate)
  const startDateTouched = useRef(false)
  const endDateTouched = useRef(false)
  const [allDay, setAllDay] = useState(editingEvent?.allDay ?? false)
  const repeat = editingEvent?.repeat
  const [frequency, setFrequency] = useState(repeat ? (repeat.custom || repeat.interval > 1 ? 'custom' : repeat.frequency) : 'none')
  const [department, setDepartment] = useState(editingEvent?.department ?? DEMO_DEPARTMENTS[0])
  const [participants, setParticipants] = useState(editingEvent?.participants ?? [])
  const selectedDepartments = getCalendarDepartments(participants)
  const [pickingParticipants, setPickingParticipants] = useState(false)
  const participantButton = useRef<HTMLButtonElement>(null)
  const [scope, setScope] = useState<EventScope>(editingEvent?.scope ?? 'personal')
  const [errors, setErrors] = useState<FieldErrors>({})
  const chosenDate = new Date(`${date}T00:00`)
  const weekday = WEEKDAYS[chosenDate.getDay()]
  const ordinal = ORDINALS[Math.floor((chosenDate.getDate() - 1) / 7)]

  // 移動開始日期時，自動帶動原為同日或已落在開始前的結束日期。
  function changeDate(value: string) {
    startDateTouched.current = true
    if (value && (endDate === date || endDate < value)) {
      // 以手選開始日期帶動的結束日，也是使用者的日期選擇。
      endDateTouched.current = true
      setEndDate(value)
    }
    setDate(value)
  }

  // 使用開啟草稿時的預設日期，不受行事曆檢視切換影響。
  function toggleAllDay() {
    if (!editingEvent) {
      const nextDate = startDateTouched.current ? date : allDay ? initial.date : initial.allDayDate
      const nextEndDate = endDateTouched.current ? endDate : allDay ? initial.endDate : initial.allDayDate
      setDate(nextDate)
      setEndDate(nextDate && nextEndDate && nextEndDate < nextDate ? nextDate : nextEndDate)
    }
    setAllDay(!allDay)
    setErrors({})
  }

  // 收合右欄選人區後，將焦點移回開啟按鈕。
  function closePicker() {
    setPickingParticipants(false)
    requestAnimationFrame(() => participantButton.current?.focus())
  }

  // 保留輸入內容，讓使用者修正後在同一頁重送。
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (
      (personalOnly &&
        (scope !== 'personal' || (editingEvent && (editingEvent.scope !== 'personal' || editingEvent.canManage !== true)))) ||
      pickingParticipants ||
      (disablePersonal && scope === 'personal')
    )
      return
    const form = event.currentTarget
    const data = new FormData(form)
    const title = String(data.get('title') ?? '').trim()
    const description = String(data.get('description') ?? '').trim()
    const location = String(data.get('location') ?? '').trim()
    const meetingLink = String(data.get('meetingLink') ?? '').trim()
    const date = String(data.get('date') ?? '')
    const endDate = String(data.get('endDate') ?? '')
    const time = allDay ? '' : String(data.get('time') ?? '')
    const endTime = allDay ? '' : String(data.get('endTime') ?? '')
    const now = personalOnly ? companyNow() : new Date()
    const originalStartDate = personalOnly ? !!editingEvent : editingEvent?.date === date
    const interval = frequency === 'custom' ? Number(data.get('repeatInterval')) : 1
    const nextErrors: FieldErrors = {}
    if (!title) nextErrors.title = '行程標題為必填'
    else if (title.length > 120) nextErrors.title = '最多可輸入 120 字'
    if (personalOnly && date && (date < '2000-01-01' || date > '2100-12-31')) nextErrors.date = '日期須介於 2000 至 2100 年'
    if (personalOnly && endDate && (endDate < '2000-01-01' || endDate > '2100-12-31')) nextErrors.endDate = '日期須介於 2000 至 2100 年'
    for (const field of Object.keys(EVENT_FIELD_LIMITS) as (keyof typeof EVENT_FIELD_LIMITS)[]) {
      const value = { description, location, meetingLink }[field]
      if (value.length > EVENT_FIELD_LIMITS[field]) nextErrors[field] = `最多可輸入 ${EVENT_FIELD_LIMITS[field]} 字`
    }
    if (!nextErrors.meetingLink && meetingLink && (!/^https?:\/\//i.test(meetingLink) || !URL.canParse(meetingLink))) {
      nextErrors.meetingLink = '請輸入有效的 HTTP 或 HTTPS 會議連結'
    }
    if (!date) nextErrors.date = '請選擇開始日期'
    else if (!originalStartDate && date < getDateKey(now)) nextErrors.date = '開始日期不可早於今天'
    if (!endDate) nextErrors.endDate = '請選擇結束日期'
    else if (date && endDate < date) nextErrors.endDate = '結束日期不可早於開始日期'
    if (!allDay) {
      if (!time) nextErrors.time = '請選擇開始時間'
      else if (!originalStartDate && date && new Date(`${date}T${time}`) <= now) nextErrors.time = '開始時間須晚於現在'
      if (!endTime) nextErrors.endTime = '請選擇結束時間'
      else if (date === endDate && time && endTime <= time) nextErrors.endTime = '結束時間須晚於開始時間'
    }
    if (!Number.isInteger(interval) || interval < 1 || interval > 99) nextErrors.repeatInterval = '請輸入 1 到 99 的整數'
    setErrors(nextErrors)

    const firstInvalid = Object.keys(nextErrors)[0]
    if (firstInvalid) {
      const field = form.elements.namedItem(firstInvalid)
      if (field instanceof HTMLElement) field.focus()
      return
    }

    onSave({
      title,
      date,
      endDate,
      time,
      endTime,
      allDay,
      scope,
      repeat:
        frequency === 'none'
          ? undefined
          : {
              frequency: (frequency === 'custom' ? data.get('customFrequency') : frequency) as CalendarRepeat['frequency'],
              interval,
              custom: frequency === 'custom',
            },
      description,
      location: location || undefined,
      meetingLink: meetingLink || undefined,
      department: scope === 'department' ? (selectedDepartments[0] ?? department) : undefined,
      participants: scope === 'department' ? participants : undefined,
    })
  }

  return (
    <section className="calendar-detail calendar-event-form" aria-label={editingEvent ? '編輯行程' : '新增行程'}>
      <h1>{editingEvent ? '編輯行程' : '新增行程'}</h1>
      <form noValidate onSubmit={submit}>
        <div className="event-form-columns">
          <div className="event-form-fields">
            <label>
              行程標題 *
              <input
                name="title"
                defaultValue={editingEvent?.title}
                required
                maxLength={120}
                autoFocus
                aria-invalid={Boolean(errors.title)}
                aria-describedby={errors.title ? `${fieldId}-event-title-error` : undefined}
              />
              {errors.title && (
                <span id={`${fieldId}-event-title-error`} role="alert">
                  {errors.title}
                </span>
              )}
            </label>
            <label>
              行程說明（最多 2000 字）
              <textarea
                name="description"
                rows={2}
                defaultValue={editingEvent?.description}
                aria-invalid={Boolean(errors.description)}
                aria-describedby={errors.description ? `${fieldId}-description-error` : undefined}
              />
              {errors.description && (
                <span id={`${fieldId}-description-error`} role="alert">
                  {errors.description}
                </span>
              )}
            </label>
            <label>
              地點（最多 200 字）
              <input
                name="location"
                defaultValue={editingEvent?.location}
                aria-invalid={Boolean(errors.location)}
                aria-describedby={errors.location ? `${fieldId}-location-error` : undefined}
              />
              {errors.location && (
                <span id={`${fieldId}-location-error`} role="alert">
                  {errors.location}
                </span>
              )}
            </label>
            <label>
              會議連結（最多 2000 字）
              <input
                name="meetingLink"
                type="url"
                defaultValue={editingEvent?.meetingLink}
                aria-invalid={Boolean(errors.meetingLink)}
                aria-describedby={errors.meetingLink ? `${fieldId}-meeting-link-error` : undefined}
              />
              {errors.meetingLink && (
                <span id={`${fieldId}-meeting-link-error`} role="alert">
                  {errors.meetingLink}
                </span>
              )}
            </label>
            <label>
              開始日期 *
              <input
                name="date"
                type="date"
                onClick={openDateTimePicker}
                required
                min={editingEvent && editingEvent.date < today ? editingEvent.date : today}
                value={date}
                onInput={(event) => changeDate(event.currentTarget.value)}
                aria-invalid={Boolean(errors.date)}
                aria-describedby={errors.date ? `${fieldId}-event-date-error` : undefined}
              />
              {errors.date && (
                <span id={`${fieldId}-event-date-error`} role="alert">
                  {errors.date}
                </span>
              )}
            </label>
            <label>
              結束日期 *
              <input
                name="endDate"
                type="date"
                onClick={openDateTimePicker}
                required
                min={date || today}
                value={endDate}
                onInput={(event) => {
                  endDateTouched.current = true
                  setEndDate(event.currentTarget.value)
                }}
                aria-invalid={Boolean(errors.endDate)}
                aria-describedby={errors.endDate ? `${fieldId}-event-end-date-error` : undefined}
              />
              {errors.endDate && (
                <span id={`${fieldId}-event-end-date-error`} role="alert">
                  {errors.endDate}
                </span>
              )}
            </label>
            <label hidden={allDay}>
              開始時間 *
              <input
                name="time"
                type="time"
                onClick={openDateTimePicker}
                defaultValue={initial.time}
                required={!allDay}
                disabled={allDay}
                hidden={allDay}
                aria-invalid={!allDay && Boolean(errors.time)}
                aria-describedby={!allDay && errors.time ? `${fieldId}-event-time-error` : undefined}
              />
              {!allDay && errors.time && (
                <span id={`${fieldId}-event-time-error`} role="alert">
                  {errors.time}
                </span>
              )}
            </label>
            <label hidden={allDay}>
              結束時間 *
              <input
                name="endTime"
                type="time"
                onClick={openDateTimePicker}
                defaultValue={initial.endTime}
                required={!allDay}
                disabled={allDay}
                hidden={allDay}
                aria-invalid={!allDay && Boolean(errors.endTime)}
                aria-describedby={!allDay && errors.endTime ? `${fieldId}-event-end-time-error` : undefined}
              />
              {!allDay && errors.endTime && (
                <span id={`${fieldId}-event-end-time-error`} role="alert">
                  {errors.endTime}
                </span>
              )}
            </label>
            <div className="event-form-extra">
              <button type="button" aria-pressed={allDay} onClick={toggleAllDay}>
                {ALL_DAY_LABEL}
              </button>
              <select aria-label="重複設定" value={frequency} onChange={(event) => setFrequency(event.target.value)}>
                <option value="none">不重複</option>
                <option value="daily">每天</option>
                <option value="weekly">{weekday ? `每週${weekday}` : '每週'}</option>
                <option value="monthly">{weekday ? `每月第${ordinal}個星期${weekday}` : '每月'}</option>
                <option value="custom">自訂</option>
              </select>
            </div>
            {frequency === 'custom' && (
              <>
                <label>
                  重複間隔
                  <input
                    name="repeatInterval"
                    type="number"
                    min={1}
                    max={99}
                    defaultValue={repeat?.interval ?? 1}
                    aria-invalid={Boolean(errors.repeatInterval)}
                    aria-describedby={errors.repeatInterval ? `${fieldId}-repeat-error` : undefined}
                  />
                  {errors.repeatInterval && (
                    <span id={`${fieldId}-repeat-error`} role="alert">
                      {errors.repeatInterval}
                    </span>
                  )}
                </label>
                <label>
                  重複單位
                  <select name="customFrequency" defaultValue={repeat?.frequency}>
                    <option value="daily">天</option>
                    <option value="weekly">週</option>
                    <option value="monthly">月（同序星期）</option>
                  </select>
                </label>
              </>
            )}
          </div>
          <div className="event-form-scope">
            <fieldset>
              <legend>行程範圍</legend>
              <div className="event-form-scope-options">
                {SCOPES.filter((option) => !personalOnly || option === 'personal').map((option) => (
                  <button
                    type="button"
                    key={option}
                    aria-pressed={scope === option}
                    disabled={disablePersonal && option === 'personal'}
                    onClick={() => {
                      setScope(option)
                      if (option !== scope) setPickingParticipants(option === 'department')
                    }}
                  >
                    {EVENT_SCOPE_LABELS[option]}
                  </button>
                ))}
              </div>
              {disablePersonal && <p className="demo-note">管理他人行程時，不可變更為個人行程。</p>}
            </fieldset>
            {scope === 'department' &&
              (pickingParticipants ? (
                <CalendarParticipantPicker
                  department={department}
                  selected={participants}
                  onConfirm={(names, group) => {
                    setParticipants(names)
                    setDepartment(group)
                    closePicker()
                  }}
                  onCancel={closePicker}
                />
              ) : (
                <>
                  <p>參與者</p>
                  {selectedDepartments.length > 0 && (
                    <p className="demo-note">
                      {selectedDepartments.length > 1 ? '跨部門' : '部門'}｜{selectedDepartments.join('、')}
                    </p>
                  )}
                  <p className="demo-note">{participants.join('、') || '尚未選擇參與者'}</p>
                  <button ref={participantButton} type="button" aria-expanded={false} onClick={() => setPickingParticipants(true)}>
                    選擇參與者
                  </button>
                </>
              ))}
          </div>
        </div>
        <footer className="event-form-footer">
          <p className="demo-note">
            {repeat && '儲存會套用至整個重複行程。'}
            {!personalOnly && '示範行程的變更會保留到頁面重新整理為止。'}
          </p>
          <button type="button" disabled={busy} onClick={onCancel}>
            取消
          </button>
          <button className="event-form-primary" type="submit" disabled={busy || pickingParticipants}>
            {editingEvent ? '儲存變更' : '建立行程'}
          </button>
        </footer>
      </form>
    </section>
  )
}
