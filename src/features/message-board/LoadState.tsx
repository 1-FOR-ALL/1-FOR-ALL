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

/** 畫面上是留住的舊內容、留言其實已經不能使用時的提示（見 useHeldPost） */
export function PostGoneNotice() {
  return (
    <p role="status" className="rounded border border-warning bg-white px-4 py-3 text-[13px] leading-5 text-warning-strong">
      這則留言已經無法使用（可能已被封存或刪除），沒辦法再送出。你輸入的內容還留在這裡，可以先複製起來。
    </p>
  )
}
