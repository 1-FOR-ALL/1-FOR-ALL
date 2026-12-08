import { afterEach, describe, expect, it } from 'vitest'
import { EMPTY_TABS, visitTab } from './openTabs'
import { createFilesTabsStore, getBrowserSessionStorage } from './useFilesTabs'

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
    const store = createFilesTabsStore({ getItem: denied, setItem: denied })
    expect(store.getSnapshot().state).toEqual(EMPTY_TABS)
    const next = visitTab(EMPTY_TABS, '/files/upload', '')
    store.set(next, null)
    expect(store.getSnapshot().state).toBe(next)
  })
})
