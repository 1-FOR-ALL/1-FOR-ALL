import { describe, expect, it, vi } from 'vitest'
import { draftFromUser, emptyDraft } from './rules'
import { seedUsers } from './seed'
import { toRecord, usersFromRecord } from './storage'
import type { AdminUser, UserDraft } from './types'
import {
  addUserStep,
  applyChange,
  decide,
  GONE_TEXT,
  OPEN_TIMEOUT_MS,
  indexedDbBackend,
  openBrowserBackend,
  pageMemory,
  pageMemoryCell,
  REOPEN_DELAY_MS,
  REOPEN_TRIES,
  RECONNECT_LIMIT_MS,
  recordBackend,
  seedStep,
  statusStep,
  updateUserStep,
  type BackendEvent,
  type RecordCell,
  type TabChannel,
} from './usersStore'
import { fakeDatabase, fakeFactory } from '../test/fakeIndexedDb'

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

  it('in API mode an edit keeps the backend Email even when an old draft changed it', () => {
    const users = seedUsers()
    const target = users[8]
    const original = draftFromUser(target)
    const changed = { ...original, email: 'changed@company.com', jobTitle: '新職稱' }
    const result = updateUserStep(target, changed, original, admin, { apiMode: true })(users, { empty: false })
    expect(result).toMatchObject({ ok: true, value: { email: target.email, jobTitle: '新職稱' } })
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

describe('indexedDbBackend: the database stays closed (ke92199-sudo, PR #53 review of fd33296)', () => {
  it('tells subscribers the data is unreadable when the background reconnect runs out of tries', async () => {
    vi.useFakeTimers()
    try {
      const old = fakeDatabase(toRecord(seedUsers()))
      const { factory, opened } = fakeFactory(() => 'AbortError')
      const backend = indexedDbBackend(factory, old.db, null)
      const events: BackendEvent[] = []
      backend.subscribe((event) => events.push(event))
      old.raw.closed = true
      old.raw.onclose?.()
      await vi.advanceTimersByTimeAsync(REOPEN_TRIES * REOPEN_DELAY_MS)
      expect(opened()).toBe(REOPEN_TRIES)
      expect(events).toEqual(['unreadable'])
    } finally {
      vi.useRealTimers()
    }
  })

  it('gives up on an open that keeps waiting (deletion blocked by an old connection) and closes it if it opens later', async () => {
    vi.useFakeTimers()
    try {
      const { factory, opened, release } = fakeFactory(['pending'])
      const backend = indexedDbBackend(factory, null, null)
      const loading = backend.transact(seedStep)
      await vi.advanceTimersByTimeAsync(OPEN_TIMEOUT_MS)
      const outcome = await loading
      expect(outcome).toMatchObject({ ok: false, kind: 'saveFailed' })
      expect(outcome.latest).toBeUndefined()
      // 已經等得夠久：逾時不再重試，不會再排一個開啟要求
      expect(opened()).toBe(1)

      const late = fakeDatabase(undefined)
      release(() => late.db)
      expect(late.raw.closed).toBe(true)
    } finally {
      vi.useRealTimers()
    }
  })
})

describe('openBrowserBackend: indexedDB itself throws after the first open succeeded', () => {
  it('keeps using IndexedDB and reads the saved list once indexedDB is available again', async () => {
    const original = Object.getOwnPropertyDescriptor(globalThis, 'indexedDB')
    const saved = toRecord(seedUsers().map((user) => (user.id === 9 ? { ...user, status: 'disabled' as const } : user)))
    const { factory } = fakeFactory(() => fakeDatabase(saved, { autoComplete: true }).db)
    const access = { blocked: false }
    Object.defineProperty(globalThis, 'indexedDB', {
      configurable: true,
      get: () => {
        if (access.blocked) throw new DOMException('The operation is insecure.', 'SecurityError')
        return factory
      },
    })
    pageMemory.active = false
    pageMemory.firstOpen = null
    pageMemoryCell.record = undefined
    vi.useFakeTimers()
    try {
      const first = await openBrowserBackend()
      expect(first.persistent).toBe(true)
      first.close()

      access.blocked = true
      const second = await openBrowserBackend()
      expect(second.persistent).toBe(true)
      expect(pageMemory.active).toBe(false)
      const loading = second.transact(seedStep)
      await vi.advanceTimersByTimeAsync(REOPEN_DELAY_MS * 2)
      access.blocked = false
      await vi.advanceTimersByTimeAsync(REOPEN_DELAY_MS * 2)
      const outcome = await loading
      expect(outcome.ok).toBe(true)
      expect(outcome.latest?.find((user) => user.id === 9)?.status).toBe('disabled')
      expect(pageMemoryCell.record).toBeUndefined()
    } finally {
      vi.useRealTimers()
      if (original) Object.defineProperty(globalThis, 'indexedDB', original)
      else delete (globalThis as { indexedDB?: unknown }).indexedDB
      pageMemory.active = false
      pageMemory.firstOpen = null
      pageMemoryCell.record = undefined
    }
  })
})

const withIndexedDb = async (factory: IDBFactory, run: () => Promise<void>) => {
  const original = Object.getOwnPropertyDescriptor(globalThis, 'indexedDB')
  Object.defineProperty(globalThis, 'indexedDB', { value: factory, configurable: true })
  pageMemory.active = false
  pageMemory.firstOpen = null
  pageMemoryCell.record = undefined
  vi.useFakeTimers()
  try {
    await run()
  } finally {
    vi.useRealTimers()
    if (original) Object.defineProperty(globalThis, 'indexedDB', original)
    else delete (globalThis as { indexedDB?: unknown }).indexedDB
    pageMemory.active = false
    pageMemory.firstOpen = null
    pageMemoryCell.record = undefined
  }
}
const saved = () => toRecord(seedUsers().map((user) => (user.id === 9 ? { ...user, status: 'disabled' as const } : user)))

describe('First open and reconnect time limits (ke92199-sudo, PR #53 review of 8852bbf)', () => {
  it('does not switch to memory when the first open only times out, and uses IndexedDB once it opens', async () => {
    const later = fakeDatabase(saved(), { autoComplete: true })
    const { factory } = fakeFactory(['pending', later.db])
    await withIndexedDb(factory, async () => {
      const first = openBrowserBackend()
      const failed = expect(first).rejects.toThrow()
      await vi.advanceTimersByTimeAsync(OPEN_TIMEOUT_MS)
      await failed
      expect(pageMemory.active).toBe(false)

      const second = await openBrowserBackend()
      expect(second.persistent).toBe(true)
      const outcome = await second.transact(seedStep)
      expect(outcome.latest?.find((user) => user.id === 9)?.status).toBe('disabled')
    })
  })

  it('treats AbortError on the first open as temporary, also for calls made at the same time', async () => {
    const { factory } = fakeFactory(['AbortError', fakeDatabase(saved(), { autoComplete: true }).db])
    await withIndexedDb(factory, async () => {
      const results = await Promise.allSettled([openBrowserBackend(), openBrowserBackend()])
      expect(results.map((result) => result.status)).toEqual(['rejected', 'rejected'])
      expect(pageMemory.active).toBe(false)
      expect((await openBrowserBackend()).persistent).toBe(true)
    })
  })

  it('still falls back to memory when the first open is refused (for example SecurityError)', async () => {
    const { factory } = fakeFactory(['SecurityError'])
    await withIndexedDb(factory, async () => {
      expect((await openBrowserBackend()).persistent).toBe(false)
      expect(pageMemory.active).toBe(true)
    })
  })

  it('gives up the whole reconnect within RECONNECT_LIMIT_MS even when every open fails slowly', async () => {
    const { factory, opened } = fakeFactory(() => ({ delayMs: 2900, result: 'AbortError' }))
    await withIndexedDb(factory, async () => {
      const backend = indexedDbBackend(factory, null, null)
      let outcome: Awaited<ReturnType<typeof backend.transact>> | undefined
      void backend.transact(seedStep).then((result) => (outcome = result))
      await vi.advanceTimersByTimeAsync(RECONNECT_LIMIT_MS)
      expect(outcome).toMatchObject({ ok: false, kind: 'saveFailed' })
      expect(outcome?.latest).toBeUndefined()
      expect(opened()).toBeLessThan(REOPEN_TRIES)
    })
  })
})

describe('First open errors, one deadline per save, monotonic clock (ke92199-sudo, PR #53 review of 4651d58)', () => {
  it('does not switch to memory when the first open fails with UnknownError, and opens IndexedDB on the next entry', async () => {
    const later = fakeDatabase(saved(), { autoComplete: true })
    const { factory, opened } = fakeFactory(['UnknownError', later.db])
    await withIndexedDb(factory, async () => {
      await expect(openBrowserBackend()).rejects.toThrow()
      expect(pageMemory.active).toBe(false)

      const second = await openBrowserBackend()
      expect(opened()).toBe(2)
      expect(second.persistent).toBe(true)
      const outcome = await second.transact(seedStep)
      expect(outcome.latest?.find((user) => user.id === 9)?.status).toBe('disabled')
    })
  })

  it('still falls back to memory when the first open fails with InvalidStateError (older Firefox private windows)', async () => {
    const { factory } = fakeFactory(['InvalidStateError'])
    await withIndexedDb(factory, async () => {
      expect((await openBrowserBackend()).persistent).toBe(false)
      expect(pageMemory.active).toBe(true)
    })
  })

  it('keeps the remaining time when the new connection closes before the transaction starts, instead of starting a new round', async () => {
    const closedAgain = fakeDatabase(undefined)
    closedAgain.raw.closed = true
    const plan = [
      { delayMs: 2500, result: 'AbortError' },
      { delayMs: 2500, result: closedAgain.db },
    ]
    let next = 0
    const { factory, opened } = fakeFactory(() => plan[next++] ?? 'pending')
    await withIndexedDb(factory, async () => {
      const backend = indexedDbBackend(factory, null, null)
      let outcome: Awaited<ReturnType<typeof backend.transact>> | undefined
      void backend.transact(seedStep).then((result) => (outcome = result))
      await vi.advanceTimersByTimeAsync(RECONNECT_LIMIT_MS)
      expect(opened()).toBe(3)
      expect(outcome).toMatchObject({ ok: false, kind: 'saveFailed' })
    })
  })

  it('does not extend the reconnect deadline when the system clock is set back', async () => {
    const { factory, opened } = fakeFactory(() => ({ delayMs: 2900, result: 'AbortError' }))
    await withIndexedDb(factory, async () => {
      const backend = indexedDbBackend(factory, null, null)
      let outcome: Awaited<ReturnType<typeof backend.transact>> | undefined
      void backend.transact(seedStep).then((result) => (outcome = result))
      await vi.advanceTimersByTimeAsync(REOPEN_DELAY_MS)
      vi.setSystemTime(Date.now() - 60_000)
      await vi.advanceTimersByTimeAsync(RECONNECT_LIMIT_MS - REOPEN_DELAY_MS)
      expect(outcome).toMatchObject({ ok: false, kind: 'saveFailed' })
      expect(opened()).toBeLessThan(REOPEN_TRIES)
    })
  })
})

describe('Each save keeps its own deadline (ke92199-sudo, PR #53 review of e2afadd)', () => {
  it('lets a save that joined a running reconnect late keep waiting after that round ends', async () => {
    const late = fakeDatabase(undefined)
    const fresh = fakeDatabase(saved(), { autoComplete: true })
    const plan = [
      { delayMs: 2500, result: 'AbortError' },
      { delayMs: 2500, result: 'AbortError' },
      // 第三次開啟晚於這一輪的期限才開好：這一輪逾時結束
      { delayMs: 500, result: late.db },
      fresh.db,
    ]
    let next = 0
    const { factory, opened } = fakeFactory(() => plan[next++] ?? 'pending')
    await withIndexedDb(factory, async () => {
      const backend = indexedDbBackend(factory, null, null)
      let first: Awaited<ReturnType<typeof backend.transact>> | undefined
      let second: Awaited<ReturnType<typeof backend.transact>> | undefined
      void backend.transact(seedStep).then((result) => (first = result))
      await vi.advanceTimersByTimeAsync(RECONNECT_LIMIT_MS - 600)
      void backend.transact(statusStep({ id: 10, uid: 'seed-10' }, 'disabled', 'admin')).then((result) => (second = result))
      await vi.advanceTimersByTimeAsync(1000)
      expect(first).toMatchObject({ ok: false, kind: 'saveFailed' })
      expect(second).toMatchObject({ ok: true })
      expect(opened()).toBe(4)
      expect(fresh.puts()).toBe(1)
    })
  })

  it('does not start writing when the connection arrives after the save deadline, before the timeout callback runs', async () => {
    const fresh = fakeDatabase(undefined)
    const { factory, release } = fakeFactory(['pending'])
    await withIndexedDb(factory, async () => {
      const backend = indexedDbBackend(factory, null, null)
      let outcome: Awaited<ReturnType<typeof backend.transact>> | undefined
      void backend.transact(seedStep).then((result) => (outcome = result))
      await vi.advanceTimersByTimeAsync(0)
      // 時間已經超過期限，但逾時計時器還沒輪到：開好的事件先被處理
      const past = performance.now() + RECONNECT_LIMIT_MS + 1
      const clock = vi.spyOn(performance, 'now').mockReturnValue(past)
      try {
        release(() => fresh.db)
        await vi.advanceTimersByTimeAsync(0)
        await fresh.completeAll()
        expect(outcome).toMatchObject({ ok: false, kind: 'saveFailed' })
        expect(fresh.puts()).toBe(0)
      } finally {
        clock.mockRestore()
      }
    })
  })
})

describe('Late saves, leaving the console, and the stale notice (ke92199-sudo, PR #53 review of ac12ed7)', () => {
  /** 第一輪：兩次 AbortError，第三次晚於這一輪的期限才開好（逾時結束）；之後的開啟立即成功 */
  function slowFirstRound(fresh: ReturnType<typeof fakeDatabase>) {
    const plan = [
      { delayMs: 2500, result: 'AbortError' },
      { delayMs: 2500, result: 'AbortError' },
      { delayMs: 500, result: fakeDatabase(undefined).db },
    ]
    let next = 0
    return fakeFactory(() => plan[next++] ?? fresh.db)
  }

  it('keeps waiting for a save sent before leaving the console, then writes, tells other tabs and closes', async () => {
    const fresh = fakeDatabase(saved(), { autoComplete: true })
    const { factory, opened } = slowFirstRound(fresh)
    const { channel, log } = fakeChannel()
    await withIndexedDb(factory, async () => {
      const backend = indexedDbBackend(factory, null, channel)
      void backend.transact(seedStep)
      await vi.advanceTimersByTimeAsync(RECONNECT_LIMIT_MS - 600)
      let second: Awaited<ReturnType<typeof backend.transact>> | undefined
      void backend.transact(statusStep({ id: 10, uid: 'seed-10' }, 'disabled', 'admin')).then((result) => (second = result))
      // 切到其他頁面：後臺關閉，但這筆儲存還在等
      backend.close()
      await vi.advanceTimersByTimeAsync(1000)
      expect(second).toMatchObject({ ok: true })
      expect(opened()).toBe(4)
      expect(fresh.puts()).toBe(1)
      expect(log).toEqual(['posted', 'closed'])
    })
  })

  it('starts the next round at once when the save has less than one retry interval left', async () => {
    const fresh = fakeDatabase(saved(), { autoComplete: true })
    const { factory, opened } = slowFirstRound(fresh)
    await withIndexedDb(factory, async () => {
      const backend = indexedDbBackend(factory, null, null)
      void backend.transact(seedStep)
      // 第二筆晚 200 ms 送出：第一輪逾時結束時它只剩 200 ms
      await vi.advanceTimersByTimeAsync(200)
      let second: Awaited<ReturnType<typeof backend.transact>> | undefined
      void backend.transact(statusStep({ id: 10, uid: 'seed-10' }, 'disabled', 'admin')).then((result) => (second = result))
      await vi.advanceTimersByTimeAsync(RECONNECT_LIMIT_MS)
      expect(second).toMatchObject({ ok: true })
      expect(opened()).toBe(4)
      expect(fresh.puts()).toBe(1)
    })
  })

  it('tells subscribers to re-read when a later round opens after the background reconnect reported unreadable', async () => {
    const old = fakeDatabase(saved())
    const fresh = fakeDatabase(saved(), { autoComplete: true })
    let failing = true
    const { factory } = fakeFactory(() => (failing ? 'AbortError' : fresh.db))
    await withIndexedDb(factory, async () => {
      const backend = indexedDbBackend(factory, old.db, null)
      const events: BackendEvent[] = []
      backend.subscribe((event) => events.push(event))
      old.raw.closed = true
      old.raw.onclose?.()
      await vi.advanceTimersByTimeAsync(REOPEN_TRIES * REOPEN_DELAY_MS)
      expect(events).toEqual(['unreadable'])

      failing = false
      const outcome = await backend.transact(statusStep({ id: 9, uid: 'seed-9' }, 'active', 'admin'))
      expect(outcome).toMatchObject({ ok: true })
      expect(events).toEqual(['unreadable', 'changed'])
    })
  })
})

describe('When to re-read after the reconnect opens (ke92199-sudo, PR #53 review of 2293648)', () => {
  it('tells subscribers to re-read only after the waiting save has written', async () => {
    const old = fakeDatabase(saved())
    const fresh = fakeDatabase(saved(), { autoComplete: true })
    let failing = true
    const { factory } = fakeFactory(() => (failing ? 'AbortError' : fresh.db))
    await withIndexedDb(factory, async () => {
      const backend = indexedDbBackend(factory, old.db, null)
      const writesWhenNotified: number[] = []
      backend.subscribe((event) => {
        if (event === 'changed') writesWhenNotified.push(fresh.puts())
      })
      old.raw.closed = true
      old.raw.onclose?.()
      await vi.advanceTimersByTimeAsync(REOPEN_TRIES * REOPEN_DELAY_MS)

      failing = false
      await expect(backend.transact(statusStep({ id: 9, uid: 'seed-9' }, 'active', 'admin'))).resolves.toMatchObject({ ok: true })
      expect(writesWhenNotified).toEqual([1])
    })
  })

  it('also re-reads when the closed connection was only found when a transaction started, after the save itself gave up', async () => {
    const closedAgain = fakeDatabase(undefined)
    closedAgain.raw.closed = true
    const fresh = fakeDatabase(saved(), { autoComplete: true })
    const plan = [
      { delayMs: 2500, result: closedAgain.db },
      { delayMs: 1000, result: 'AbortError' },
      { delayMs: 2900, result: fresh.db },
    ]
    let next = 0
    const { factory } = fakeFactory(() => plan[next++] ?? 'pending')
    await withIndexedDb(factory, async () => {
      const backend = indexedDbBackend(factory, null, null)
      const events: BackendEvent[] = []
      backend.subscribe((event) => events.push(event))
      let outcome: Awaited<ReturnType<typeof backend.transact>> | undefined
      void backend.transact(statusStep({ id: 9, uid: 'seed-9' }, 'active', 'admin')).then((result) => (outcome = result))
      await vi.advanceTimersByTimeAsync(RECONNECT_LIMIT_MS)
      expect(outcome).toMatchObject({ ok: false, kind: 'saveFailed' })
      expect(events).toEqual([])

      // 這筆儲存已經放棄，共用重連之後才開好：通知畫面重讀，這筆沒有寫入
      await vi.advanceTimersByTimeAsync(1000)
      expect(events).toEqual(['changed'])
      expect(fresh.puts()).toBe(0)
    })
  })
})

describe('applyChange: confirmed changes applied after a failed reload (andy81810031-glitch, PR #187 review of 542d8d8)', () => {
  const user = (patch: Partial<AdminUser>): AdminUser => ({
    id: 21,
    uid: 'api-21',
    name: '林小華',
    role: 'manager',
    department: 'sales',
    jobTitle: '',
    email: 'e002@example.com',
    phone: '',
    status: 'active',
    ...patch,
  })

  it('a later disable and an earlier job title edit applied in that order keep both results', () => {
    const disabled = applyChange([user({})], { kind: 'status', id: 21, uid: 'api-21', status: 'disabled' })
    const edited = applyChange(disabled, { kind: 'update', id: 21, uid: 'api-21', fields: { jobTitle: '資深業務專員' } })
    expect(edited).toEqual([user({ status: 'disabled', jobTitle: '資深業務專員' })])
  })

  it('an edit only changes the same person (id and uid both match)', () => {
    const other = user({ uid: 'seed-21' })
    expect(applyChange([other], { kind: 'update', id: 21, uid: 'api-21', fields: { name: '新名字' } })).toEqual([other])
  })

  it('an add replaces the person with the same id or is appended', () => {
    const added = user({ id: 30, uid: 'api-30', name: '新人' })
    expect(applyChange([user({})], { kind: 'add', user: added })).toEqual([user({}), added])
    expect(applyChange([user({}), { ...added, name: '舊' }], { kind: 'add', user: added })).toEqual([user({}), added])
  })
})
