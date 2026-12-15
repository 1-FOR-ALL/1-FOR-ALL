import { useEffect, useRef, type ComponentProps } from 'react'
import { Dialog as BaseDialog } from '../../../components/ui/Dialog'

const FOCUSABLE =
  'a[href], button:not(:disabled), input:not(:disabled), select:not(:disabled), textarea:not(:disabled), [tabindex]:not([tabindex="-1"])'
const FIELDS = 'input:not(:disabled), textarea:not(:disabled)'

/**
 * 共用 Dialog 加上鍵盤焦點管理（本模組的對話框都用這個）：
 * 打開時焦點移進對話框（有輸入欄位就到第一個欄位，否則到第一個按鈕），Tab 只在對話框內循環，
 * 關閉後焦點回到打開前的位置。沒有這層的話，對話框開著時仍能用鍵盤操作背景，繞過「確定放棄？」。
 */
export function Dialog({ children, ...props }: ComponentProps<typeof BaseDialog>) {
  const marker = useRef<HTMLSpanElement>(null)
  const { title } = props

  useEffect(() => {
    const dialog = marker.current?.closest<HTMLElement>('[role="dialog"]')
    if (!dialog) return
    const before = document.activeElement instanceof HTMLElement ? document.activeElement : null
    const items = () => [...dialog.querySelectorAll<HTMLElement>(FOCUSABLE)]
    const enter = () => (dialog.querySelector<HTMLElement>(FIELDS) ?? items()[0])?.focus()
    // 同時有兩個對話框時，只由最上層的那一個管理焦點
    const isTop = () => {
      const all = document.querySelectorAll('[role="dialog"]')
      return all[all.length - 1] === dialog
    }

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Tab' || !isTop()) return
      const list = items()
      if (list.length === 0) return event.preventDefault()
      const first = list[0]
      const last = list[list.length - 1]
      const active = document.activeElement
      const outside = !dialog.contains(active)
      if (event.shiftKey && (outside || active === first)) {
        event.preventDefault()
        last.focus()
      } else if (!event.shiftKey && (outside || active === last)) {
        event.preventDefault()
        first.focus()
      }
    }
    const onFocusIn = (event: FocusEvent) => {
      if (isTop() && event.target instanceof Node && !dialog.contains(event.target)) enter()
    }

    enter()
    document.addEventListener('keydown', onKeyDown, true)
    document.addEventListener('focusin', onFocusIn)
    return () => {
      document.removeEventListener('keydown', onKeyDown, true)
      document.removeEventListener('focusin', onFocusIn)
      if (before?.isConnected) before.focus()
    }
    // 同一個位置換成另一個對話框（例如「新增專案」→「確定放棄？」）時，標題會變，要重新把焦點移進去
  }, [title])

  return (
    <BaseDialog {...props}>
      <span ref={marker} hidden />
      {children}
    </BaseDialog>
  )
}
