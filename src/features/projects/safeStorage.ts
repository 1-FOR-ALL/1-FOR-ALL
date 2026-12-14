/**
 * 安全讀寫 localStorage／sessionStorage：瀏覽器封鎖儲存（例如隱私設定）時，
 * 連取得 window.localStorage 都會丟出 SecurityError。這裡把錯誤吞掉，不讓它傳到 React：
 * 讀不到回傳 null、寫不進去回傳 false，由呼叫端決定要只存在記憶體還是顯示錯誤。
 */

export type StorageKind = 'localStorage' | 'sessionStorage'

export function readStorage(kind: StorageKind, key: string): string | null {
  try {
    return window[kind].getItem(key)
  } catch {
    return null
  }
}

/** 寫入成功回傳 true；封鎖或容量已滿時回傳 false */
export function writeStorage(kind: StorageKind, key: string, value: string): boolean {
  try {
    window[kind].setItem(key, value)
    return true
  } catch {
    return false
  }
}

/**
 * 這個分頁能不能使用 storage。封鎖時（取得 storage 或讀取就丟錯）回傳 false；
 * 容量已滿不算封鎖：storage 仍然讀得到，只是寫入會失敗。
 */
export function storageAvailable(kind: StorageKind): boolean {
  try {
    window[kind].getItem('eip.storage-check')
    return true
  } catch {
    return false
  }
}
