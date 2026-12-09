/** 行事曆展示用的假資料。 */
import type { CalendarEvent } from '../calendar'
import { departmentLabels } from '../../../types'

export const DEMO_DEPARTMENTS = Object.values(departmentLabels)

export const MOCK_CALENDAR_EVENTS: CalendarEvent[] = [
  // 2026 年 11 月 Penpot 範例畫面的假資料
  {
    id: 'nov-23-planning',
    date: '2026-11-23',
    time: '09:30',
    endTime: '10:30',
    title: '專案晨會',
    scope: 'department',
    department: '業務部',
    creatorId: 8,
    creator: '陳志豪',
    participants: ['王小明'],
  },
  {
    id: 'nov-23-requirements',
    date: '2026-11-23',
    time: '11:00',
    endTime: '11:30',
    title: '需求討論',
    scope: 'department',
    department: '業務部',
    creatorId: 9,
    creator: '王小明',
    participants: ['陳志豪', '林冠宇', '黃怡君'],
    description: '同步本週進度、風險與待辦事項。',
  },
  { id: 'nov-23-handoff', date: '2026-11-23', time: '13:00', endTime: '13:30', title: '設計交接', scope: 'department' },
  { id: 'nov-23-review', date: '2026-11-23', time: '15:00', endTime: '15:30', title: '文件審閱', scope: 'department' },
  { id: 'nov-23-follow-up', date: '2026-11-23', time: '16:30', endTime: '17:00', title: '客戶回覆整理', scope: 'department' },
  {
    id: 'nov-24-reminder',
    date: '2026-11-24',
    time: '10:00',
    endTime: '10:30',
    title: '個人提醒',
    scope: 'personal',
    creatorId: 9,
    creator: '王小明',
  },
  { id: 'nov-24-design-review', date: '2026-11-24', time: '14:00', endTime: '15:00', title: '設計檢視', scope: 'company' },
  { id: 'nov-27-company', date: '2026-11-27', time: '11:00', endTime: '11:30', title: '全員交流會', scope: 'company' },

  { id: 'nov-25-collaboration', date: '2026-11-25', time: '10:00', endTime: '12:00', title: '專案協作會議', scope: 'department' },
  { id: 'nov-25-meeting', date: '2026-11-25', time: '10:30', endTime: '11:30', title: '公司月會', scope: 'company' },
  {
    id: 'nov-25-personal',
    date: '2026-11-25',
    time: '13:30',
    endTime: '14:30',
    title: '個人進度整理',
    scope: 'personal',
    creatorId: 9,
    creator: '王小明',
  },

  // 鄰近月份也放入少量假行程，方便檢查月份切換
  { id: 'oct-14-department', date: '2026-10-14', time: '10:30', endTime: '11:00', title: '部門週會', scope: 'department' },
  {
    id: 'oct-21-personal',
    date: '2026-10-21',
    time: '15:00',
    endTime: '15:30',
    title: '文件整理',
    scope: 'personal',
    creatorId: 9,
    creator: '王小明',
  },
  { id: 'dec-02-company', date: '2026-12-02', time: '09:00', endTime: '09:30', title: '月初公告', scope: 'company' },
  {
    id: 'dec-10-department',
    date: '2026-12-10',
    time: '14:30',
    endTime: '15:00',
    title: '專案進度會議',
    scope: 'department',
    department: '業務部',
    creatorId: 8,
    creator: '陳志豪',
    participants: ['王小明', '林冠宇'],
  },
  {
    id: 'dec-18-personal',
    date: '2026-12-18',
    time: '16:00',
    endTime: '16:30',
    title: '待辦提醒',
    scope: 'personal',
    creatorId: 9,
    creator: '王小明',
  },
]
