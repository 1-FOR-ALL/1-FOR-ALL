/** 行事曆共用的行程型別和顯示設定。 */
import type { User } from '../../types'

export type EventScope = 'personal' | 'department' | 'company'
export const EVENT_SCOPE_LABELS = { personal: '個人', department: '部門', company: '全公司' }
export const ALL_DAY_LABEL = '全天'
export const EVENT_FIELD_LIMITS = { description: 2000, location: 200, meetingLink: 2000 } as const
export type CalendarRepeat = {
  frequency: 'daily' | 'weekly' | 'monthly'
  interval: number
  custom?: boolean
}

export type CalendarEvent = {
  id: string
  date: string
  /** 全天行程不指定時間，Mock 保留空字串以相容既有型別。 */
  time: string
  endTime: string
  endDate?: string
  allDay?: boolean
  repeat?: CalendarRepeat
  title: string
  scope: EventScope
  department?: string
  createdBy?: string
  canManage?: boolean
  participantIds?: string[]
  creatorId?: number
  creator?: string
  participants?: string[]
  description?: string
  location?: string
  meetingLink?: string
}

export type CalendarEventDraft = Omit<CalendarEvent, 'id' | 'creatorId' | 'creator'>

// 全公司行程公開；個人行程限建立者，部門行程另開放給受邀者及管理員。
export function canViewEvent(event: CalendarEvent, user: User) {
  if (event.createdBy !== undefined) return true
  if (event.scope === 'company' || event.creatorId === user.id) return true
  if (event.scope !== 'department') return false
  return user.role === 'admin' || (event.participants?.includes(user.name) ?? false)
}

export function canEditEvent(event: CalendarEvent, user: User) {
  if (event.createdBy !== undefined) return event.scope === 'personal' && event.canManage === true
  return canViewEvent(event, user) && (user.role === 'admin' || event.creatorId === user.id)
}

export function canChangeEventScope(event: CalendarEvent, user: User, scope: EventScope) {
  if (event.createdBy !== undefined) return scope === 'personal' && canEditEvent(event, user)
  return canEditEvent(event, user) && (scope !== 'personal' || event.creatorId === user.id)
}
