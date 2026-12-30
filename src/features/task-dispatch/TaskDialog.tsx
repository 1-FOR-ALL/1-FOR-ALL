import { useContext, useEffect, useRef, useState, type ComponentProps, type ReactNode } from 'react'
import { Button } from '../../components/ui/Button'
import { Dialog } from '../../components/ui/Dialog'
import type { TaskActionResult } from './actions'
import { TaskStorageRecovery } from './storageRecovery'
import styles from './TaskDialog.module.css'
import { usePendingTaskWrite } from './write'

export function TaskDialog({
  title,
  children,
  footer,
  onClose,
  wide = false,
}: {
  title: string
  children: ReactNode
  footer: ReactNode
  onClose: () => void
  wide?: boolean
}) {
  const recovery = useContext(TaskStorageRecovery)
  const content = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const previous = document.activeElement
    return () => {
      if (previous instanceof HTMLElement && previous.isConnected) previous.focus()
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
          'button:not(:disabled), input:not(:disabled), select:not(:disabled), textarea:not(:disabled), a[href]',
        ),
      ).filter((control) => !control.closest('[inert]'))
      const first = controls[0]
      const last = controls.at(-1)
      if (!first || !last) {
        event.preventDefault()
      } else if (event.shiftKey && (document.activeElement === first || document.activeElement === panel)) {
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

  const contentClassName = [styles.content, wide && styles.wide, import.meta.env.DEV && styles.development].filter(Boolean).join(' ')

  return (
    <Dialog
      title={title}
      width={wide ? 704 : 480}
      onClose={onClose}
      actions={<div className="flex w-full flex-wrap justify-end gap-2">{footer}</div>}
    >
      <div ref={content} className={contentClassName}>
        {recovery && (
          <div className="mb-4 flex flex-wrap items-center gap-3 rounded border border-warning/30 bg-warning/5 p-3 text-sm">
            <p role="alert">{recovery.message}</p>
            {recovery.reload && <TaskButton onClick={recovery.reload}>重新讀取</TaskButton>}
          </div>
        )}
        {children}
      </div>
    </Dialog>
  )
}

export function TaskButton({
  tone = 'secondary',
  requiresStorage,
  disabled,
  ...props
}: ComponentProps<'button'> & {
  tone?: 'primary' | 'secondary' | 'danger'
  requiresStorage?: boolean
}) {
  const recovery = useContext(TaskStorageRecovery)
  return <Button variant={tone} disabled={disabled || Boolean(requiresStorage && recovery)} {...props} />
}

export function TaskConfirmation({
  title,
  label,
  tone = 'primary',
  children,
  disabled = false,
  onCancel,
  onConfirm,
  onSuccess,
}: {
  title: string
  label: string
  tone?: 'primary' | 'danger'
  children: ReactNode
  disabled?: boolean
  onCancel: () => void
  onConfirm: () => Promise<TaskActionResult>
  onSuccess: () => void
}) {
  const [error, setError] = useState('')
  const confirmed = useRef(false)
  const { pending, run } = usePendingTaskWrite()
  return (
    <TaskDialog
      title={title}
      onClose={() => {
        if (!pending) onCancel()
      }}
      footer={
        <>
          <TaskButton disabled={pending} onClick={onCancel}>
            取消
          </TaskButton>
          <TaskButton
            tone={tone}
            requiresStorage
            disabled={pending || disabled}
            onClick={async () => {
              if (confirmed.current) return
              const result = await run(onConfirm)
              if (!result) return
              if (result.ok) {
                confirmed.current = true
                onSuccess()
              } else {
                setError(result.code === 'unreadable' ? '' : result.message)
              }
            }}
          >
            {pending ? '處理中…' : label}
          </TaskButton>
        </>
      }
    >
      {children}
      {error && (
        <p role="alert" className="mt-3 text-sm text-warning">
          {error}
        </p>
      )}
    </TaskDialog>
  )
}
