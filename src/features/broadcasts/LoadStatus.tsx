import { Button } from '../../components/ui/Button'
import type { LoadState } from './broadcastsContext'

/**
 * 清單還沒讀到時顯示在頁面內容的位置（只有後端模式會出現）：
 * 讀取中顯示「載入中…」；從未讀到而且讀取失敗時顯示錯誤與「重試」。
 */
export function LoadStatus({ state, onRetry }: { state: Exclude<LoadState, 'ready'>; onRetry: () => void }) {
  if (state === 'loading') {
    return (
      <p role="status" className="py-16 text-center text-[13px] leading-5 text-ink-2">
        載入中…
      </p>
    )
  }
  return (
    <div role="alert" className="flex flex-col items-center gap-3 py-16 text-center">
      <p className="text-[15px] leading-6 text-ink">無法載入廣播，請稍後再試</p>
      <Button variant="secondary" onClick={onRetry}>
        重試
      </Button>
    </div>
  )
}
