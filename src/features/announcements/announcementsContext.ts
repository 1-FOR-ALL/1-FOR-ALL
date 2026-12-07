import { createContext, useContext } from 'react'
import type { Announcement } from './types'
import type { AnnouncementFormValues } from './validation'

export interface AnnouncementsContextValue {
  /** 目前時間，每 30 秒更新一次；畫面判斷狀態都用這個值 */
  now: Date
  /** 全部公告（含已下架）；畫面再依角色與篩選取用 */
  announcements: Announcement[]
  getAnnouncement: (id: string) => Announcement | undefined
  createAnnouncement: (values: AnnouncementFormValues) => Announcement
  updateAnnouncement: (id: string, values: AnnouncementFormValues) => void
  unpublishAnnouncement: (id: string) => void
  deleteAnnouncement: (id: string) => void
  /** 資料載入失敗（目前 mock 固定為 false） */
  loadFailed: boolean
  /** 重新載入：開關仍開著就仍失敗 */
  reload: () => void
}

export const AnnouncementsContext = createContext<AnnouncementsContextValue | null>(null)

export function useAnnouncements(): AnnouncementsContextValue {
  const value = useContext(AnnouncementsContext)
  if (!value) throw new Error('useAnnouncements 必須在 <AnnouncementsProvider> 裡使用')
  return value
}
