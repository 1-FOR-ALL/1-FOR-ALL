import { afterEach, describe, expect, it, vi } from 'vitest'
import { createDemoItems } from '../domain/demoData'
import type { FileItem } from '../domain/types'
import {
  STORAGE_KEY,
  createFileStore,
  createMemoryItemsBackend,
  getBrowserStorage,
  parseStored,
  syncAcrossTabs,
  type StorageLike,
} from './fileStore'

function memoryStorage(initial: Record<string, string> = {}): StorageLike & { data: Map<string, string> } {
  const data = new Map(Object.entries(initial))
  return { data, getItem: (key: string) => data.get(key) ?? null, setItem: (key: string, value: string) => void data.set(key, value) }
}

const demoCount = createDemoItems().length
const append = (item: FileItem) => (current: readonly FileItem[]) => ({ next: [...current, item], result: item.id })

describe('Data persistence in the browser', () => {
  it('first load writes the demo data to IndexedDB and the localStorage copy', async () => {
    const storage = memoryStorage()
    const backend = createMemoryItemsBackend()
    const store = createFileStore(storage, backend)
    await store.ready
    expect(store.getSnapshot()).toHaveLength(demoCount)
    expect(parseStored(storage.data.get(STORAGE_KEY)!)).toHaveLength(demoCount)
    const reopened = createFileStore(null, backend)
    await reopened.ready
    expect(reopened.getSnapshot()).toHaveLength(demoCount)
  })

  it('changes survive a reload', async () => {
    const backend = createMemoryItemsBackend()
    const store = createFileStore(memoryStorage(), backend)
    const [first, ...rest] = store.getSnapshot()
    expect(await store.commit([{ ...first, name: '改名後' }, ...rest])).toBe(true)
    const reloaded = createFileStore(memoryStorage(), backend)
    await reloaded.ready
    expect(reloaded.getSnapshot()[0].name).toBe('改名後')
  })

  it('data saved by an earlier version in localStorage moves into IndexedDB', async () => {
    const saved = createDemoItems().slice(0, 3)
    const storage = memoryStorage({ [STORAGE_KEY]: JSON.stringify({ version: 1, items: saved }) })
    const backend = createMemoryItemsBackend()
    const store = createFileStore(storage, backend)
    expect(store.getSnapshot()).toHaveLength(3)
    await store.ready
    const reopened = createFileStore(null, backend)
    await reopened.ready
    expect(reopened.getSnapshot().map((item) => item.id)).toEqual(saved.map((item) => item.id))
  })

  it('IndexedDB wins over a stale localStorage copy', async () => {
    const backend = createMemoryItemsBackend(createDemoItems().slice(0, 2))
    const storage = memoryStorage({ [STORAGE_KEY]: JSON.stringify({ version: 1, items: createDemoItems().slice(0, 5) }) })
    const store = createFileStore(storage, backend)
    await store.ready
    expect(store.getSnapshot()).toHaveLength(2)
    expect(parseStored(storage.data.get(STORAGE_KEY)!)).toHaveLength(2)
  })

  // spectra-scenario: file-browsing / Corrupted storage
  it('a corrupted copy is replaced by valid demo data', async () => {
    const storage = memoryStorage({ [STORAGE_KEY]: 'not json' })
    const store = createFileStore(storage, createMemoryItemsBackend())
    await store.ready
    expect(store.getSnapshot()).toHaveLength(demoCount)
    expect(() => JSON.parse(storage.getItem(STORAGE_KEY) ?? '')).not.toThrow()
  })

  it('a corrupted copy or one of another version falls back to the demo data', () => {
    expect(createFileStore(memoryStorage({ [STORAGE_KEY]: 'not json' }), createMemoryItemsBackend()).getSnapshot()).toHaveLength(demoCount)
    const otherVersion = memoryStorage({ [STORAGE_KEY]: JSON.stringify({ version: 2, items: [] }) })
    expect(createFileStore(otherVersion, createMemoryItemsBackend()).getSnapshot()).toHaveLength(demoCount)
  })

  it('a failed write is not applied and reports saved: false', async () => {
    const backend = createMemoryItemsBackend()
    const store = createFileStore(memoryStorage(), backend)
    await store.ready
    const before = store.getSnapshot()
    backend.failWrites = true
    expect(await store.transact(() => ({ next: [], result: undefined }))).toEqual({ saved: false })
    expect(store.getSnapshot()).toBe(before)
  })

  it('notifies subscribers when a change is saved', async () => {
    const store = createFileStore(memoryStorage(), createMemoryItemsBackend())
    await store.ready
    let calls = 0
    store.subscribe(() => calls++)
    await store.transact(append({ ...store.getSnapshot()[0], id: 'new' }))
    expect(calls).toBe(1)
  })
})

describe('Writes from several browser tabs', () => {
  // 兩個分頁同時儲存：兩邊的交易都在讀到對方的寫入前開始。IndexedDB 讓交易排隊，後一筆讀到的是前一筆寫完的清單
  it('two tabs saving at the same time both keep their file', async () => {
    const backend = createMemoryItemsBackend()
    const tabA = createFileStore(memoryStorage(), backend)
    const tabB = createFileStore(memoryStorage(), backend)
    const base = tabA.getSnapshot()[0]
    const [a, b] = await Promise.all([
      tabA.transact(append({ ...base, id: 'from-a', name: 'A 分頁的文件' })),
      tabB.transact(append({ ...base, id: 'from-b', name: 'B 分頁的文件' })),
    ])
    expect(a.saved && b.saved).toBe(true)

    const reopened = createFileStore(null, backend)
    await reopened.ready
    const ids = reopened.getSnapshot().map((item) => item.id)
    expect(ids).toContain('from-a')
    expect(ids).toContain('from-b')
  })

  it('a tab that saves second sees the first tab’s file in its own list', async () => {
    const backend = createMemoryItemsBackend()
    const tabA = createFileStore(memoryStorage(), backend)
    const tabB = createFileStore(memoryStorage(), backend)
    const base = tabA.getSnapshot()[0]
    await Promise.all([tabA.transact(append({ ...base, id: 'from-a' })), tabB.transact(append({ ...base, id: 'from-b' }))])
    expect(tabB.getSnapshot().some((item) => item.id === 'from-a')).toBe(true)
  })
})

describe('Blocked browser storage', () => {
  afterEach(() => {
    delete (globalThis as { localStorage?: unknown }).localStorage
  })

  it('returns null instead of throwing when reading localStorage is denied', () => {
    Object.defineProperty(globalThis, 'localStorage', {
      configurable: true,
      get() {
        throw new DOMException('The operation is insecure.', 'SecurityError')
      },
    })
    expect(getBrowserStorage()).toBeNull()
  })

  it('works with the demo data when there is no localStorage', async () => {
    const store = createFileStore(null, createMemoryItemsBackend())
    expect(store.getSnapshot()).toHaveLength(demoCount)
    await store.transact((current) => ({ next: current.slice(1), result: undefined }))
    expect(store.getSnapshot()).toHaveLength(demoCount - 1)
  })

  it('falls back to the demo data when getItem throws', () => {
    const storage = memoryStorage()
    storage.getItem = () => {
      throw new DOMException('The operation is insecure.', 'SecurityError')
    }
    expect(createFileStore(storage, createMemoryItemsBackend()).getSnapshot()).toHaveLength(demoCount)
  })
})

describe('Telling other tabs about a save', () => {
  const noWindow = { addEventListener() {}, removeEventListener() {} }

  // andy 的情境：localStorage 額度用完，副本寫不進去，也就沒有 storage 事件；已開啟的收件頁面仍要更新
  it('an open tab picks up the save through BroadcastChannel even when localStorage is full', async () => {
    const full = memoryStorage()
    full.setItem = () => {
      throw new DOMException('The quota has been exceeded.', 'QuotaExceededError')
    }
    const name = 'eip-files-test-' + Math.random()
    const senderChannel = new BroadcastChannel(name)
    const receiverChannel = new BroadcastChannel(name)
    const backend = createMemoryItemsBackend()
    const sender = createFileStore(full, backend, () => senderChannel.postMessage('saved'))
    const receiver = createFileStore(full, backend)
    const stop = syncAcrossTabs(receiver, noWindow, receiverChannel)
    await Promise.all([sender.ready, receiver.ready])
    try {
      const result = await sender.transact(append({ ...sender.getSnapshot()[0], id: 'dispatched', name: '派發給你的檔案' }))
      expect(result.saved).toBe(true)
      await vi.waitFor(() => expect(receiver.getSnapshot().some((item) => item.id === 'dispatched')).toBe(true))
    } finally {
      stop()
      senderChannel.close()
      receiverChannel.close()
    }
  })

  it('announces only saves that were written', async () => {
    const backend = createMemoryItemsBackend()
    const onSaved = vi.fn()
    const store = createFileStore(memoryStorage(), backend, onSaved)
    await store.ready
    await store.transact(() => ({ next: null, result: undefined }))
    expect(onSaved).not.toHaveBeenCalled()
    backend.failWrites = true
    await store.transact(append({ ...store.getSnapshot()[0], id: 'not-saved' }))
    expect(onSaved).not.toHaveBeenCalled()
    backend.failWrites = false
    await store.transact(append({ ...store.getSnapshot()[0], id: 'saved' }))
    expect(onSaved).toHaveBeenCalledTimes(1)
  })
})
