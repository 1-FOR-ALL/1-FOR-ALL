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
  /** holdReads() 期間的讀取：等測試放行才回傳結果 */
  let heldReads: (() => void)[] | null = null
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
      let complete = () => {}
      const transaction: Partial<IDBTransaction> & { oncomplete?: () => void } = {
        error: null,
        abort: () => {},
        objectStore: () =>
          ({
            get: () => {
              const request: { result?: unknown; onsuccess?: () => void } = {}
              const deliver = () => {
                request.result = structuredClone(record)
                request.onsuccess?.()
                // 自動結束：讀取（與 onsuccess 裡的寫入）之後
                if (options.autoComplete) queueMicrotask(() => queueMicrotask(complete))
              }
              if (heldReads) heldReads.push(deliver)
              else queueMicrotask(deliver)
              return request
            },
            put: (value: unknown) => {
              puts++
              written = { value }
            },
          }) as unknown as IDBObjectStore,
      }
      complete = () => {
        if (written) record = written.value
        transaction.oncomplete?.()
      }
      if (!options.autoComplete) open.push(complete)
      return transaction as IDBTransaction
    },
  }
  return {
    db: db as unknown as IDBDatabase,
    raw: db,
    stored: () => record,
    /** 之後的讀取先不回傳，呼叫回傳的函式才放行（模擬較早發出的讀取晚到） */
    holdReads: () => {
      heldReads = []
      return () => {
        const reads = heldReads ?? []
        heldReads = null
        reads.forEach((deliver) => deliver())
      }
    },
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
type OpenResult = IDBDatabase | string | null | Delayed
/** 過 delayMs 毫秒才回傳 result（例如每次開啟都要等很久才失敗） */
type Delayed = { delayMs: number; result: IDBDatabase | string | null }

/**
 * 假的 IDBFactory：每次 open 依序回傳 databases 裡的下一個結果；傳入函式時每次開啟呼叫它決定結果
 */
export function fakeFactory(databases: OpenResult[] | (() => OpenResult)) {
  let opened = 0
  const waiting: { result?: IDBDatabase; onsuccess?: () => void }[] = []
  const factory = {
    open: () => {
      const planned = typeof databases === 'function' ? databases() : databases[opened]
      opened++
      const delayed = planned && typeof planned === 'object' && 'delayMs' in planned ? planned : null
      const db = delayed ? delayed.result : (planned as IDBDatabase | string | null)
      const request: { result?: IDBDatabase; error?: DOMException; onsuccess?: () => void; onerror?: () => void } = {}
      if (db === 'pending') {
        waiting.push(request)
        return request
      }
      const settle = (deliver: () => void) => (delayed ? setTimeout(deliver, delayed.delayMs) : queueMicrotask(deliver))
      settle(() => {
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
