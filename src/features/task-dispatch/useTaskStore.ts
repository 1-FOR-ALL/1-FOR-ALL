import { useEffect, useMemo, useSyncExternalStore } from 'react'
import { isApiEnabled } from '../../lib/api/client'
import type { User } from '../../types'
import { createApiTaskStore } from './apiStore'
import { indexedTaskStorage, subscribeToTaskChanges } from './indexedTaskStorage'
import { createTaskStore } from './storage'

export function useTaskStore(actor?: User, projectId?: string) {
  const remote = isApiEnabled()
  const id = remote ? actor?.id : undefined
  const role = remote ? actor?.role : undefined
  const department = remote ? actor?.department : undefined
  const store = useMemo(() => {
    if (!remote) return createTaskStore(indexedTaskStorage)
    if (!id || !role || department === undefined) throw new Error('讀取任務需要登入者資料。')
    return createApiTaskStore({ id, role, department }, projectId)
  }, [remote, id, role, department, projectId])
  const state = useSyncExternalStore(store.subscribe, store.getState)
  useEffect(() => {
    const unsubscribe = subscribeToTaskChanges(store.reload, 'changeSource' in store ? store.changeSource : undefined)
    void store.reload()
    if ('cancelRead' in store) window.addEventListener('focus', store.reload)
    return () => {
      unsubscribe?.()
      if ('cancelRead' in store) {
        window.removeEventListener('focus', store.reload)
        store.cancelRead()
      }
    }
  }, [store])
  return { store, ...state }
}
