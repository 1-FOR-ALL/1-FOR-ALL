import { isApiEnabled } from '../../lib/api/client.ts'

/**
 * 專案模組現在是不是後端模式（有設定 VITE_API_BASE_URL）。
 * 其他模組的 node:test 測試會直接載入這個模組（透過 api.ts），那個環境沒有 Vite 的環境變數，
 * 讀取時會丟出例外；這種情況當成示範模式。
 */
export function isRemoteMode(): boolean {
  try {
    return isApiEnabled()
  } catch {
    return false
  }
}
