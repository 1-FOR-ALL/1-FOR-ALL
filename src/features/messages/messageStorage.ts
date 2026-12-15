import { initialRooms, type Room } from './messagesData'

const databaseName = 'eip-messages'
const storeName = 'rooms'
const snapshotKey = 'snapshot'

export type RoomChange = (rooms: Room[]) => Room[] | null

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(databaseName, 1)
    request.onupgradeneeded = () => request.result.createObjectStore(storeName)
    request.onerror = () => reject(request.error)
    request.onsuccess = () => resolve(request.result)
  })
}

async function transact(change?: RoomChange): Promise<{ rooms: Room[]; applied: boolean }> {
  const database = await openDatabase()
  try {
    return await new Promise((resolve, reject) => {
      const transaction = database.transaction(storeName, change ? 'readwrite' : 'readonly')
      const store = transaction.objectStore(storeName)
      const request = store.get(snapshotKey)
      let result: { rooms: Room[]; applied: boolean }
      let failure: unknown

      request.onsuccess = () => {
        try {
          if (request.result !== undefined && !Array.isArray(request.result)) throw new Error('Invalid room snapshot')
          const rooms: Room[] = request.result === undefined ? initialRooms() : request.result
          const updated = change?.(rooms)
          result = { rooms: updated ?? rooms, applied: updated != null }
          // 更新在同一筆交易內讀取最新資料。File 隨聊天室一併儲存。
          if (updated && updated !== rooms) store.put(updated, snapshotKey)
        } catch (error) {
          failure = error
          transaction.abort()
        }
      }
      transaction.oncomplete = () => resolve(result)
      transaction.onabort = () => reject(failure ?? transaction.error)
    })
  } finally {
    database.close()
  }
}

export const messageStorage = {
  async read() {
    return (await transact()).rooms
  },
  update(change: RoomChange) {
    return transact(change)
  },
}
