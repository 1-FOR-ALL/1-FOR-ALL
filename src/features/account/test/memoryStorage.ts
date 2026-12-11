import type { StorageLike } from '../data/accountStore'

/**
 * 記憶體版 storage（可設定寫入失敗），不需要瀏覽器環境。
 * failWrites：true＝像瀏覽器容量不足（QuotaExceededError），'blocked'＝像瀏覽器封鎖本機儲存（SecurityError）。
 */
export function memoryStorage(failWrites: boolean | 'blocked' = false): StorageLike & { data: Map<string, string> } {
  const data = new Map<string, string>()
  return {
    data,
    getItem: (key) => data.get(key) ?? null,
    setItem: (key, value) => {
      if (failWrites === 'blocked') throw new DOMException('The operation is insecure.', 'SecurityError')
      if (failWrites) throw new DOMException('The quota has been exceeded.', 'QuotaExceededError')
      data.set(key, value)
    },
  }
}
