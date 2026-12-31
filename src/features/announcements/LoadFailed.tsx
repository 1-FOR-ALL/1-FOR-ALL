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

/**
 * 清單裡有公告已經變動（不存在了、或不再符合目前的條件）而移除，但向後端重新確認清單失敗：
 * 畫面上的筆數是推算的，提示使用者並提供重新載入。
 */
export function ListOutdated({ onReload }: { onReload: () => void }) {
  return (
    <p role="status" className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[13px] leading-5 text-warning-strong">
      清單更新失敗，筆數與內容可能不是最新的
      <Button variant="secondary" onClick={onReload}>
        重新載入
      </Button>
    </p>
  )
}

/**
 * 載入失敗（畫板 1 載入失敗）：從未讀到資料而讀取失敗時顯示。
 * denied：後端明確拒絕（沒有權限）——原本讀到的資料已經清掉，文字不說是網路問題。
 */
export function LoadFailed({ onReload, denied = false }: { onReload: () => void; denied?: boolean }) {
  return (
    <EmptyState
      icon={WifiOff}
      title={denied ? '沒有權限查看公告' : '公告載入失敗'}
      description={denied ? '你目前的身分無法查看這裡的公告；權限恢復後可以重新載入' : '請檢查網路連線後再試一次'}
      action={
        <Button variant="secondary" onClick={onReload}>
          重新載入
        </Button>
      }
    />
  )
}
