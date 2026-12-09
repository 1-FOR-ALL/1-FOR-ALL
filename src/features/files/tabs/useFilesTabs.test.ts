import { afterEach, describe, expect, it } from 'vitest'
import { filesChildRoutes } from '../childRoutes'
import { FILES_SUBPAGE_PATTERNS } from '../routes'
import { EMPTY_TABS, activeKeyOf, parseOpenTabs, visitTab } from './openTabs'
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

describe('Unknown addresses under /files', () => {
  it('does not open a tab for an address that is not a sub-page', () => {
    for (const path of ['/files/foo', '/files/documents/abc', '/files/upload/extra']) {
      expect(activeKeyOf(path)).toBeNull()
      expect(visitTab(EMPTY_TABS, path, '')).toBe(EMPTY_TABS)
    }
    expect(visitTab(EMPTY_TABS, '/files/documents/abc/edit', '').tabs).toEqual([
      { key: '/files/documents/abc/edit', path: '/files/documents/abc/edit' },
    ])
  })

  it('drops stored tabs whose address is not a sub-page', () => {
    const stored = {
      home: '/files',
      tabs: [
        { key: '/files/foo', path: '/files/foo' },
        { key: '/files/upload', path: '/files/upload' },
      ],
    }
    expect(parseOpenTabs(JSON.stringify(stored))?.tabs).toEqual([{ key: '/files/upload', path: '/files/upload' }])
  })

  it('the sub-page list matches the mounted child routes', () => {
    expect(filesChildRoutes.filter((route) => !route.index).map((route) => route.path)).toEqual([...FILES_SUBPAGE_PATTERNS])
  })
})
