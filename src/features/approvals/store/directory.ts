import { useCallback, useEffect, useSyncExternalStore } from 'react'
import { isApiEnabled } from '../../../lib/api/client'
import { mockUsers } from '../../../mocks/users'
import type { User } from '../../../types'
import { fetchDirectory } from '../api/approvalsApi'

/**
 * 後端模式的人員名單：GET /api/directory（所有登入者都能讀，只有啟用中的帳號），
 * 用於新增關卡的簽核人選單、預設關卡與姓名顯示。第一次需要時才讀取，讀到後整個瀏覽期間共用；讀不到時可重試。
 * 示範模式一律使用 src/mocks/users.ts。
 */

export type DirectoryState = { status: 'idle' | 'loading' | 'error'; users: readonly User[] } | { status: 'ready'; users: readonly User[] }

export interface DirectoryStore {
  getSnapshot(): DirectoryState
  subscribe(listener: () => void): () => void
  /** 讀取名單；已讀到或讀取中時不重複送出 */
  load(): Promise<void>
  /** 測試用：直接換成指定的名單 */
  replaceForTest(users: readonly User[]): void
}

export function createDirectoryStore(load: () => Promise<User[]> = fetchDirectory): DirectoryStore {
  const listeners = new Set<() => void>()
  let state: DirectoryState = { status: 'idle', users: [] }
  let inFlight: Promise<void> | null = null

  function set(next: DirectoryState) {
    state = next
    for (const listener of listeners) listener()
  }

  return {
    getSnapshot: () => state,
    subscribe(listener) {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    load() {
      if (state.status === 'ready') return Promise.resolve()
      if (inFlight) return inFlight
      set({ status: 'loading', users: state.users })
      inFlight = load()
        .then(
          (users) => set({ status: 'ready', users }),
          () => set({ status: 'error', users: state.users }),
        )
        .finally(() => {
          inFlight = null
        })
      return inFlight
    },
    replaceForTest(users) {
      set({ status: 'ready', users })
    },
  }
}

let singleton: DirectoryStore | null = null

export function getDirectoryStore(): DirectoryStore {
  singleton ??= createDirectoryStore()
  return singleton
}

const demoState: DirectoryState = { status: 'ready', users: mockUsers }

/** 目前可用的人員（不觸發讀取）：後端模式是已讀到的通訊錄，示範模式是 mock 使用者 */
export function knownPeople(): readonly User[] {
  return isApiEnabled() ? getDirectoryStore().getSnapshot().users : mockUsers
}

/** 簽核人名單；後端模式第一次使用時讀取通訊錄。retry 在讀取失敗後重新讀取 */
export function useApproverDirectory(): DirectoryState & { retry: () => void } {
  const api = isApiEnabled()
  const store = getDirectoryStore()
  const getSnapshot = useCallback(() => (api ? store.getSnapshot() : demoState), [api, store])
  const state = useSyncExternalStore(store.subscribe, getSnapshot, getSnapshot)
  useEffect(() => {
    if (api && state.status === 'idle') void store.load()
  }, [api, store, state.status])
  const retry = useCallback(() => void store.load(), [store])
  return { ...state, retry }
}
