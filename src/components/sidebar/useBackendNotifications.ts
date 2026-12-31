import { useCallback, useEffect, useRef, useState } from 'react'
import type { BackendNotification } from '../../app/featureModules'
import { fetchBackendNotifications, markAllNotificationsRead } from './backendNotifications'

/** 分頁可見時重讀通知的間隔（與留言板相同） */
export const BACKEND_NOTIFICATION_REFRESH_MS = 30_000

export interface BackendNotificationsState {
  /** 最近一次成功讀到的通知；還沒讀成功過時為 null */
  notices: readonly BackendNotification[] | null
  /** 還沒讀成功過，而且最近一次讀取失敗 */
  failed: boolean
  /** 立即重讀 */
  refresh: () => void
  /** 打開鈴鐺時呼叫：ids 是顯示中、尚未讀取的後端通知 */
  markShownRead: (ids: readonly string[]) => void
}

/**
 * 後端模式的鈴鐺通知：掛載時讀取，分頁可見時每 30 秒、切回分頁時重讀；分頁在背景時不定時重讀。
 * 同一時間只保留最新的一次讀取，開始新讀取時取消舊的；卸載時取消進行中的請求。
 * 讀取失敗時保留上一次的清單。換登入者時由呼叫端以 key 重新掛載。
 * 打開鈴鐺時（markShownRead）顯示中有未讀：本頁立即標成已讀、取消進行中的讀取、送 PUT read-all，結束後（成功或失敗）重讀；
 * read-all 進行中不重讀。沒有未讀時只重讀。
 * enabled 為 false（示範模式）時不送任何請求；是否啟用在整個執行期間固定。
 */
export function useBackendNotifications(enabled: boolean): BackendNotificationsState {
  const [notices, setNotices] = useState<readonly BackendNotification[] | null>(null)
  const [failed, setFailed] = useState(false)
  const reading = useRef<AbortController | null>(null)
  const writing = useRef<AbortController | null>(null)
  const disposed = useRef(false)

  const refresh = useCallback(() => {
    // read-all 進行中不讀：結束後會重讀，這時讀到的可能還是未讀
    if (!enabled || disposed.current || writing.current) return
    reading.current?.abort()
    const controller = new AbortController()
    reading.current = controller
    fetchBackendNotifications(controller.signal).then(
      (list) => {
        if (controller.signal.aborted) return
        reading.current = null
        setNotices(list)
        setFailed(false)
      },
      () => {
        if (controller.signal.aborted) return
        reading.current = null
        setFailed(true)
      },
    )
  }, [enabled])

  const markShownRead = useCallback(
    (ids: readonly string[]) => {
      if (!enabled || disposed.current) return
      if (ids.length === 0) {
        refresh()
        return
      }
      // 較早送出的讀取可能在 read-all 之前讀到未讀，取消它，免得紅點被點回來；結束後再重讀
      reading.current?.abort()
      reading.current = null
      const shown = new Set(ids)
      setNotices((previous) => previous && previous.map((notice) => (shown.has(notice.id) ? { ...notice, isRead: true } : notice)))
      writing.current?.abort()
      const controller = new AbortController()
      writing.current = controller
      // 失敗不顯示錯誤：重讀到的未讀會讓紅點重新出現
      markAllNotificationsRead(controller.signal)
        .catch(() => {})
        .then(() => {
          if (controller.signal.aborted) return
          writing.current = null
          refresh()
        })
    },
    [enabled, refresh],
  )

  useEffect(() => {
    if (!enabled) return
    disposed.current = false
    refresh()
    const onTick = () => {
      if (document.visibilityState !== 'hidden') refresh()
    }
    const timer = setInterval(onTick, BACKEND_NOTIFICATION_REFRESH_MS)
    document.addEventListener('visibilitychange', onTick)
    return () => {
      disposed.current = true
      clearInterval(timer)
      document.removeEventListener('visibilitychange', onTick)
      reading.current?.abort()
      reading.current = null
      writing.current?.abort()
      writing.current = null
    }
  }, [enabled, refresh])

  return { notices, failed: notices === null && failed, refresh, markShownRead }
}
