import { useEffect, useSyncExternalStore } from 'react'
import { indexedTaskStorage } from '../task-dispatch/indexedTaskStorage'
import { subscribeToTaskListChanges } from '../task-dispatch/taskListChanges'
import type { Task } from '../task-dispatch/model'
import { createTaskStore, type TaskStore } from '../task-dispatch/storage'
import { readableTasks } from './taskStats'

let store: TaskStore | undefined
let cached: { state: unknown; tasks: readonly Task[] } | undefined

function getStore(): TaskStore {
  store ??= createTaskStore(indexedTaskStorage)
  return store
}

function getTasks(): readonly Task[] {
  const state = getStore().getState()
  if (cached?.state !== state) cached = { state, tasks: readableTasks(state) }
  return cached.tasks
}

/**
 * 給專案卡統計用的全部任務。每次掛載都重新讀取任務派發的存檔，
 * 所以在任務分頁或任務派發改了任務後回到工作台，數字是新的。讀不到時是空陣列。
 * 工作台開著時也訂閱任務派發的跨分頁通知：其他分頁改了任務，這裡不用重新整理就更新。
 */
export function useTaskStats(): readonly Task[] {
  const tasks = useSyncExternalStore(getStore().subscribe, getTasks, getTasks)
  useEffect(() => {
    const store = getStore()
    const unsubscribe = subscribeToTaskListChanges(store.reload)
    void store.reload()
    return unsubscribe
  }, [])
  return tasks
}
