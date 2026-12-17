import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import { Toast } from './parts'

/** 完成提示列顯示多久（毫秒） */
const TOAST_MS = 2000

/** 完成提示列：showToast 顯示訊息 2 秒，新訊息取代舊訊息並重新計時；toast 放在版面最上層 */
export function useToast(): { toast: ReactNode; showToast: (message: string) => void } {
  const [current, setCurrent] = useState<{ id: number; message: string } | null>(null)
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)

  const showToast = useCallback((message: string) => {
    if (timer.current) clearTimeout(timer.current)
    setCurrent((prev) => ({ id: (prev?.id ?? 0) + 1, message }))
    timer.current = setTimeout(() => setCurrent(null), TOAST_MS)
  }, [])
  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current)
    },
    [],
  )

  return { toast: current ? <Toast key={current.id} message={current.message} /> : null, showToast }
}
