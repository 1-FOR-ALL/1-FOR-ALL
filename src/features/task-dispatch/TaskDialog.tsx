import { useEffect, useId, useRef, useState, type ComponentProps, type KeyboardEvent, type ReactNode } from 'react'
import type { TaskActionResult } from './actions'
import { usePendingTaskWrite } from './write'

export function TaskDialog({ title, children, footer, onClose, wide = false }: {
  title: string
  children: ReactNode
  footer: ReactNode
  onClose: () => void
  wide?: boolean
}) {
  const titleId = useId()
  const panel = useRef<HTMLDivElement>(null)
  const narrowSpacing = import.meta.env.DEV ? 'max-sm:pb-20' : ''
  const panelHeight = import.meta.env.DEV
    ? 'max-h-[calc(100dvh-32px)] max-sm:max-h-[calc(100dvh-96px)]'
    : 'max-h-[calc(100dvh-32px)]'
  useEffect(() => {
    const previous = document.activeElement
    return () => {
      if (previous instanceof HTMLElement && previous.isConnected) previous.focus()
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
    if (!controls?.length) {
      event.preventDefault()
      return
    }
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
    <div className={`fixed inset-0 z-40 grid place-items-center overflow-y-auto bg-ink/40 p-4 ${narrowSpacing}`}>
      <div ref={panel} tabIndex={-1} role="dialog" aria-modal="true" aria-labelledby={titleId}
        onKeyDown={handleKeys}
        className={`flex w-full flex-col overflow-hidden rounded-lg border border-line bg-white px-4 outline-none sm:px-7 ${panelHeight} ${wide ? 'max-w-[704px] sm:min-h-[min(544px,calc(100dvh-32px))]' : 'max-w-[480px]'}`}>
        <h2 id={titleId} className="shrink-0 border-b border-line pt-4 pb-3 text-xl leading-7 font-bold">{title}</h2>
        <div className="min-h-0 grow overflow-y-auto py-4">{children}</div>
        <div className="flex shrink-0 flex-wrap justify-end gap-2 border-t border-line py-4">{footer}</div>
      </div>
    </div>
  )
}

export function TaskButton({ tone = 'secondary', className = '', ...props }: ComponentProps<'button'> & {
  tone?: 'primary' | 'secondary' | 'danger'
}) {
  const color = {
    primary: 'border-ink bg-ink text-white enabled:hover:bg-ink-2',
    secondary: 'border-line bg-white text-ink enabled:hover:bg-paper-soft',
    danger: 'border-warning bg-warning text-white enabled:hover:brightness-90',
  }[tone]
  return <button type="button" {...props}
    className={`inline-flex min-h-9 items-center justify-center gap-1 rounded-sm border px-3 text-sm font-semibold disabled:opacity-50 ${color} ${className}`} />
}

export function TaskConfirmation({ title, label, tone = 'primary', children, onCancel, onConfirm, onSuccess }: {
  title: string
  label: string
  tone?: 'primary' | 'danger'
  children: ReactNode
  onCancel: () => void
  onConfirm: () => Promise<TaskActionResult>
  onSuccess: () => void
}) {
  const [error, setError] = useState('')
  const confirmed = useRef(false)
  const { pending, run } = usePendingTaskWrite()
  return (
    <TaskDialog title={title} onClose={() => { if (!pending) onCancel() }} footer={<>
      <TaskButton disabled={pending} onClick={onCancel}>取消</TaskButton>
      <TaskButton tone={tone} disabled={pending} onClick={async () => {
        if (confirmed.current) return
        const result = await run(onConfirm)
        if (!result) return
        if (result.ok) {
          confirmed.current = true
          onSuccess()
        } else {
          setError(result.message)
        }
      }}>{pending ? '處理中…' : label}</TaskButton>
    </>}>
      {children}
      {error && <p role="alert" className="mt-3 text-sm text-warning">{error}</p>}
    </TaskDialog>
  )
}
