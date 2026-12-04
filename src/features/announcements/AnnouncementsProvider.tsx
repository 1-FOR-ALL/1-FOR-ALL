import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { useCurrentUser } from '../../auth/currentUserContext'
import { isDevLoadFailure, useDevLoadFailure } from '../../dev/devLoadFailure'
import { AnnouncementsContext, type AnnouncementsContextValue } from './announcementsContext'
import { createSeedAnnouncements } from './seed'
import * as store from './store'
import type { Announcement } from './types'

const STORAGE_KEY = 'eip.announcements'
/** 到期檢查間隔 */
const TICK_MS = 30_000

function isAnnouncementArray(value: unknown): value is Announcement[] {
  return (
    Array.isArray(value) &&
    value.every(
      (item) =>
        item &&
        typeof item.id === 'string' &&
        typeof item.title === 'string' &&
        typeof item.content === 'string' &&
        typeof item.publish_at === 'string' &&
        typeof item.expire_at === 'string',
    )
  )
}

/** 讀取存檔；沒有存檔或內容無法解析時，改用以現在時間產生的範例資料 */
function loadAnnouncements(now: Date): Announcement[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (raw) {
      const parsed: unknown = JSON.parse(raw)
      if (isAnnouncementArray(parsed)) return parsed
    }
  } catch {
    // 存檔壞掉時忽略，改用範例資料
  }
  return createSeedAnnouncements(now)
}

/** 公告 mock 資料層：公告管理與公告區讀同一份，資料存在 localStorage */
export function AnnouncementsProvider({ children }: { children: ReactNode }) {
  const { currentUser } = useCurrentUser()
  const [now, setNow] = useState(() => new Date())
  const [announcements, setAnnouncements] = useState(() => loadAnnouncements(new Date()))
  const failureSwitch = useDevLoadFailure()
  // 載入失敗會「卡住」：開關打開時立即失敗，關閉後要按「重新載入」才恢復
  const [failed, setFailed] = useState(() => isDevLoadFailure())
  const [seenSwitch, setSeenSwitch] = useState(failureSwitch)
  if (seenSwitch !== failureSwitch) {
    setSeenSwitch(failureSwitch)
    if (failureSwitch) setFailed(true)
  }

  useEffect(() => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(announcements))
  }, [announcements])

  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), TICK_MS)
    return () => clearInterval(timer)
  }, [])

  const value = useMemo<AnnouncementsContextValue>(() => {
    const touch = () => setNow(new Date())
    return {
      now,
      announcements,
      getAnnouncement: (id) => announcements.find((item) => item.id === id),
      createAnnouncement: (values) => {
        const result = store.createAnnouncement(announcements, values, {
          now: new Date(),
          userId: currentUser.id,
        })
        setAnnouncements(result.list)
        touch()
        return result.created
      },
      updateAnnouncement: (id, values) => {
        setAnnouncements(store.updateAnnouncement(announcements, id, values, new Date()))
        touch()
      },
      unpublishAnnouncement: (id) => {
        setAnnouncements(store.unpublishAnnouncement(announcements, id, new Date()))
        touch()
      },
      deleteAnnouncement: (id) => {
        setAnnouncements(store.deleteAnnouncement(announcements, id))
        touch()
      },
      loadFailed: failed,
      reload: () => {
        setFailed(isDevLoadFailure())
        setAnnouncements(loadAnnouncements(new Date()))
        touch()
      },
    }
  }, [announcements, now, currentUser.id, failed])

  return <AnnouncementsContext.Provider value={value}>{children}</AnnouncementsContext.Provider>
}
