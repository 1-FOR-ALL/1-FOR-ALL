import { afterEach, describe, expect, it, vi } from 'vitest'
import { navItems, publicPages, standalonePages } from '../config/navItems'
import { mergeModuleRoutes, mergeNotificationTypes, pickAllowedRoutes } from './featureModules'

describe('Shared standalone page list', () => {
  it('帳號資訊是不在側欄的頁面，所有角色都能進入', () => {
    expect(standalonePages).toContainEqual({ path: '/account', label: '帳號資訊', roles: ['admin', 'manager', 'employee'] })
    expect(navItems.some((item) => item.path === '/account' || item.label === '帳號資訊')).toBe(false)
  })

  it('路徑不與 navItems 重複', () => {
    const navPaths = new Set(navItems.map((item) => item.path))
    expect(standalonePages.filter((page) => navPaths.has(page.path))).toEqual([])
  })
})

describe('Modules register standalone page routes', () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  const allowedPaths = new Set([...navItems, ...standalonePages].map((item) => item.path))

  it('保留 navItems 與 standalonePages 的路徑，略過其他路徑並警告', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const routes = {
      '/files': { element: 'files' },
      '/account': { element: 'account', children: [{ path: 'security', element: 'security' }] },
      '/unknown': { element: 'unknown' },
    }

    const picked = pickAllowedRoutes('demo', routes, allowedPaths)

    expect(Object.keys(picked)).toEqual(['/files', '/account'])
    expect(picked['/account']).toBe(routes['/account'])
    expect(warn).toHaveBeenCalledTimes(1)
    expect(warn).toHaveBeenCalledWith('[featureModules] demo 註冊了不存在於 navItems 的路徑 /unknown，已略過')
  })

  it('只註冊 standalonePages 的路徑時不警告', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    expect(Object.keys(pickAllowedRoutes('account', { '/account': { element: 'account' } }, allowedPaths))).toEqual(['/account'])
    expect(warn).not.toHaveBeenCalled()
  })
})

describe('Shared public page list', () => {
  it('列出登入、忘記密碼、重設密碼三個不需登入頁面', () => {
    expect(publicPages).toEqual([
      { path: '/login', label: '登入' },
      { path: '/forgot-password', label: '忘記密碼' },
      { path: '/reset-password', label: '重設密碼' },
    ])
  })

  it('路徑不與 navItems、standalonePages 重複', () => {
    const signedInPaths = new Set([...navItems, ...standalonePages].map((item) => item.path))
    expect(publicPages.filter((page) => signedInPaths.has(page.path))).toEqual([])
  })
})

describe('Modules register public page routes', () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  const publicPaths = new Set(publicPages.map((page) => page.path))
  const signedInPaths = new Set([...navItems, ...standalonePages].map((item) => item.path))

  it('publicRoutes 只保留 publicPages 的路徑，其他路徑警告後略過', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const routes = {
      '/login': { element: 'login', children: [{ path: 'change-password', element: 'change' }] },
      '/files': { element: 'files' },
    }

    const picked = pickAllowedRoutes('login', routes, publicPaths, 'publicPages')

    expect(Object.keys(picked)).toEqual(['/login'])
    expect(picked['/login']).toBe(routes['/login'])
    expect(warn).toHaveBeenCalledTimes(1)
    expect(warn).toHaveBeenCalledWith('[featureModules] login 註冊了不存在於 publicPages 的路徑 /files，已略過')
  })

  it('把 publicPages 的路徑寫在 routes 會以原本的 navItems 警告略過', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    expect(pickAllowedRoutes('login', { '/login': { element: 'login' } }, signedInPaths)).toEqual({})
    expect(warn).toHaveBeenCalledWith('[featureModules] login 註冊了不存在於 navItems 的路徑 /login，已略過')
  })
})

describe('Merging routes from several modules', () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('路徑不重複時全部保留，不警告', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const merged = mergeModuleRoutes([
      { name: 'files', routes: { '/files': { element: 'files' } } },
      { name: 'login', routes: { '/login': { element: 'login' } } },
    ])
    expect(Object.keys(merged)).toEqual(['/files', '/login'])
    expect(warn).not.toHaveBeenCalled()
  })

  it('兩個模組註冊同一路徑時沿用排序較後的模組，並警告路徑與兩個模組名稱', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const merged = mergeModuleRoutes([
      { name: 'account', routes: { '/forgot-password': { element: 'account' } } },
      { name: 'login', routes: { '/forgot-password': { element: 'login' }, '/login': { element: 'login' } } },
    ])
    expect(merged['/forgot-password']).toEqual({ element: 'login' })
    expect(Object.keys(merged)).toEqual(['/forgot-password', '/login'])
    expect(warn).toHaveBeenCalledTimes(1)
    expect(warn).toHaveBeenCalledWith('[featureModules] account 與 login 都註冊了路徑 /forgot-password，採用 login 的版本')
  })
})

describe('Merging notification types from several modules', () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  const display = (title: string) => () => ({ title })

  it('沒有模組註冊時是空的對照', () => {
    expect(mergeNotificationTypes([{ name: 'files' }, { name: 'login', notificationTypes: undefined }])).toEqual({})
  })

  it('type 不重複時全部保留，不警告', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const dispatched = display('派發')
    const added = display('邀請')
    const merged = mergeNotificationTypes([
      { name: 'calendar', notificationTypes: { calendar_added: added } },
      { name: 'files', notificationTypes: { file_dispatched: dispatched } },
    ])
    expect(merged).toEqual({ calendar_added: added, file_dispatched: dispatched })
    expect(warn).not.toHaveBeenCalled()
  })

  it('兩個模組註冊同一個 type 時採用排序較後的模組，並警告 type 與兩個模組名稱', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const later = display('後者')
    const merged = mergeNotificationTypes([
      { name: 'approvals', notificationTypes: { file_dispatched: display('前者') } },
      { name: 'files', notificationTypes: { file_dispatched: later } },
    ])
    expect(merged.file_dispatched).toBe(later)
    expect(warn).toHaveBeenCalledTimes(1)
    expect(warn).toHaveBeenCalledWith('[featureModules] approvals 與 files 都註冊了通知類型 file_dispatched，採用 files 的版本')
  })
})
