/*
 * 測試用的最小假 IndexedDB（happy-dom 與 Node 都沒有 IndexedDB）：usersStore 的單元測試與後臺的 DOM 測試共用。
 */

/**
 * 假的資料庫連線：一個物件倉庫、一筆資料。
 * 預設交易要等測試呼叫 completeAll() 才結束，用來模擬交易還在排隊；autoComplete 為 true 時讀寫完就自動結束（DOM 測試用）
 */
export function fakeDatabase(initial: unknown, options: { autoComplete?: boolean } = {}) {
  let record = initial
  let puts = 0
  const open: (() => void)[] = []
  const db = {
    onversionchange: null as null | (() => void),
    onclose: null as null | (() => void),
    closed: false,
    close: () => {
      db.closed = true
    },
    transaction: () => {
      if (db.closed) throw new DOMException('The database connection is closing.', 'InvalidStateError')
      let written: { value: unknown } | null = null
      const transaction: Partial<IDBTransaction> & { oncomplete?: () => void } = {
        error: null,
        abort: () => {},
        objectStore: () =>
          ({
            get: () => {
              const request: { result?: unknown; onsuccess?: () => void } = {}
              queueMicrotask(() => {
                request.result = structuredClone(record)
                request.onsuccess?.()
              })
              return request
            },
            put: (value: unknown) => {
              puts++
              written = { value }
            },
          }) as unknown as IDBObjectStore,
      }
      const complete = () => {
        if (written) record = written.value
        transaction.oncomplete?.()
      }
      // 自動結束：等讀取（get 的 microtask）與寫入執行完之後
      if (options.autoComplete) queueMicrotask(() => queueMicrotask(() => queueMicrotask(complete)))
      else open.push(complete)
      return transaction as IDBTransaction
    },
  }
  return {
    db: db as unknown as IDBDatabase,
    raw: db,
    stored: () => record,
    /** 寫入（put）的次數 */
    puts: () => puts,
    /** 結束目前所有交易（寫入生效並觸發 oncomplete） */
    completeAll: async () => {
      for (let i = 0; i < 10; i++) await Promise.resolve()
      open.splice(0).forEach((complete) => complete())
      for (let i = 0; i < 5; i++) await Promise.resolve()
    },
  }
}

/**
 * 一次開啟的結果：連線，或 null／錯誤名稱（例如 'AbortError'）代表這次開啟失敗；
 * 'pending' 代表一直排隊、不回報結果（例如資料庫刪除被其他分頁的舊連線擋住），直到測試呼叫 release()
 */
type OpenResult = IDBDatabase | string | null

/**
 * 假的 IDBFactory：每次 open 依序回傳 databases 裡的下一個結果；傳入函式時每次開啟呼叫它決定結果
 */
export function fakeFactory(databases: OpenResult[] | (() => OpenResult)) {
  let opened = 0
  const waiting: { result?: IDBDatabase; onsuccess?: () => void }[] = []
  const factory = {
    open: () => {
      const db = typeof databases === 'function' ? databases() : databases[opened]
      opened++
      const request: { result?: IDBDatabase; error?: DOMException; onsuccess?: () => void; onerror?: () => void } = {}
      if (db === 'pending') {
        waiting.push(request)
        return request
      }
      queueMicrotask(() => {
        if (db && typeof db !== 'string') {
          request.result = db
          request.onsuccess?.()
        } else {
          request.error = new DOMException('blocked', db ?? 'SecurityError')
          request.onerror?.()
        }
      })
      return request
    },
  }
  return {
    factory: factory as unknown as IDBFactory,
    opened: () => opened,
    /** 讓排隊中的開啟都成功，每一個各給 make() 產生的連線 */
    release: (make: () => IDBDatabase) =>
      waiting.splice(0).forEach((request) => {
        request.result = make()
        request.onsuccess?.()
      }),
  }
}
