import { useSyncExternalStore } from 'react'
import type { FileItem } from '../domain/types'
import { getFileStore } from './fileStore'

/** 全部項目；任何頁面 commit 後都會重新渲染 */
export function useFileItems(): readonly FileItem[] {
  const store = getFileStore()
  return useSyncExternalStore(store.subscribe, store.getSnapshot, store.getSnapshot)
}
