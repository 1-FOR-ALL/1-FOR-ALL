import { Button } from '../../../components/ui/Button'
import type { FileArea } from '../domain/types'
import { areaStatusText } from '../domain/areaStatus'
import type { AreaStatus } from '../store/apiFileStore'
import { getApiFileStore } from '../store/fileStore'

/**
 * 檔案區的載入狀態（後端模式）：載入中、讀取失敗（附「重新載入」）、專案尚未連接後端。
 * ready 時不顯示。讀取失敗時清單保留先前讀到的項目，這段提示顯示在清單上方。
 */
export function AreaStatusNotice({ area, status }: { area: FileArea; status: AreaStatus }) {
  if (status === 'ready') return null
  if (status === 'failed') {
    return (
      <div
        role="alert"
        className="flex items-center justify-between gap-4 rounded border border-line bg-paper-soft px-4 py-3 text-[15px] text-ink"
      >
        無法載入檔案資料
        <Button variant="secondary" onClick={() => void getApiFileStore()?.reloadArea(area)}>
          重新載入
        </Button>
      </div>
    )
  }
  return <p className="py-8 text-center text-[15px] text-ink-2">{areaStatusText(status)}</p>
}
