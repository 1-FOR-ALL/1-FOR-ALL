import { useEffect, useSyncExternalStore } from 'react'
import { indexedTaskStorage } from '../task-dispatch/indexedTaskStorage'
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
 */
export function useTaskStats(): readonly Task[] {
  const tasks = useSyncExternalStore(getStore().subscribe, getTasks)
  useEffect(() => {
    void getStore().reload()
  }, [])
  return tasks
}
