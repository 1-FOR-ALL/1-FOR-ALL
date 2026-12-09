import { useSyncExternalStore, type KeyboardEvent } from 'react'
import { getProjectStore } from './projectStore.ts'
import type { Project } from './types.ts'

/** 全部專案，包含已封存；只給本模組的頁面用，其他模組請用 api.ts */
export function useAllProjects(): readonly Project[] {
  const store = getProjectStore()
  return useSyncExternalStore(store.subscribe, store.getAll, store.getAll)
}

/** 送出時先停一下，讓「建立中…」「儲存中…」的狀態看得到；之後換成後端 API 的等待時間 */
export function submitDelay(): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, 400))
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
