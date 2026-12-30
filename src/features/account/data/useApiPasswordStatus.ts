import { useCallback, useEffect, useState } from 'react'
import { ApiError } from '../../../lib/api/client'
import { fetchPasswordChangedAt, onPasswordChanged, type ApiPasswordChangedAt } from './passwordApi'

export type ApiPasswordStatus =
  | { status: 'loading' }
  /** stale：之後重新取得失敗，顯示的是上一次取到的時間，可能不是最新的 */
  | { status: 'ok'; changedAt: ApiPasswordChangedAt; stale: boolean }
  /** 取不到（連不上、伺服器錯誤）；401 會由共用的登入流程登出 */
  | { status: 'error' }

/**
 * 後端模式的上次變更密碼時間。進入頁面、這個分頁變更密碼後、以及切回這個頁籤（active 由 false 變 true）時重新取得，
 * 其他瀏覽器分頁或裝置改過密碼時，切回來就會更新。重新取得期間保留上一次的結果，畫面不閃爍；
 * 重新取得失敗時也保留上一次的時間，但標記 stale，讓頁面提示可能不是最新的並提供重新讀取。
 */
export function useApiPasswordStatus(active: boolean): { state: ApiPasswordStatus; reload: () => void } {
  const [state, setState] = useState<ApiPasswordStatus>({ status: 'loading' })
  const [version, setVersion] = useState(0)
  const reload = useCallback(() => setVersion((value) => value + 1), [])

  useEffect(() => onPasswordChanged(reload), [reload])

  useEffect(() => {
    if (!active) return
    const controller = new AbortController()
    fetchPasswordChangedAt(controller.signal).then(
      (changedAt) => {
        // 已取消（又重新取得，或離開了）：較舊的回應晚到，不可蓋掉較新的結果
        if (!controller.signal.aborted) setState({ status: 'ok', changedAt, stale: false })
      },
      (error: unknown) => {
        if (controller.signal.aborted) return
        // 401：共用的登入流程會登出，畫面即將離開，不改成錯誤提示
        if (error instanceof ApiError && error.status === 401) return
        setState((current) => (current.status === 'ok' ? { ...current, stale: true } : { status: 'error' }))
      },
    )
    return () => controller.abort()
  }, [active, version])

  return { state, reload }
}

/** 後端模式取不到上次變更時間時顯示的訊息 */
export const API_PASSWORD_UNAVAILABLE = '目前無法取得密碼資料，請稍後再試'

/** 後端模式重新取得失敗、仍顯示上一次取到的時間時的提示 */
export const API_PASSWORD_STALE = '目前無法取得最新的密碼資料，上次變更時間可能不是最新的'
