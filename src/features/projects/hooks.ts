import { useEffect, useMemo, useRef, useSyncExternalStore, type KeyboardEvent } from 'react'
import { getProjectStore } from './projectStore.ts'
import type { Project, ProjectsStatus } from './types.ts'

import {
  getArchivedStatus,
  hasUnconfirmedCreate,
  subscribeArchivedStatus,
  subscribeUnconfirmedCreate,
  type ArchivedStatus,
} from './sync.ts'

export { reloadProjects } from './sync.ts'

/** 全部專案，包含已封存；只給本模組的頁面用，其他模組請用 api.ts */
export function useAllProjects(): readonly Project[] {
  const store = getProjectStore()
  return useSyncExternalStore(store.subscribe, store.getAll, store.getAll)
}

/** 專案清單的讀取狀態；示範模式一律是 ready */
export function useProjectsStatus(): ProjectsStatus {
  const store = getProjectStore()
  return useSyncExternalStore(store.subscribe, store.getStatus, store.getStatus)
}

/** 已封存清單的讀取狀態（歷史專案頁用）；示範模式一律是 ready */
export function useArchivedStatus(): ArchivedStatus {
  return useSyncExternalStore(subscribeArchivedStatus, getArchivedStatus, getArchivedStatus)
}

/** 有沒有「送出之後才取消、不確定有沒有建好」的新增專案（專案工作台用） */
export function useUnconfirmedCreate(): boolean {
  return useSyncExternalStore(subscribeUnconfirmedCreate, hasUnconfirmedCreate, hasUnconfirmedCreate)
}

/**
 * 寫入用的取消訊號：start() 取得這次寫入的 signal（上一次還沒結束的會被取消），cancel() 取消進行中的寫入；
 * 元件卸載（關閉對話框、離開頁面）時自動取消。被取消的寫入回傳 cancelled，呼叫端不顯示結果。
 */
export function useCancellableWrite() {
  const controller = useRef<AbortController | null>(null)
  useEffect(() => () => controller.current?.abort(), [])
  return useMemo(
    () => ({
      start(): AbortSignal {
        controller.current?.abort()
        controller.current = new AbortController()
        return controller.current.signal
      },
      cancel() {
        controller.current?.abort()
      },
    }),
    [],
  )
}

/** 在單行文字或日期欄位按 Enter 時送出；多行描述、下拉選單和人名搜尋不受影響 */
export function submitOnEnter(submit: () => void) {
  return (event: KeyboardEvent) => {
    const target = event.target
    if (event.key !== 'Enter' || event.nativeEvent.isComposing || !(target instanceof HTMLInputElement)) return
    if (target.getAttribute('role') === 'combobox' || target.disabled) return
    event.preventDefault()
    submit()
  }
}
