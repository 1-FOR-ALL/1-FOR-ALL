/**
 * 安全讀寫 localStorage／sessionStorage：瀏覽器封鎖儲存（例如隱私設定）時，
 * 連取得 window.localStorage 都會拋出 SecurityError。這裡把錯誤吞掉：
 * 讀不到就回傳 null、寫不進去就回傳 false，這個模組改成只存在記憶體，不影響整站啟動。
 */

type StorageKind = 'localStorage' | 'sessionStorage'

export function readStorage(kind: StorageKind, key: string): string | null {
  try {
    return window[kind].getItem(key)
  } catch {
    return null
  }
}

/** 寫入成功回傳 true；封鎖或容量已滿時回傳 false，由呼叫端決定是否只保留在記憶體 */
export function writeStorage(kind: StorageKind, key: string, value: string): boolean {
  try {
    window[kind].setItem(key, value)
    return true
  } catch {
    return false
  }
}

/** 移除一個鍵；封鎖時不做任何事 */
export function removeStorage(kind: StorageKind, key: string): void {
  try {
    window[kind].removeItem(key)
  } catch {
    // 讀寫都被封鎖時沒有東西可以移除
  }
}
