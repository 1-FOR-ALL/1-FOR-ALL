import type { StorageLike } from '../data/loginService'

/** 記憶體版 storage（可設定寫入失敗），不需要瀏覽器環境 */
export function memoryStorage(failWrites = false): StorageLike & { data: Map<string, string>; failWrites: boolean } {
  const data = new Map<string, string>()
  const storage = {
    data,
    failWrites,
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => {
      if (storage.failWrites) throw new Error('QuotaExceededError')
      data.set(key, value)
    },
  }
  return storage
}
