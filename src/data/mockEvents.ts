/** 假資料：僅供唯讀行事曆展示，尚未連接任何後端或真實行程來源。 */
export type EventScope = 'personal' | 'department' | 'company'
export const EVENT_SCOPE_LABELS = { personal: '個人', department: '部門', company: '全公司' }
export const DEMO_DEPARTMENTS = ['設計部', '業務部', '研發部']
export const WORKDAY_HOURS = { start: '09:00', end: '17:00' } as const
export const WORKDAY_LABEL = '公司上班時間'
export const DEMO_CALENDAR_USER = '王小明'
export type CalendarRepeat = { frequency: 'daily' | 'weekly' | 'monthly'; interval: number }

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
  creator?: string
  participants?: string[]
  description?: string
}

export const MOCK_CALENDAR_EVENTS: CalendarEvent[] = [
  // 2026 年 11 月 Penpot 範例畫面的假資料
  { id: 'nov-23-planning', date: '2026-11-23', time: '09:30', endTime: '10:30', title: '專案晨會', scope: 'department', department: '設計部' },
  {
    id: 'nov-23-requirements', date: '2026-11-23', time: '11:00', endTime: '11:30', title: '需求討論', scope: 'department',
    department: '設計部', creator: DEMO_CALENDAR_USER, participants: ['林小安', '陳怡君', '周子晴'],
    description: '同步本週進度、風險與待辦事項。',
  },
  { id: 'nov-23-handoff', date: '2026-11-23', time: '13:00', endTime: '13:30', title: '設計交接', scope: 'department' },
  { id: 'nov-23-review', date: '2026-11-23', time: '15:00', endTime: '15:30', title: '文件審閱', scope: 'department' },
  { id: 'nov-23-follow-up', date: '2026-11-23', time: '16:30', endTime: '17:00', title: '客戶回覆整理', scope: 'department' },
  { id: 'nov-24-reminder', date: '2026-11-24', time: '10:00', endTime: '10:30', title: '個人提醒', scope: 'personal' },
  { id: 'nov-24-design-review', date: '2026-11-24', time: '14:00', endTime: '15:00', title: '設計檢視', scope: 'company' },
  { id: 'nov-27-company', date: '2026-11-27', time: '11:00', endTime: '11:30', title: '全員交流會', scope: 'company' },

  { id: 'nov-25-collaboration', date: '2026-11-25', time: '10:00', endTime: '12:00', title: '專案協作會議', scope: 'department' },
  { id: 'nov-25-meeting', date: '2026-11-25', time: '10:30', endTime: '11:30', title: '公司月會', scope: 'company' },
  { id: 'nov-25-personal', date: '2026-11-25', time: '13:30', endTime: '14:30', title: '個人進度整理', scope: 'personal' },

  // 鄰近月份也放入少量假行程，方便檢查月份切換
  { id: 'oct-14-department', date: '2026-10-14', time: '10:30', endTime: '11:00', title: '部門週會', scope: 'department' },
  { id: 'oct-21-personal', date: '2026-10-21', time: '15:00', endTime: '15:30', title: '文件整理', scope: 'personal' },
  { id: 'dec-02-company', date: '2026-12-02', time: '09:00', endTime: '09:30', title: '月初公告', scope: 'company' },
  { id: 'dec-10-department', date: '2026-12-10', time: '14:30', endTime: '15:00', title: '專案進度會議', scope: 'department' },
  { id: 'dec-18-personal', date: '2026-12-18', time: '16:00', endTime: '16:30', title: '待辦提醒', scope: 'personal' },
]
