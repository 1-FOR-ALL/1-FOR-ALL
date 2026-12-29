import { Button } from '../../components/ui/Button'
import { EmptyState } from '../../components/ui/EmptyState'

/** 資料讀到之前顯示在列表或詳情的位置 */
export function Loading() {
  return (
    <p role="status" className="py-12 text-center text-[15px] leading-6 text-ink-2">
      載入中…
    </p>
  )
}

/** 從未讀到而讀取失敗時顯示；按「重新載入」再讀一次 */
export function LoadFailed({ onRetry }: { onRetry: () => void }) {
  return (
    <EmptyState
      title="留言載入失敗"
      description="請確認網路連線後再試一次。"
      action={
        <Button variant="secondary" onClick={onRetry}>
          重新載入
        </Button>
      }
    />
  )
}
