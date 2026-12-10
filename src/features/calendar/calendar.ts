/** 行事曆共用的行程型別和顯示設定。 */
export type EventScope = 'personal' | 'department' | 'company'
export const EVENT_SCOPE_LABELS = { personal: '個人', department: '部門', company: '全公司' }
export const WORKDAY_HOURS = { start: '09:00', end: '17:00' } as const
export const WORKDAY_LABEL = '公司上班時間'
export type CalendarRepeat = {
  frequency: 'daily' | 'weekly' | 'monthly'
  interval: number
  custom?: boolean
}

export type CalendarEvent = {
  id: string
  date: string
  time: string
  endTime: string
  endDate?: string
  allDay?: boolean
  repeat?: CalendarRepeat
  title: string
  scope: EventScope
  department?: string
  creatorId?: number
  creator?: string
  participants?: string[]
  description?: string
}

export type CalendarEventDraft = Omit<CalendarEvent, 'id' | 'creatorId' | 'creator'>
