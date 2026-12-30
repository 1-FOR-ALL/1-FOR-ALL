import type { AreaStatus } from '../store/apiFileStore'

/** 專案還沒接後端（id 不是數字）時的原因 */
export const PROJECT_NOT_CONNECTED = '專案尚未連接後端'

/** 檔案區載入狀態的文字；ready 時回傳 null（顯示檔案數或清單） */
export function areaStatusText(status: AreaStatus): string | null {
  if (status === 'loading') return '載入中…'
  if (status === 'failed') return '無法載入檔案資料'
  if (status === 'unavailable') return PROJECT_NOT_CONNECTED
  return null
}
