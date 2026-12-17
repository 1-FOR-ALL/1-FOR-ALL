import { initialRooms, type Room } from './messagesData'

const databaseName = 'eip-messages'
const storeName = 'rooms'
const snapshotKey = 'snapshot'
const databaseOpenTimeout = 8_000

export class MessageDatabaseOpenError extends Error {}

export type RoomChange = (rooms: Room[]) => Room[] | null

export function openMessageChangesChannel() {
  try {
    return typeof BroadcastChannel === 'function' ? new BroadcastChannel(databaseName) : undefined
  } catch {
    return undefined
  }
}

export function notifyMessageChanges(channel?: BroadcastChannel) {
  const sender = channel ?? openMessageChangesChannel()
  try {
    sender?.postMessage(null)
  } catch {
    // 通知失敗時，已提交的交易仍然成功。
  } finally {
    if (!channel) sender?.close()
  }
}

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(databaseName, 1)
    let settled = false
    const timeout = setTimeout(() => fail(new MessageDatabaseOpenError('開啟通訊資料庫逾時，請重新讀取。')), databaseOpenTimeout)

    function fail(error: Error | null) {
      if (settled) return
      settled = true
      clearTimeout(timeout)
      reject(error)
    }

    request.onupgradeneeded = () => request.result.createObjectStore(storeName)
    request.onblocked = () => fail(new MessageDatabaseOpenError('通訊資料庫被其他分頁占用，請關閉其他同站分頁後重新讀取。'))
    request.onerror = () => fail(request.error)
    request.onsuccess = () => {
      const database = request.result
      if (settled) {
        database.close()
        return
      }
      settled = true
      clearTimeout(timeout)
      database.onversionchange = () => database.close()
      resolve(database)
    }
  })
}

interface TransactionResult {
  rooms: Room[]
  applied: boolean
  changed: boolean
}

async function transact(change?: RoomChange): Promise<TransactionResult> {
  const database = await openDatabase()
  try {
    return await new Promise((resolve, reject) => {
      const transaction = database.transaction(storeName, change ? 'readwrite' : 'readonly')
      const store = transaction.objectStore(storeName)
      const request = store.get(snapshotKey)
      let result: TransactionResult
      let failure: unknown

      request.onsuccess = () => {
        try {
          if (request.result !== undefined && !Array.isArray(request.result)) throw new Error('Invalid room snapshot')
          const rooms: Room[] = request.result === undefined ? initialRooms() : request.result
          const updated = change?.(rooms)
          result = { rooms: updated ?? rooms, applied: updated != null, changed: updated != null && updated !== rooms }
          // 更新在同一筆交易內讀取最新資料。File 隨聊天室一併儲存。
          if (result.changed) store.put(result.rooms, snapshotKey)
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
