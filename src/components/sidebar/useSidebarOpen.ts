import { useEffect, useState, useSyncExternalStore } from 'react'
import { readLocalPreference, writeLocalPreference } from '../../lib/localPreferences'

export const SIDEBAR_STORAGE_KEY = 'eip.sidebarCollapsed'

/**
 * 窄螢幕的判斷條件：視窗小於 640px。
 * 用 px 不用 rem：media query 裡的 rem 跟著瀏覽器的預設字級走（字級 24px 時 40rem 是 960px），
 * 字級調大的桌面視窗會被當成窄螢幕。
 */
export const NARROW_QUERY = '(width < 640px)'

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
  // 窄螢幕這一次有沒有展開。只在「同一頁、而且一直是窄螢幕」的期間有效：
  // 換頁或離開窄螢幕時重設，之後回到原本那一頁或再縮窄都不會自己展開
  const [narrowOpen, setNarrowOpen] = useState(false)
  const scope = overlay ? pathname : null
  const [narrowScope, setNarrowScope] = useState(scope)
  if (narrowScope !== scope) {
    setNarrowScope(scope)
    setNarrowOpen(false)
  }

  const open = overlay ? narrowOpen && narrowScope === scope : !collapsed

  const setOpen = (next: boolean) => {
    if (overlay) {
      setNarrowOpen(next)
      return
    }
    writeLocalPreference(SIDEBAR_STORAGE_KEY, String(!next))
    setCollapsed(!next)
  }

  const overlayOpen = overlay && open
  useEffect(() => {
    if (!overlayOpen) return
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setNarrowOpen(false)
    }
    document.addEventListener('keydown', onKeyDown)
    return () => document.removeEventListener('keydown', onKeyDown)
  }, [overlayOpen])

  return { open, overlay, expand: () => setOpen(true), collapse: () => setOpen(false) }
}
