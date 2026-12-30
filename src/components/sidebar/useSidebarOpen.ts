import { useEffect, useState, useSyncExternalStore } from 'react'
import { readLocalPreference, writeLocalPreference } from '../../lib/localPreferences'

export const SIDEBAR_STORAGE_KEY = 'eip.sidebarCollapsed'

/** 窄螢幕的判斷條件，與 Tailwind 的 `max-sm:`（小於 640px）相同 */
export const NARROW_QUERY = '(width < 40rem)'

function subscribeNarrow(onChange: () => void) {
  const media = window.matchMedia?.(NARROW_QUERY)
  if (!media) return () => {}
  media.addEventListener('change', onChange)
  return () => media.removeEventListener('change', onChange)
}

const isNarrow = () => Boolean(window.matchMedia?.(NARROW_QUERY).matches)

/**
 * 側欄的展開狀態。
 * - 寬螢幕：使用者手動收合／展開，並記在瀏覽器偏好裡。
 * - 窄螢幕（手機）：預設收合；展開時是浮在內容上方的浮動模式（overlay），換頁或按 Esc 會自動收合，
 *   而且不寫進偏好，回到寬螢幕時仍是原本的設定。
 */
export function useSidebarOpen(pathname: string) {
  const overlay = useSyncExternalStore(subscribeNarrow, isNarrow, () => false)
  const [collapsed, setCollapsed] = useState(() => readLocalPreference(SIDEBAR_STORAGE_KEY) === 'true')
  // 窄螢幕：記下「在哪一頁展開的」，網址一變就視為收合，不需要另外監聽換頁
  const [openAtPath, setOpenAtPath] = useState<string | null>(null)

  const open = overlay ? openAtPath === pathname : !collapsed

  const setOpen = (next: boolean) => {
    if (overlay) {
      setOpenAtPath(next ? pathname : null)
      return
    }
    writeLocalPreference(SIDEBAR_STORAGE_KEY, String(!next))
    setCollapsed(!next)
  }

  const overlayOpen = overlay && open
  useEffect(() => {
    if (!overlayOpen) return
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpenAtPath(null)
    }
    document.addEventListener('keydown', onKeyDown)
    return () => document.removeEventListener('keydown', onKeyDown)
  }, [overlayOpen])

  return { open, overlay, expand: () => setOpen(true), collapse: () => setOpen(false) }
}
