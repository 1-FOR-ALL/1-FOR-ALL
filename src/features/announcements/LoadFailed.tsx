import { WifiOff } from 'lucide-react'
import { Button } from '../../components/ui/Button'
import { EmptyState } from '../../components/ui/EmptyState'

/** 載入失敗（畫板 1 載入失敗）：資料載入失敗時顯示；目前 mock 不會失敗，保留給之後接 API 使用 */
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
