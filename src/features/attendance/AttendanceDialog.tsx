import { useEffect, useId, useRef, type KeyboardEvent, type ReactNode } from 'react'

export function AttendanceDialog({ title, children, footer, onClose }: {
  title: string
  children: ReactNode
  footer: ReactNode
  onClose: () => void
}) {
  const titleId = useId()
  const panel = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const previouslyFocused = document.activeElement
    return () => {
      if (previouslyFocused instanceof HTMLElement && previouslyFocused.isConnected) previouslyFocused.focus()
    }
  }, [])

  useEffect(() => { panel.current?.focus() }, [title])

  function handleKeys(event: KeyboardEvent) {
    if (event.key === 'Escape') {
      event.stopPropagation()
      onClose()
    }
    if (event.key !== 'Tab') return
    const controls = panel.current?.querySelectorAll<HTMLElement>(
      'button:not(:disabled), input:not(:disabled), select:not(:disabled), textarea:not(:disabled), a[href]',
    )
    if (!controls?.length) return
    const first = controls[0]
    const last = controls[controls.length - 1]
    if (event.shiftKey && (document.activeElement === first || document.activeElement === panel.current)) {
      event.preventDefault()
      last.focus()
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault()
      first.focus()
    }
  }

  return (
    <div className="fixed inset-0 z-40 grid place-items-center overflow-auto bg-ink/40 p-4">
      <div
        aria-labelledby={titleId}
        aria-modal="true"
        className="w-full max-w-[480px] max-h-[calc(100dvh-32px)] overflow-auto rounded-lg bg-white px-6 outline-none"
        onKeyDown={handleKeys}
        ref={panel}
        role="dialog"
        tabIndex={-1}
      >
        <h2 id={titleId} className="border-b-2 border-ink pt-4 pb-3 text-xl leading-7 font-black">{title}</h2>
        <div className="pt-4 pb-5">{children}</div>
        <div className="attendance-dialog-footer flex flex-wrap justify-end gap-3 border-t border-line py-4">{footer}</div>
      </div>
    </div>
  )
}
