import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import { Toast } from './components/Toast'

/** 完成提示列顯示多久（毫秒） */
export const TOAST_MS = 2000

export type ToastKind = 'done' | 'blocked'

/** showToast 顯示訊息 2 秒，新訊息取代舊訊息並重新計時 */
export function useToast(): { toast: ReactNode; showToast: (message: string, kind?: ToastKind) => void } {
  const [current, setCurrent] = useState<{ id: number; message: string; kind: ToastKind } | null>(null)
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)

  const showToast = useCallback((message: string, kind: ToastKind = 'done') => {
    if (timer.current) clearTimeout(timer.current)
    setCurrent((prev) => ({ id: (prev?.id ?? 0) + 1, message, kind }))
    timer.current = setTimeout(() => setCurrent(null), TOAST_MS)
  }, [])
  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current)
    },
    [],
  )

  return { toast: current ? <Toast key={current.id} message={current.message} kind={current.kind} /> : null, showToast }
}
