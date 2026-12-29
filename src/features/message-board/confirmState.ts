/** 確認對話框的送出狀態：busy＝結果回來前不能重複送出；error＝上一次沒有完成的提示，顯示在對話框內（對話框不關閉） */
export interface ConfirmState {
  busy: boolean
  error: string | null
}

export const CONFIRM_IDLE: ConfirmState = { busy: false, error: null }
