import { afterEach, describe, expect, it, vi } from 'vitest'
import { navItems, standalonePages } from '../config/navItems'
import { pickAllowedRoutes } from './featureModules'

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
