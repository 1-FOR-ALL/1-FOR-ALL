import { STORAGE_KEY, type AttendanceSnapshot } from './model'
import { readStoredSnapshot, type AttendancePersistence } from './storage'

const databaseName = 'eip-attendance'
const storeName = 'attendance'
const snapshotKey = 'snapshot'

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(databaseName, 1)
    request.onupgradeneeded = () => request.result.createObjectStore(storeName)
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
  })
}

function readLegacySnapshot() {
  try {
    const storage = window.localStorage
    const raw = storage.getItem(STORAGE_KEY)
    return raw === null ? undefined : { storage, raw }
  } catch {
    return undefined
  }
}

function openChangesChannel() {
  try {
    return new BroadcastChannel(databaseName)
  } catch {
    return undefined
  }
}

export function subscribeToAttendanceChanges(onChange: () => void) {
  const channel = openChangesChannel()
  if (!channel) return
  channel.onmessage = onChange
  return () => channel.close()
}

function notifyAttendanceChanged() {
  const channel = openChangesChannel()
  try {
    channel?.postMessage(null)
  } catch {
    // 資料已儲存，通知失敗時可在重新切回分頁後讀取。
  } finally {
    channel?.close()
  }
}

export const indexedAttendanceStorage: AttendancePersistence = {
  async transact<T>(operation: (stored: unknown, save: (snapshot: AttendanceSnapshot) => void) => T) {
    const database = await openDatabase()
    let legacy: ReturnType<typeof readLegacySnapshot>
    let changed = false

    try {
      const result = await new Promise<T>((resolve, reject) => {
        // 在同一筆交易內讀取、檢查和寫入，避免不同分頁覆蓋彼此的更新。
        const transaction = database.transaction(storeName, 'readwrite')
        const store = transaction.objectStore(storeName)
        const request = store.get(snapshotKey)
        let result: T
        let failure: unknown

        request.onsuccess = () => {
          try {
            let stored: unknown = request.result
            if (stored === undefined) {
              legacy = readLegacySnapshot()
              if (legacy) {
                stored = readStoredSnapshot(JSON.parse(legacy.raw))
                store.put(stored, snapshotKey)
              }
            }
            result = operation(stored, (snapshot) => {
              store.put(snapshot, snapshotKey)
              changed = true
            })
          } catch (error) {
            failure = error
            transaction.abort()
          }
        }
        transaction.oncomplete = () => resolve(result)
        transaction.onabort = () => reject(failure ?? transaction.error)
      })

      if (legacy) {
        try {
          if (legacy.storage.getItem(STORAGE_KEY) === legacy.raw) legacy.storage.removeItem(STORAGE_KEY)
        } catch {
          // 搬移已完成。瀏覽器拒絕清除時，保留原本的副本。
        }
      }
      if (changed) notifyAttendanceChanged()
      return result
    } finally {
      database.close()
    }
  },
}
