import type { Notification } from '../types'

/** 寫死的 mock 通知，後端完成後改由 API 取得。 */
export const mockNotifications: Notification[] = [
  { id: 1, title: '【公告】年終尾牙報名開始', time: '2026-12-03T09:30:00+08:00', read: false },
  { id: 2, title: '陳志豪 指派了新任務給你', time: '2026-12-02T16:10:00+08:00', read: false },
  { id: 3, title: '你的請假申請已核准', time: '2026-12-01T11:00:00+08:00', read: true },
]
