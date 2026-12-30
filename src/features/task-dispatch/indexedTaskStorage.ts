import { isStoredTasks, parseLegacyTaskSnapshot, TASK_STORAGE_KEY, type TaskPersistence } from './storage'

const databaseName = 'eip-task-dispatch'
const storeName = 'tasks'
const recordKey = 'snapshot'

export function openTaskChangesChannel() {
  try {
    return typeof BroadcastChannel === 'function' ? new BroadcastChannel(databaseName) : undefined
  } catch {
    return undefined
  }
}

export function subscribeToTaskChanges(onChange: () => void, ownSource?: string) {
  const channel = openTaskChangesChannel()
  if (!channel) return
  channel.onmessage = (event) => {
    if (!ownSource || event.data !== ownSource) onChange()
  }
  return () => channel.close()
}

function openTaskDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(databaseName, 1)
    request.onupgradeneeded = () => request.result.createObjectStore(storeName)
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
  })
}

async function withSnapshot<T>(
  mode: IDBTransactionMode,
  operation: (entry: unknown, store: IDBObjectStore) => T,
  signal?: AbortSignal,
): Promise<T> {
  const database = await openTaskDatabase()
  try {
    signal?.throwIfAborted()
    return await new Promise<T>((resolve, reject) => {
      const transaction = database.transaction(storeName, mode)
      const store = transaction.objectStore(storeName)
      const request = store.get(recordKey)
      let result: T
      let failure: unknown
      function abort() {
        try {
          transaction.abort()
        } catch {
          // The transaction has already finished.
        }
      }
      signal?.addEventListener('abort', abort, { once: true })
      request.onsuccess = () => {
        try {
          if (request.result === null) throw new Error('Invalid task record')
          result = operation(request.result === undefined ? null : request.result, store)
        } catch (error) {
          failure = error
          abort()
        }
      }
      transaction.oncomplete = () => {
        signal?.removeEventListener('abort', abort)
        resolve(result)
      }
      transaction.onabort = () => {
        signal?.removeEventListener('abort', abort)
        reject(failure ?? transaction.error ?? signal?.reason)
      }
    })
  } finally {
    database.close()
  }
}

export const indexedTaskStorage: TaskPersistence = {
  async read() {
    const legacyStorage = window.localStorage
    const legacy = legacyStorage.getItem(TASK_STORAGE_KEY)
    const { entry, migrated } = await withSnapshot(legacy === null ? 'readonly' : 'readwrite', (entry, store) => {
      if (entry !== null || legacy === null) return { entry, migrated: false }
      const migratedEntry = { revision: crypto.randomUUID(), snapshot: parseLegacyTaskSnapshot(legacy) }
      store.put(migratedEntry, recordKey)
      return { entry: migratedEntry, migrated: true }
    })
    if (migrated) {
      try {
        if (legacyStorage.getItem(TASK_STORAGE_KEY) === legacy) legacyStorage.removeItem(TASK_STORAGE_KEY)
      } catch {
        // The IndexedDB transaction has committed. A denied or changed legacy copy is left untouched.
      }
    }
    return entry
  },

  async write(previousRevision, next, signal) {
    const saved = await withSnapshot(
      'readwrite',
      (current, store) => {
        if (current === null ? previousRevision !== null : !isStoredTasks(current) || current.revision !== previousRevision) return false
        store.put(next, recordKey)
        return true
      },
      signal,
    )
    if (saved) {
      const channel = openTaskChangesChannel()
      try {
        channel?.postMessage(null)
      } catch {
        // The snapshot is already saved. A missed notification does not change that result.
      } finally {
        channel?.close()
      }
    }
    return saved
  },
}
