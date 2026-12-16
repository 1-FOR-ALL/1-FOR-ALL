import type { StorageLike } from '../data/loginService'

/**
 * 記憶體版 storage（可設定寫入失敗），不需要瀏覽器環境。
 * failWrites：true＝像瀏覽器容量不足（QuotaExceededError），'blocked'＝像瀏覽器封鎖本機儲存（SecurityError）。
 */
export function memoryStorage(
  failWrites: boolean | 'blocked' = false,
): StorageLike & { data: Map<string, string>; failWrites: boolean | 'blocked' } {
  const data = new Map<string, string>()
  const storage = {
    data,
    failWrites,
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => {
      if (storage.failWrites === 'blocked') throw new DOMException('The operation is insecure.', 'SecurityError')
      if (storage.failWrites) throw new DOMException('The quota has been exceeded.', 'QuotaExceededError')
      data.set(key, value)
    },
  }
  return storage
}
