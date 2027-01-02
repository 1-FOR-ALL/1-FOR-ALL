import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import { Toast } from './parts'

/** 完成提示列顯示多久（毫秒） */
const TOAST_MS = 2000

/**
 * 提示列：showToast 顯示「完成」訊息 2 秒；showError 顯示「失敗」訊息，不會自動隱藏，按關閉或下一次提示時才消失。
 * 新訊息取代舊訊息並重新計時；toast 放在版面最上層。
 */
export function useToast(): { toast: ReactNode; showToast: (message: string) => void; showError: (message: string) => void } {
  const [current, setCurrent] = useState<{ id: number; message: string; failed: boolean } | null>(null)
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)

  const show = useCallback((message: string, failed: boolean) => {
    if (timer.current) clearTimeout(timer.current)
    timer.current = null
    setCurrent((prev) => ({ id: (prev?.id ?? 0) + 1, message, failed }))
    if (!failed) timer.current = setTimeout(() => setCurrent(null), TOAST_MS)
  }, [])
  const showToast = useCallback((message: string) => show(message, false), [show])
  const showError = useCallback((message: string) => show(message, true), [show])
  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current)
    },
    [],
  )

  const toast = current ? (
    <Toast key={current.id} message={current.message} onClose={current.failed ? () => setCurrent(null) : undefined} />
  ) : null
  return { toast, showToast, showError }
}
