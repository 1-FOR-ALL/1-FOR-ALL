import { useCallback, useEffect, useState } from 'react'
import { ApiError } from '../../../lib/api/client'
import type { LoginRecord } from './accountMock'
import { fetchLoginRecords, isPasswordChangeRequired } from './loginRecordsApi'
import { onPasswordChanged } from './passwordApi'

export type ApiLoginRecords =
  | { status: 'loading' }
  /** stale：之後重新取得失敗，顯示的是上一次取到的紀錄，可能不是最新的 */
  | { status: 'ok'; records: LoginRecord[]; stale: boolean }
  /** 取不到（連不上、逾時、伺服器錯誤、格式不正確）；401 會由共用的登入流程登出 */
  | { status: 'error' }
  /** 後端回 403 PASSWORD_CHANGE_REQUIRED：還沒完成強制改密碼 */
  | { status: 'passwordChangeRequired' }

/**
 * 後端模式的登入紀錄，取得時機與 useApiPasswordStatus 相同：進入頁面、這個分頁變更密碼後、切回這個頁籤（active 由 false 變 true）、
 * 以及呼叫 reload 時重新取得。變更密碼後重新取得，原本「請先變更密碼」的畫面（沒有重新讀取按鈕）才會自己恢復。重新取得期間保留上一次的結果，畫面不閃爍；
 * 重新取得失敗時保留上一次的紀錄並標記 stale；已取消的請求晚到不會蓋掉較新的結果。
 */
export function useApiLoginRecords(active: boolean): { state: ApiLoginRecords; reload: () => void } {
  const [state, setState] = useState<ApiLoginRecords>({ status: 'loading' })
  const [version, setVersion] = useState(0)
  const reload = useCallback(() => setVersion((value) => value + 1), [])

  useEffect(() => onPasswordChanged(reload), [reload])

  useEffect(() => {
    if (!active) return
    const controller = new AbortController()
    fetchLoginRecords(controller.signal).then(
      (records) => {
        if (!controller.signal.aborted) setState({ status: 'ok', records, stale: false })
      },
      (error: unknown) => {
        if (controller.signal.aborted) return
        // 401：共用的登入流程會登出，畫面即將離開，不改成錯誤提示
        if (error instanceof ApiError && error.status === 401) return
        if (isPasswordChangeRequired(error)) {
          setState({ status: 'passwordChangeRequired' })
          return
        }
        setState((current) => (current.status === 'ok' ? { ...current, stale: true } : { status: 'error' }))
      },
    )
    return () => controller.abort()
  }, [active, version])

  return { state, reload }
}
