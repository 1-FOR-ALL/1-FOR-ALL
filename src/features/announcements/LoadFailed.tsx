import { WifiOff } from 'lucide-react'
import { Button } from '../../components/ui/Button'
import { EmptyState } from '../../components/ui/EmptyState'

/** 載入失敗（畫板 1 載入失敗）：模擬載入失敗開關開啟時顯示 */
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
