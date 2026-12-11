import { useCallback, useSyncExternalStore } from 'react'
import { getAccountStore, type AccountData, type StoredAccount } from './accountStore'

/** 讀取一位使用者的帳號資料，並在資料改變時重新渲染 */
export function useAccount(userId: number): { account: AccountData; update: (patch: StoredAccount) => void } {
  const store = getAccountStore()
  const getSnapshot = useCallback(() => store.get(userId), [store, userId])
  const account = useSyncExternalStore(store.subscribe, getSnapshot, getSnapshot)
  const update = useCallback((patch: StoredAccount) => store.update(userId, patch), [store, userId])
  return { account, update }
}
