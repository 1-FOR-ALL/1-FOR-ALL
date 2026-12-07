import type { StorageLike } from '../data/accountStore'

/** 記憶體版 storage（可設定寫入失敗），不需要瀏覽器環境 */
export function memoryStorage(failWrites = false): StorageLike & { data: Map<string, string> } {
  const data = new Map<string, string>()
  return {
    data,
    getItem: (key) => data.get(key) ?? null,
    setItem: (key, value) => {
      if (failWrites) throw new Error('QuotaExceededError')
      data.set(key, value)
    },
  }
}
