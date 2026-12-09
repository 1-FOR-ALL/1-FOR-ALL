/**
 * 安全讀寫 localStorage／sessionStorage：瀏覽器封鎖儲存（例如隱私設定）時，
 * 連取得 window.localStorage 都會拋出 SecurityError。這裡把錯誤吞掉：
 * 讀不到就回傳 null、寫不進去就略過，這個模組改成只存在記憶體，不影響整站啟動。
 */

type StorageKind = 'localStorage' | 'sessionStorage'

export function readStorage(kind: StorageKind, key: string): string | null {
  try {
    return window[kind].getItem(key)
  } catch {
    return null
  }
}

export function writeStorage(kind: StorageKind, key: string, value: string): void {
  try {
    window[kind].setItem(key, value)
  } catch {
    // 封鎖或容量已滿：只保留在記憶體
  }
}
