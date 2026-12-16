import { describe, expect, it, vi } from 'vitest'
import { emptyDraft } from './rules'
import { seedUsers } from './seed'
import { toRecord, usersFromRecord } from './storage'
import type { AdminUser, UserDraft } from './types'
import {
  addUserStep,
  decide,
  GONE_TEXT,
  indexedDbBackend,
  openBrowserBackend,
  pageMemory,
  pageMemoryCell,
  REOPEN_DELAY_MS,
  recordBackend,
  seedStep,
  statusStep,
  updateUserStep,
  type RecordCell,
  type TabChannel,
} from './usersStore'

const draft = (patch: Partial<UserDraft>): UserDraft => ({ ...emptyDraft(), role: 'employee', department: 'it', ...patch })
const zihan = draft({ name: '周子涵', email: 'zihan.chou@company.com' })
const wenhua = draft({ name: '許文華', email: 'wenhua.hsu@company.com' })
const admin = { id: 1, role: 'admin' as const }
const cellWith = (users?: AdminUser[]): RecordCell => ({ record: users ? toRecord(users) : undefined })
const storedIn = (cell: RecordCell) => usersFromRecord(cell.record)

describe('Concurrent writes from several browser tabs (one transaction per update)', () => {
  it('keeps both people when two tabs add different Emails at the same time', async () => {
    const cell = cellWith(seedUsers())
    const [a, b] = [recordBackend(cell, true), recordBackend(cell, true)]
    const [first, second] = await Promise.all([a.transact(addUserStep(zihan, 'admin')), b.transact(addUserStep(wenhua, 'admin'))])
    expect(first.ok && second.ok).toBe(true)
    expect(
      storedIn(cell)
        .slice(16)
        .map((user) => [user.id, user.name]),
    ).toEqual([
      [17, '周子涵'],
      [18, '許文華'],
    ])
  })

  it('lets only one of two tabs add the same Email, and the other gets the field error', async () => {
    const cell = cellWith(seedUsers())
    const [first, second] = await Promise.all([
      recordBackend(cell, true).transact(addUserStep(zihan, 'admin')),
      recordBackend(cell, true).transact(addUserStep({ ...zihan, name: '周子涵二' }, 'admin')),
    ])
    expect(first.ok).toBe(true)
    expect(second).toMatchObject({ ok: false, kind: 'invalid', errors: { email: '這個 Email 已有人使用' } })
    expect(storedIn(cell).filter((user) => user.email === 'zihan.chou@company.com')).toHaveLength(1)
  })

  it('lets only one of two tabs take the free manager seat of a department', async () => {
    const cell = cellWith(seedUsers().map((user) => (user.name === '陳志豪' ? { ...user, status: 'disabled' } : user)))
    const [first, second] = await Promise.all([
      recordBackend(cell, true).transact(addUserStep({ ...zihan, role: 'manager', department: 'sales' }, 'admin')),
      recordBackend(cell, true).transact(addUserStep({ ...wenhua, role: 'manager', department: 'sales' }, 'admin')),
    ])
    expect(first.ok).toBe(true)
    expect(second).toMatchObject({ ok: false, kind: 'invalid', errors: { department: '業務部已有主管周子涵' } })
  })
})

describe('decide', () => {
  it('builds on the stored data and starts from the seed when there is no stored data', () => {
    const { outcome, write } = decide(undefined, statusStep({ id: 10, uid: 'seed-10' }, 'disabled', 'admin'))
    expect(outcome.ok).toBe(true)
    expect(usersFromRecord(write)).toHaveLength(16)
    expect(usersFromRecord(write).find((user) => user.id === 10)?.status).toBe('disabled')
  })

  it('writes nothing when a step refuses, and returns the stored data to show', () => {
    const stored = seedUsers()
    const { outcome, write } = decide(toRecord(stored), addUserStep({ ...zihan, email: 'xiaoming.wang@company.com' }, 'admin'))
    expect(write).toBeUndefined()
    expect(outcome).toMatchObject({ ok: false, kind: 'invalid', latest: stored })
  })

  it('refuses a person whose id was reused after the data was reset', () => {
    const replaced = { ...seedUsers()[8], id: 17, uid: 'u-new', name: '許文華', email: 'wenhua.hsu@company.com' }
    const record = toRecord([...seedUsers(), replaced])
    const staleTarget = { id: 17, uid: 'u-old' }
    expect(decide(record, statusStep(staleTarget, 'disabled', 'admin'))).toMatchObject({ outcome: { kind: 'gone', reason: GONE_TEXT } })
    expect(decide(record, updateUserStep(staleTarget, { ...wenhua, jobTitle: '舊草稿' }, wenhua, admin)).outcome).toMatchObject({
      kind: 'gone',
    })
    expect(decide(record, statusStep({ id: 99, uid: 'u-x' }, 'disabled', 'admin')).outcome).toMatchObject({ kind: 'gone' })
    expect(decide(record, statusStep({ id: 17, uid: 'u-new' }, 'disabled', 'admin')).outcome.ok).toBe(true)
  })

  it('treats seed people as the same person after a reset', () => {
    expect(decide(undefined, statusStep({ id: 9, uid: 'seed-9' }, 'disabled', 'admin')).outcome.ok).toBe(true)
  })
})

describe('recordBackend', () => {
  it('reports a failed write without changing the stored data', async () => {
    const cell = cellWith(seedUsers())
    const before = structuredClone(cell.record)
    cell.failWrites = new DOMException('The quota has been exceeded.', 'QuotaExceededError')
    const outcome = await recordBackend(cell, true).transact(addUserStep(zihan, 'admin'))
    expect(outcome).toMatchObject({ ok: false, kind: 'saveFailed', reason: '瀏覽器儲存空間已滿，這次的變更沒有儲存，請清出空間後再試一次' })
    expect(outcome.latest).toEqual(seedUsers())
    expect(cell.record).toEqual(before)

    cell.failWrites = new DOMException('denied', 'SecurityError')
    expect(await recordBackend(cell, true).transact(addUserStep(zihan, 'admin'))).toMatchObject({
      reason: '瀏覽器拒絕寫入，這次的變更沒有儲存，請稍後再試一次',
    })
  })

  it('writes the seed once and then only reads', async () => {
    const cell = cellWith()
    const backend = recordBackend(cell, true)
    await backend.transact(seedStep)
    expect(storedIn(cell)).toEqual(seedUsers())
    cell.record = toRecord(seedUsers().slice(0, 2))
    expect((await backend.transact(seedStep)).latest).toHaveLength(2)
    expect(storedIn(cell)).toHaveLength(2)
  })

  it('does not write the old list back after the data was cleared', async () => {
    const cell = cellWith([...seedUsers(), { ...seedUsers()[8], id: 17, uid: 'u-old', name: '周子涵', email: 'zihan.chou@company.com' }])
    const backend = recordBackend(cell, true)
    cell.record = undefined
    await backend.transact(statusStep({ id: 10, uid: 'seed-10' }, 'disabled', 'admin'))
    expect(storedIn(cell)).toHaveLength(16)
    expect(storedIn(cell).some((user) => user.name === '周子涵')).toBe(false)
  })

  it('tells subscribers when another tab wrote', () => {
    const backend = recordBackend(cellWith(), true)
    let calls = 0
    const unsubscribe = backend.subscribe(() => calls++)
    backend.emit()
    unsubscribe()
    backend.emit()
    expect(calls).toBe(1)
  })

  it('keeps changes in memory only when storage is blocked', async () => {
    const backend = recordBackend()
    expect(backend.persistent).toBe(false)
    await backend.transact(addUserStep(zihan, 'admin'))
    expect(await backend.read()).toHaveLength(17)
  })

  it('gives new people a uid that differs from every other person', async () => {
    const cell = cellWith(seedUsers())
    const backend = recordBackend(cell, true)
    await backend.transact(addUserStep(zihan, 'admin'))
    await backend.transact(addUserStep(wenhua, 'admin'))
    expect(new Set(storedIn(cell).map((user) => user.uid)).size).toBe(18)
  })
})

describe('usersFromRecord', () => {
  it('fills a uid for people stored before uids existed', () => {
    const legacy = seedUsers().map((user) => ({ ...user, uid: undefined }))
    expect(usersFromRecord({ version: 1, users: legacy })[8].uid).toBe('legacy-9')
  })
})

/**
 * 最小的假 IndexedDB：一個物件倉庫、一筆資料；交易要等測試呼叫 completeAll() 才結束，用來模擬交易還在排隊
 */
function fakeDatabase(initial: unknown) {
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
      open.push(() => {
        if (written) record = written.value
        transaction.oncomplete?.()
      })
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

/** 假的 BroadcastChannel：關閉後 postMessage 跟瀏覽器一樣丟出 InvalidStateError */
function fakeChannel() {
  const log: string[] = []
  let closed = false
  const channel: TabChannel = {
    postMessage: () => {
      if (closed) throw new DOMException('BroadcastChannel is closed.', 'InvalidStateError')
      log.push('posted')
    },
    addEventListener: () => {},
    removeEventListener: () => {},
    close: () => {
      closed = true
      log.push('closed')
    },
  }
  return { channel, log }
}

describe('indexedDbBackend: closing while a write waits', () => {
  it('still tells other tabs and returns the result when the console closes before the write finishes', async () => {
    const database = fakeDatabase(toRecord(seedUsers()))
    const { channel, log } = fakeChannel()
    const backend = indexedDbBackend({} as IDBFactory, database.db, channel)
    const saving = backend.transact(addUserStep(zihan, 'admin'))
    backend.close()
    expect(log).toEqual([])

    await database.completeAll()
    await expect(saving).resolves.toMatchObject({ ok: true })
    expect(usersFromRecord(database.stored()).map((user) => user.name)).toContain('周子涵')
    expect(log).toEqual(['posted', 'closed'])
  })

  it('closes the channel at once when nothing is waiting', () => {
    const { channel, log } = fakeChannel()
    indexedDbBackend({} as IDBFactory, fakeDatabase(undefined).db, channel).close()
    expect(log).toEqual(['closed'])
  })

  it('returns the result even when the notice cannot be sent', async () => {
    const database = fakeDatabase(toRecord(seedUsers()))
    const { channel } = fakeChannel()
    const backend = indexedDbBackend({} as IDBFactory, database.db, channel)
    const saving = backend.transact(addUserStep(zihan, 'admin'))
    channel.close()
    await database.completeAll()
    await expect(saving).resolves.toMatchObject({ ok: true })
  })
})

/** 假的 IDBFactory：每次 open 依序回傳 databases 裡的下一個連線；null 或錯誤名稱（例如 'AbortError'）代表這次開啟失敗 */
function fakeFactory(databases: (IDBDatabase | string | null)[]) {
  let opened = 0
  const factory = {
    open: () => {
      const db = databases[opened++]
      const request: { result?: IDBDatabase; error?: DOMException; onsuccess?: () => void; onerror?: () => void } = {}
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
  return { factory: factory as unknown as IDBFactory, opened: () => opened }
}

const names = (database: ReturnType<typeof fakeDatabase>) => usersFromRecord(database.stored()).map((user) => user.name)

const settle = async () => {
  for (let i = 0; i < 10; i++) await Promise.resolve()
}

describe('indexedDbBackend: the browser closes the connection', () => {
  it('re-reads from a new connection when the connection is closed (for example after clearing site data)', async () => {
    const old = fakeDatabase(toRecord(seedUsers().map((user) => (user.id === 10 ? { ...user, status: 'disabled' as const } : user))))
    const fresh = fakeDatabase(undefined)
    const { factory, opened } = fakeFactory([fresh.db])
    const backend = indexedDbBackend(factory, old.db, null)
    let notified = 0
    backend.subscribe(() => notified++)

    old.raw.closed = true
    old.raw.onclose?.()
    await settle()
    expect(notified).toBe(1)
    const reading = backend.read()
    await settle()
    await fresh.completeAll()
    const users = await reading
    expect(opened()).toBe(1)
    expect(users.find((user) => user.id === 10)!.status).toBe('active')
  })

  it('saves on the first try when the connection was closed without a close event', async () => {
    const old = fakeDatabase(toRecord(seedUsers()))
    const fresh = fakeDatabase(undefined)
    const { factory } = fakeFactory([fresh.db])
    const backend = indexedDbBackend(factory, old.db, null)
    old.raw.closed = true

    const saving = backend.transact(addUserStep(zihan, 'admin'))
    await settle()
    await fresh.completeAll()
    await expect(saving).resolves.toMatchObject({ ok: true })
    expect(usersFromRecord(fresh.stored()).map((user) => user.name)).toContain('周子涵')
  })
})

describe('indexedDbBackend: reopening while the browser is still clearing', () => {
  it('tries again until the database opens, then tells subscribers to re-read', async () => {
    vi.useFakeTimers()
    try {
      const old = fakeDatabase(toRecord(seedUsers()))
      const { factory, opened } = fakeFactory([null, null, fakeDatabase(undefined).db])
      const backend = indexedDbBackend(factory, old.db, null)
      let notified = 0
      backend.subscribe(() => notified++)
      old.raw.closed = true
      old.raw.onclose?.()
      await vi.advanceTimersByTimeAsync(REOPEN_DELAY_MS * 3)
      expect(opened()).toBe(3)
      expect(notified).toBe(1)
    } finally {
      vi.useRealTimers()
    }
  })

  it('saves on the first click while the reconnect is still retrying, and writes only once', async () => {
    vi.useFakeTimers()
    try {
      const old = fakeDatabase(toRecord(seedUsers()))
      const fresh = fakeDatabase(undefined)
      const { factory, opened } = fakeFactory(['AbortError', 'AbortError', fresh.db])
      const backend = indexedDbBackend(factory, old.db, null)
      old.raw.closed = true
      old.raw.onclose?.()

      const saving = backend.transact(addUserStep(zihan, 'admin'))
      await vi.advanceTimersByTimeAsync(REOPEN_DELAY_MS * 3)
      await fresh.completeAll()
      await expect(saving).resolves.toMatchObject({ ok: true })
      expect(opened()).toBe(3)
      expect(fresh.puts()).toBe(1)
      expect(names(fresh)).toContain('周子涵')
    } finally {
      vi.useRealTimers()
    }
  })

  it('also waits for the retries when the closed connection is only noticed when the save starts', async () => {
    vi.useFakeTimers()
    try {
      const old = fakeDatabase(toRecord(seedUsers()))
      const fresh = fakeDatabase(undefined)
      const { factory, opened } = fakeFactory(['AbortError', 'AbortError', fresh.db])
      const backend = indexedDbBackend(factory, old.db, null)
      old.raw.closed = true

      const saving = backend.transact(addUserStep(zihan, 'admin'))
      await vi.advanceTimersByTimeAsync(REOPEN_DELAY_MS * 3)
      await fresh.completeAll()
      await expect(saving).resolves.toMatchObject({ ok: true })
      expect(opened()).toBe(3)
      expect(fresh.puts()).toBe(1)
    } finally {
      vi.useRealTimers()
    }
  })
})

describe('indexedDbBackend: several operations find the same closed connection', () => {
  it('opens only one new connection for a read and a save at the same time, and closes it when the console closes', async () => {
    const old = fakeDatabase(toRecord(seedUsers()))
    const fresh = fakeDatabase(toRecord(seedUsers()))
    const { factory, opened } = fakeFactory([fresh.db, fakeDatabase(undefined).db])
    const backend = indexedDbBackend(factory, old.db, null)
    old.raw.closed = true

    const reading = backend.read()
    const saving = backend.transact(addUserStep(zihan, 'admin'))
    await settle()
    await fresh.completeAll()
    await expect(reading).resolves.toHaveLength(16)
    await expect(saving).resolves.toMatchObject({ ok: true })
    expect(opened()).toBe(1)
    expect(names(fresh)).toContain('周子涵')

    backend.close()
    await settle()
    expect(fresh.raw.closed).toBe(true)
  })
})

describe('openBrowserBackend: falling back to memory', () => {
  it('keeps using IndexedDB after a temporary failure when the first open of the page succeeded', async () => {
    const original = Object.getOwnPropertyDescriptor(globalThis, 'indexedDB')
    const firstDb = fakeDatabase(toRecord(seedUsers()))
    const fresh = fakeDatabase(toRecord(seedUsers()))
    const { factory, opened } = fakeFactory([firstDb.db, 'AbortError', 'AbortError', 'AbortError', fresh.db])
    Object.defineProperty(globalThis, 'indexedDB', { value: factory, configurable: true })
    pageMemory.active = false
    pageMemory.firstOpen = null
    vi.useFakeTimers()
    try {
      const first = await openBrowserBackend()
      expect(first.persistent).toBe(true)
      first.close()

      // 離開後臺再進入時，清除網站資料還沒結束：前幾次開啟得到 AbortError
      const second = await openBrowserBackend()
      expect(second.persistent).toBe(true)
      expect(pageMemory.active).toBe(false)
      const saving = second.transact(addUserStep(zihan, 'admin'))
      await vi.advanceTimersByTimeAsync(REOPEN_DELAY_MS * 3)
      await fresh.completeAll()
      await expect(saving).resolves.toMatchObject({ ok: true })
      expect(opened()).toBe(5)
      expect(names(fresh)).toContain('周子涵')
    } finally {
      vi.useRealTimers()
      if (original) Object.defineProperty(globalThis, 'indexedDB', original)
      else delete (globalThis as { indexedDB?: unknown }).indexedDB
      pageMemory.active = false
      pageMemory.firstOpen = null
    }
  })

  it('lets the first open decide for calls made at the same time', async () => {
    const original = Object.getOwnPropertyDescriptor(globalThis, 'indexedDB')
    const { factory, opened } = fakeFactory([null, fakeDatabase(undefined).db])
    Object.defineProperty(globalThis, 'indexedDB', { value: factory, configurable: true })
    pageMemory.active = false
    pageMemory.firstOpen = null
    try {
      const [first, second] = await Promise.all([openBrowserBackend(), openBrowserBackend()])
      expect([first.persistent, second.persistent]).toEqual([false, false])
      expect(opened()).toBe(1)
    } finally {
      if (original) Object.defineProperty(globalThis, 'indexedDB', original)
      else delete (globalThis as { indexedDB?: unknown }).indexedDB
      pageMemory.active = false
      pageMemory.firstOpen = null
    }
  })

  it('stays in memory for the rest of the page once it fell back, even if IndexedDB opens later', async () => {
    const original = Object.getOwnPropertyDescriptor(globalThis, 'indexedDB')
    const { factory, opened } = fakeFactory([null, fakeDatabase(undefined).db])
    Object.defineProperty(globalThis, 'indexedDB', { value: factory, configurable: true })
    pageMemory.active = false
    pageMemory.firstOpen = null
    pageMemoryCell.record = undefined
    try {
      const first = await openBrowserBackend()
      expect(first.persistent).toBe(false)
      await first.transact(addUserStep(zihan, 'admin'))

      const second = await openBrowserBackend()
      expect(second.persistent).toBe(false)
      expect(opened()).toBe(1)
      expect((await second.read()).map((user) => user.name)).toContain('周子涵')
    } finally {
      if (original) Object.defineProperty(globalThis, 'indexedDB', original)
      else delete (globalThis as { indexedDB?: unknown }).indexedDB
      pageMemory.active = false
      pageMemory.firstOpen = null
      pageMemoryCell.record = undefined
    }
  })
})
