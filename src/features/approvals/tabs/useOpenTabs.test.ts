import { afterEach, describe, expect, it } from 'vitest'
import { OPEN_TABS_STORAGE_KEY } from './openTabs'
import { createOpenTabsStore, getBrowserSessionStorage, type SessionStorageLike } from './useOpenTabs'

class MemorySession implements SessionStorageLike {
  data = new Map<string, string>()
  getItem(key: string) {
    return this.data.get(key) ?? null
  }
  setItem(key: string, value: string) {
    this.data.set(key, value)
  }
}

const tabs = {
  '/approvals': [
    { key: '/approvals/pending', path: '/approvals/pending' },
    { key: '/approvals/mine', path: '/approvals/mine' },
  ],
}

describe('Open tabs survive reload', () => {
  it('reload keeps open tabs: a new store reads what the previous one wrote', () => {
    const session = new MemorySession()
    createOpenTabsStore(session).set(tabs, '/approvals/mine')
    expect(JSON.parse(session.getItem(OPEN_TABS_STORAGE_KEY)!)).toEqual(tabs)
    expect(createOpenTabsStore(session).getSnapshot().tabs).toEqual(tabs)
  })

  it('corrupt stored tabs start empty and the key is overwritten with valid data', () => {
    const session = new MemorySession()
    session.setItem(OPEN_TABS_STORAGE_KEY, '{not json')
    const store = createOpenTabsStore(session)
    expect(store.getSnapshot().tabs).toEqual({})
    expect(JSON.parse(session.getItem(OPEN_TABS_STORAGE_KEY)!)).toEqual({})
  })

  it('a new browser tab (empty sessionStorage) starts with no stored tabs', () => {
    expect(createOpenTabsStore(new MemorySession()).getSnapshot().tabs).toEqual({})
  })

  it('works without sessionStorage', () => {
    const store = createOpenTabsStore(null)
    store.set(tabs)
    expect(store.getSnapshot().tabs).toEqual(tabs)
  })
})

describe('Blocked browser storage', () => {
  const denied = () => {
    throw new DOMException('The operation is insecure.', 'SecurityError')
  }

  afterEach(() => {
    delete (globalThis as { sessionStorage?: unknown }).sessionStorage
  })

  it('returns null instead of throwing when reading sessionStorage is denied', () => {
    Object.defineProperty(globalThis, 'sessionStorage', { configurable: true, get: denied })
    expect(getBrowserSessionStorage()).toBeNull()
  })

  it('starts with no tabs when getItem throws, and still records tabs in memory', () => {
    const store = createOpenTabsStore({ getItem: denied, setItem: denied })
    expect(store.getSnapshot().tabs).toEqual({})
    store.set(tabs)
    expect(store.getSnapshot().tabs).toEqual(tabs)
  })
})
