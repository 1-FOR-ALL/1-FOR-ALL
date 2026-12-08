import { afterEach, describe, expect, it } from 'vitest'
import { createDemoItems } from '../domain/demoData'
import { STORAGE_KEY, createFileStore, getBrowserStorage, parseStored, type StorageLike } from './fileStore'

function memoryStorage(initial: Record<string, string> = {}): StorageLike & { data: Map<string, string>; failWrites: boolean } {
  const data = new Map(Object.entries(initial))
  const storage = {
    data,
    failWrites: false,
    getItem: (key: string) => data.get(key) ?? null,
    setItem(key: string, value: string) {
      if (storage.failWrites) throw new Error('QuotaExceededError')
      data.set(key, value)
    },
  }
  return storage
}

describe('Data persistence in the browser', () => {
  it('first load writes the demo data', () => {
    const storage = memoryStorage()
    const store = createFileStore(storage)
    expect(store.getSnapshot()).toHaveLength(createDemoItems().length)
    expect(parseStored(storage.data.get(STORAGE_KEY)!)).toHaveLength(createDemoItems().length)
  })

  it('changes survive a reload', () => {
    const storage = memoryStorage()
    const store = createFileStore(storage)
    const [first, ...rest] = store.getSnapshot()
    expect(store.commit([{ ...first, name: '改名後' }, ...rest])).toBe(true)
    const reloaded = createFileStore(storage)
    expect(reloaded.getSnapshot()[0].name).toBe('改名後')
  })

  it('corrupted storage falls back to the demo data and is overwritten', () => {
    const storage = memoryStorage({ [STORAGE_KEY]: 'not json' })
    const store = createFileStore(storage)
    expect(store.getSnapshot()).toHaveLength(createDemoItems().length)
    expect(parseStored(storage.data.get(STORAGE_KEY)!)).not.toBeNull()
  })

  it('a stored value of another version is replaced', () => {
    const storage = memoryStorage({ [STORAGE_KEY]: JSON.stringify({ version: 2, items: [] }) })
    expect(createFileStore(storage).getSnapshot().length).toBeGreaterThan(0)
  })

  it('a failed write is not applied and reports false', () => {
    const storage = memoryStorage()
    const store = createFileStore(storage)
    const before = store.getSnapshot()
    storage.failWrites = true
    expect(store.commit([])).toBe(false)
    expect(store.getSnapshot()).toBe(before)
  })

  it('notifies subscribers on commit', () => {
    const store = createFileStore(memoryStorage())
    let calls = 0
    store.subscribe(() => calls++)
    store.commit([...store.getSnapshot()])
    expect(calls).toBe(1)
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

  it('works in memory with the demo data when there is no storage', () => {
    const store = createFileStore(null)
    expect(store.getSnapshot()).toHaveLength(createDemoItems().length)
    expect(store.commit(store.getSnapshot().slice(1))).toBe(true)
    expect(store.getSnapshot()).toHaveLength(createDemoItems().length - 1)
  })

  it('falls back to the demo data when getItem throws', () => {
    const storage = memoryStorage()
    storage.getItem = () => {
      throw new DOMException('The operation is insecure.', 'SecurityError')
    }
    expect(createFileStore(storage).getSnapshot()).toHaveLength(createDemoItems().length)
  })
})
