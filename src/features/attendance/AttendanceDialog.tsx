import { useEffect, useRef, type ReactNode } from 'react'
import { Dialog } from '../../components/ui/Dialog'

export function AttendanceDialog({
  title,
  children,
  footer,
  onClose,
}: {
  title: string
  children: ReactNode
  footer: ReactNode
  onClose: () => void
}) {
  const content = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const previouslyFocused = document.activeElement
    return () => {
      if (previouslyFocused instanceof HTMLElement && previouslyFocused.isConnected) previouslyFocused.focus()
    }
  }, [])

  useEffect(() => {
    const panel = content.current?.closest<HTMLElement>('[role="dialog"]')
    if (!panel) return

    panel.tabIndex = -1
    panel.focus()

    function keepFocusInDialog(event: KeyboardEvent) {
      if (event.key !== 'Tab' || !panel) return
      const controls = Array.from(
        panel.querySelectorAll<HTMLElement>(
          'button:not(:disabled), input:not(:disabled), textarea:not(:disabled), a[href], summary, [role="option"]',
        ),
      ).filter((control) => control.getClientRects().length > 0)
      const first = controls[0]
      const last = controls[controls.length - 1]
      if (!first || !last) return
      if (event.shiftKey && (document.activeElement === first || document.activeElement === panel)) {
        event.preventDefault()
        last.focus()
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault()
        first.focus()
      }
    }

    panel.addEventListener('keydown', keepFocusInDialog)
    return () => panel.removeEventListener('keydown', keepFocusInDialog)
  }, [title])

  return (
    <Dialog title={title} onClose={onClose} actions={footer}>
      <div ref={content}>{children}</div>
    </Dialog>
  )
}
