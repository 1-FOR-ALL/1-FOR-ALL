import { WifiOff } from 'lucide-react'
import { Button } from '../../components/ui/Button'
import { EmptyState } from '../../components/ui/EmptyState'

/** 資料還沒讀到：不顯示筆數或空狀態，避免把「還沒讀到」誤認成「沒有資料」 */
export function Loading() {
  return (
    <p role="status" className="py-10 text-center text-[15px] leading-6 text-ink-2">
      載入中…
    </p>
  )
}

/** 載入失敗（畫板 1 載入失敗）：從未讀到資料而讀取失敗時顯示 */
export function LoadFailed({ onReload }: { onReload: () => void }) {
  return (
    <EmptyState
      icon={WifiOff}
      title="公告載入失敗"
      description="請檢查網路連線後再試一次"
      action={
        <Button variant="secondary" onClick={onReload}>
          重新載入
        </Button>
      }
    />
  )
}
