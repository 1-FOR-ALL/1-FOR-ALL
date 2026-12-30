import { useCallback, useEffect, useSyncExternalStore } from 'react'
import { isApiEnabled } from '../../../lib/api/client'
import { mockUsers } from '../../../mocks/users'
import type { User } from '../../../types'
import { fetchDirectory } from '../api/approvalsApi'

/**
 * 後端模式的人員名單：GET /api/directory（所有登入者都能讀，只有啟用中的帳號），
 * 用於新增關卡的簽核人選單、預設關卡與姓名顯示。第一次需要時才讀取，讀到後整個瀏覽期間共用；讀不到時可重試。
 * 讀到超過 MAX_AGE_MS 後，下次開啟表單或新增關卡時在背景重新讀取（期間照常顯示舊名單）；
 * 後端回 INVALID_APPROVER（簽核人已停用或不符合資格）時也立刻重新讀取，選單不會再出現已失效的人員。
 * 示範模式一律使用 src/mocks/users.ts。
 */

/** 名單讀到後多久算舊，下次使用時重新讀取 */
export const MAX_AGE_MS = 5 * 60 * 1000

export type DirectoryState = { status: 'idle' | 'loading' | 'error'; users: readonly User[] } | { status: 'ready'; users: readonly User[] }

export interface DirectoryStore {
  getSnapshot(): DirectoryState
  subscribe(listener: () => void): () => void
  /** 讀取名單；讀到且還不算舊、或讀取中時不重複送出；已讀到但算舊時在背景重新讀取 */
  load(): Promise<void>
  /** 不管多久前讀過都重新讀取（後端說簽核人已失效時）；讀取期間與失敗時保留目前的名單 */
  refresh(): Promise<void>
  /** 測試用：直接換成指定的名單 */
  replaceForTest(users: readonly User[]): void
}

export function createDirectoryStore(load: () => Promise<User[]> = fetchDirectory, now: () => number = Date.now): DirectoryStore {
  const listeners = new Set<() => void>()
  let state: DirectoryState = { status: 'idle', users: [] }
  let inFlight: Promise<void> | null = null
  let loadedAt = 0

  function set(next: DirectoryState) {
    state = next
    for (const listener of listeners) listener()
  }

  function fetchNow(): Promise<void> {
    if (inFlight) return inFlight
    // 已讀到名單時在背景重新讀取，選單照常可用；還沒讀到時顯示讀取中
    const background = state.status === 'ready'
    if (!background) set({ status: 'loading', users: state.users })
    inFlight = load()
      .then(
        (users) => {
          loadedAt = now()
          set({ status: 'ready', users })
        },
        () => {
          if (!background) set({ status: 'error', users: state.users })
        },
      )
      .finally(() => {
        inFlight = null
      })
    return inFlight
  }

  return {
    getSnapshot: () => state,
    subscribe(listener) {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    load() {
      if (state.status === 'ready' && now() - loadedAt < MAX_AGE_MS) return Promise.resolve()
      return fetchNow()
    },
    refresh: fetchNow,
    replaceForTest(users) {
      loadedAt = now()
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

/**
 * 簽核人名單；後端模式第一次使用時讀取通訊錄，名單已舊時重新讀取。
 * retry 在讀取失敗後重新讀取；refresh 不管多久前讀過都重新讀取（後端說簽核人已失效時）
 */
export function useApproverDirectory(): DirectoryState & { retry: () => void; refresh: () => void } {
  const api = isApiEnabled()
  const store = getDirectoryStore()
  const getSnapshot = useCallback(() => (api ? store.getSnapshot() : demoState), [api, store])
  const state = useSyncExternalStore(store.subscribe, getSnapshot, getSnapshot)
  useEffect(() => {
    // 第一次使用時讀取；之後每次開啟表單或新增關卡時，名單已舊就重新讀取
    if (api && (state.status === 'idle' || state.status === 'ready')) void store.load()
  }, [api, store, state.status])
  const retry = useCallback(() => void store.load(), [store])
  const refresh = useCallback(() => {
    if (api) void store.refresh()
  }, [api, store])
  return { ...state, retry, refresh }
}
