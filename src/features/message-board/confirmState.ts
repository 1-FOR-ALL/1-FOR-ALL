import { useCallback, useRef, useState } from 'react'
import type { WriteResult } from './messageBoardContext'

/** 確認對話框的送出狀態：busy＝結果回來前不能重複送出、也不能取消；error＝上一次沒有完成的提示，顯示在對話框內（對話框不關閉） */
export interface ConfirmState {
  busy: boolean
  error: string | null
}

export const CONFIRM_IDLE: ConfirmState = { busy: false, error: null }

/**
 * 確認對話框的送出流程（詳情頁、管理詳情、管理列表共用）。
 * - run：送出；結果回來前再呼叫沒有作用。成功時呼叫 onDone（由它換頁或關閉對話框），這之前維持 busy，畫面才不會先換掉；
 *   沒有完成時把提示放進 state.error。
 * - reset：關閉對話框時清掉狀態。送出期間對話框不能關（取消停用、Esc 沒有作用，見 closable），結果才不會落到別的對話框。
 */
export function useConfirm() {
  const [state, setState] = useState<ConfirmState>(CONFIRM_IDLE)
  const running = useRef(false)
  const run = useCallback(async <T>(action: () => Promise<WriteResult<T>>, onDone: (value: T) => void) => {
    if (running.current) return
    running.current = true
    setState({ busy: true, error: null })
    const result = await action()
    running.current = false
    if (result.ok) return onDone(result.value)
    setState({ busy: false, error: result.message })
  }, [])
  const reset = useCallback(() => setState(CONFIRM_IDLE), [])
  return { state, run, reset }
}
