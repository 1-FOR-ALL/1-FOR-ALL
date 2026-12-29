import { Button } from '../../components/ui/Button'
import type { LoadState } from './broadcastsContext'

const FORBIDDEN_TEXT = '你沒有權限查看這些廣播'

/**
 * 清單還沒讀到時顯示在頁面內容的位置（只有後端模式會出現）：
 * 讀取中顯示「載入中…」；從未讀到而且讀取失敗時顯示錯誤與「重試」；後端拒絕時顯示沒有權限與「重試」。
 */
export function LoadStatus({
  state,
  onRetry,
  loadingText = '載入中…',
  errorText = '無法載入廣播，請稍後再試',
  compact = false,
}: {
  state: Exclude<LoadState, 'ready'>
  onRetry: () => void
  /** 歷史搜尋等待結果時換成「搜尋中…」 */
  loadingText?: string
  errorText?: string
  /** 放在對話框裡時用較小的上下間距 */
  compact?: boolean
}) {
  const spacing = compact ? 'py-4' : 'py-16'
  if (state === 'loading') {
    return (
      <p role="status" className={`${spacing} text-center text-[13px] leading-5 text-ink-2`}>
        {loadingText}
      </p>
    )
  }
  return (
    <div role="alert" className={`flex flex-col items-center gap-3 ${spacing} text-center`}>
      <p className="text-[15px] leading-6 text-ink">{state === 'forbidden' ? FORBIDDEN_TEXT : errorText}</p>
      <Button variant="secondary" onClick={onRetry}>
        重試
      </Button>
    </div>
  )
}
