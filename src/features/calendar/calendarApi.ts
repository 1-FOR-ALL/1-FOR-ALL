import { ApiError } from '../../lib/api/client'
import { departmentLabels, type Department } from '../../types'
import { authorizedRequest } from '../../auth/authApi'
import type { CalendarEvent, CalendarEventDraft } from './calendar'

type EventRow = {
  id: string | number
  created_by: string | number
  created_by_name: string
  participants: { employee_id: string; name: string }[]
  can_manage: boolean
  title: string
  scope: CalendarEvent['scope']
  department: string | null
  description: string | null
  meeting_link: string | null
  location: string | null
  start_date: string
  end_date: string
  all_day: boolean
  start_time: string | null
  end_time: string | null
  repeat: CalendarEvent['repeat'] | null
}

function displayDepartment(code: string | null) {
  if (!code) return undefined
  return Object.hasOwn(departmentLabels, code) ? departmentLabels[code as Department] : code
}

export function fromRow(row: EventRow): CalendarEvent {
  return {
    id: String(row.id),
    createdBy: String(row.created_by),
    creator: row.created_by_name,
    participantIds: row.participants.map((p) => String(p.employee_id)),
    participants: row.participants.map((p) => p.name),
    canManage: row.can_manage === true,
    title: row.title,
    scope: row.scope,
    department: displayDepartment(row.department),
    description: row.description ?? '',
    meetingLink: row.meeting_link ?? '',
    location: row.location ?? '',
    date: row.start_date,
    endDate: row.end_date,
    allDay: row.all_day,
    time: row.start_time ?? '',
    endTime: row.end_time ?? '',
    repeat: row.repeat ?? undefined,
  }
}

export const eventsPath = '/api/calendar/events'
export function validateEventRange(from: string, to: string) {
  const days = (Date.parse(to) - Date.parse(from)) / 86400000
  if (!Number.isInteger(days) || days < 0 || days > 366 || from < '2000-01-01' || to > '2100-12-31')
    throw new RangeError('查詢日期超出範圍')
}

export async function listEvents(from: string, to: string, signal?: AbortSignal) {
  validateEventRange(from, to)
  const rows = await authorizedRequest<EventRow[]>(eventsPath + '?' + new URLSearchParams({ from, to }), { signal })
  return rows.map(fromRow)
}

export function queryRange(from: string, to: string) {
  return [from < '2000-01-01' ? '2000-01-01' : from, to > '2100-12-31' ? '2100-12-31' : to].join('|')
}

function personalPath(event: CalendarEvent) {
  if (event.scope !== 'personal' || event.canManage !== true || !/^\d+$/.test(event.id)) throw new Error('無法管理此行程')
  return eventsPath + '/' + event.id
}

export async function savePersonal(draft: CalendarEventDraft, original?: CalendarEvent) {
  if (draft.scope !== 'personal') throw new Error('僅限個人行程')
  const body = {
    title: draft.title,
    description: draft.description ?? '',
    location: draft.location ?? '',
    meeting_link: draft.meetingLink || null,
    start_date: draft.date,
    end_date: draft.endDate ?? draft.date,
    all_day: !!draft.allDay,
    start_time: draft.allDay ? null : draft.time,
    end_time: draft.allDay ? null : draft.endTime,
    repeat: draft.repeat ? { frequency: draft.repeat.frequency, interval: draft.repeat.interval } : null,
    scope: 'personal',
    department_id: null,
    participant_ids: [],
  }
  const row = await authorizedRequest<EventRow>(original ? personalPath(original) : eventsPath, { method: original ? 'PUT' : 'POST', body })
  return fromRow(row)
}

export function removePersonal(original: CalendarEvent) {
  return authorizedRequest<void>(personalPath(original), { method: 'DELETE' })
}

export async function recoverWrite(error: unknown, draft: CalendarEventDraft | null, source?: CalendarEvent) {
  const status = error instanceof ApiError ? error.status : 0
  if (status === 400 && error instanceof ApiError) {
    if (error.code === 'START_IN_PAST') return { kind: 'draft', message: '開始時間已過，請選擇較晚的時間。' }
    const labels: Record<string, string> = {
      title: '行程標題',
      description: '行程說明',
      location: '地點',
      meeting_link: '會議連結',
      start_date: '開始日期',
      end_date: '結束日期',
      start_time: '開始時間',
      end_time: '結束時間',
      repeat: '重複設定',
    }
    const fields = [
      ...new Set(error.errors.map((item) => (Object.hasOwn(labels, item.field) ? labels[item.field] : undefined)).filter(Boolean)),
    ]
    return { kind: 'draft', message: fields.length ? '請檢查以下欄位：' + fields.join('、') + '。' : '請檢查行程欄位後再試。' }
  }
  if ([401, 403, 404].includes(status)) {
    return {
      kind: 'discard',
      message: status === 401 ? '請重新登入' : status === 403 ? '已失去行程權限，正在更新清單。' : '行程已不存在，正在更新清單。',
    }
  }
  if (status > 0 && status < 500 && status !== 408) return { kind: 'draft', message: '未能完成操作，請檢查輸入。' }
  try {
    if (source) {
      const current = fromRow(await authorizedRequest<EventRow>(personalPath(source)))
      if (current.scope !== 'personal' || !current.canManage) return { kind: 'discard', message: '行程權限已變更。' }
      return {
        kind: 'review',
        message: '寫入結果未明，查到原行程：' + current.title + ' ' + current.date + ' ' + current.time + '。請確認後再決定是否重送。',
      }
    }
    if (draft) {
      // 清單包含與查詢日重疊的行程，起日足以核對新增，也不會超過後端 366 天限制。
      const rows = await listEvents(draft.date, draft.date)
      const matches = rows.filter((e) => e.scope === 'personal' && e.title === draft.title && e.date === draft.date)
      const summary = matches.slice(0, 3).map((event) => {
        const range = event.endDate && event.endDate !== event.date ? ' 至 ' + event.endDate : ''
        return event.allDay ? event.date + range + ' 全天' : event.date + ' ' + event.time + (range || '–') + ' ' + event.endTime
      })
      return {
        kind: 'review',
        message: `寫入結果未明，查到同日同名個人行程 ${matches.length} 筆。${summary.join('、')}請核對後再決定是否重送。`,
      }
    }
  } catch (lookup) {
    if (lookup instanceof ApiError && [401, 403, 404].includes(lookup.status))
      return { kind: 'discard', message: '登入或行程已失效，請核對清單。' }
  }
  return { kind: 'blocked', message: '無法核對寫入結果，請先重新查詢。' }
}
