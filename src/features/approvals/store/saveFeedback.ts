import type { Outcome } from '../domain/outcomes'
import { SAVE_FAILED_MESSAGE } from './approvalStore'

/** 結果對話框加上存檔失敗的警告；persisted 為 true 時原樣回傳 */
export function withSaveWarning(outcome: Outcome, persisted: boolean): Outcome {
  return persisted ? outcome : { ...outcome, warning: SAVE_FAILED_MESSAGE }
}

/** 存草稿後的提示：存檔成功顯示「已儲存草稿」，失敗只顯示錯誤，兩者不會同時出現 */
export function draftSaveFeedback(persisted: boolean): { notice: string | null; error: string | null } {
  return persisted ? { notice: '已儲存草稿', error: null } : { notice: null, error: SAVE_FAILED_MESSAGE }
}
