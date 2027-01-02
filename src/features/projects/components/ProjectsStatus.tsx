import { CircleAlert, Lock } from 'lucide-react'
import { Button } from '../../../components/ui/Button'
import { EmptyState } from '../../../components/ui/EmptyState'
import { reloadProjects } from '../hooks'
import type { ProjectsStatus } from '../types'

/**
 * 後端模式下專案清單還不能顯示時的畫面：讀取中、從未讀到而失敗、後端回應沒有權限。
 * 示範模式的狀態一律是 ready，不會用到。
 */
export function ProjectsStatusScreen({ status }: { status: Exclude<ProjectsStatus, 'ready'> }) {
  if (status === 'loading') {
    return (
      <p role="status" className="p-8 text-[15px] leading-6 text-ink-2">
        載入中…
      </p>
    )
  }
  if (status === 'denied') return <EmptyState icon={Lock} title="您沒有權限查看專案" />
  return (
    <EmptyState
      icon={CircleAlert}
      title="專案載入失敗"
      description="請確認網路連線後再試一次"
      action={
        <Button variant="secondary" onClick={() => void reloadProjects()}>
          重新載入
        </Button>
      }
    />
  )
}
