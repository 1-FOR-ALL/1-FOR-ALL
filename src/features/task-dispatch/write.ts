import { useContext, useEffect, useRef, useState } from 'react'
import type { TaskActionResult } from './actions'
import { TASK_STORAGE_KEY } from './storage'
import { notifyLocalTaskChange } from './taskListChanges'
import { TaskStorageRecovery } from './storageRecovery'

export function useTaskWriter() {
  const lifetime = useRef<AbortController>(null)
  useEffect(() => {
    const controller = new AbortController()
    lifetime.current = controller
    return () => controller.abort()
  }, [])

  return async (write: (signal: AbortSignal) => Promise<TaskActionResult>): Promise<TaskActionResult> => {
    const signal = lifetime.current?.signal
    const cancelled = { ok: false, code: 'stale', message: '操作已取消，請重新開啟後重試。' } as const
    if (!signal || signal.aborted) return cancelled
    try {
      const locks = navigator.locks
      const result = locks
        ? await locks.request(TASK_STORAGE_KEY, { signal }, () => (signal.aborted ? cancelled : write(signal)))
        : await write(signal)
      if (result.ok) notifyLocalTaskChange()
      return result
    } catch {
      return signal.aborted ? cancelled : { ok: false, code: 'storage', message: '無法儲存任務資料，請重試。' }
    }
  }
}

export function usePendingTaskWrite() {
  const recovery = useContext(TaskStorageRecovery)
  const active = useRef(false)
  const [pending, setPending] = useState(false)

  async function run(write: () => Promise<TaskActionResult>) {
    if (recovery || active.current) return
    active.current = true
    setPending(true)
    try {
      return await write()
    } finally {
      active.current = false
      setPending(false)
    }
  }

  return { pending, run }
}
