import { useCallback, useRef, useState } from 'react'

/**
 * 送出中狀態：儲存要等 IndexedDB 交易完成，這段期間停用送出按鈕，避免連點送出兩次。
 * run 在已有送出進行中時直接忽略。
 */
export function useSubmitting(): [submitting: boolean, run: (task: () => Promise<void>) => Promise<void>] {
  const busy = useRef(false)
  const [submitting, setSubmitting] = useState(false)
  const run = useCallback(async (task: () => Promise<void>) => {
    if (busy.current) return
    busy.current = true
    setSubmitting(true)
    try {
      await task()
    } finally {
      busy.current = false
      setSubmitting(false)
    }
  }, [])
  return [submitting, run]
}
