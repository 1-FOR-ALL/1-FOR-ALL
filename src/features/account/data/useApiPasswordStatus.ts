import { useCallback, useEffect, useState } from 'react'
import { ApiError } from '../../../lib/api/client'
import { fetchPasswordChangedAt, onPasswordChanged, type ApiPasswordChangedAt } from './passwordApi'

export type ApiPasswordStatus =
  | { status: 'loading' }
  | { status: 'ok'; changedAt: ApiPasswordChangedAt }
  /** 取不到（連不上、伺服器錯誤）；401 會由共用的登入流程登出 */
  | { status: 'error' }

/**
 * 後端模式的上次變更密碼時間。進入頁面、這個分頁變更密碼後、以及切回這個頁籤（active 由 false 變 true）時重新取得，
 * 其他瀏覽器分頁或裝置改過密碼時，切回來就會更新。重新取得期間保留上一次的結果，畫面不閃爍。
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
      (changedAt) => setState({ status: 'ok', changedAt }),
      (error: unknown) => {
        if (controller.signal.aborted) return
        // 401：共用的登入流程會登出，畫面即將離開，不改成錯誤提示
        if (error instanceof ApiError && error.status === 401) return
        setState((current) => (current.status === 'ok' ? current : { status: 'error' }))
      },
    )
    return () => controller.abort()
  }, [active, version])

  return { state, reload }
}

/** 後端模式取不到上次變更時間時顯示的訊息 */
export const API_PASSWORD_UNAVAILABLE = '目前無法取得密碼資料，請稍後再試'
