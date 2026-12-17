// @vitest-environment happy-dom
import { act, useEffect, useState, type ReactNode } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { createMemoryRouter, Outlet, RouterProvider } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { AUTH_STORAGE_KEY, AuthProvider } from '../auth/AuthProvider'
import { DevRoleSwitcher } from '../components/DevRoleSwitcher'
import { navItems, publicPages, standalonePages } from '../config/navItems'
import { buildRootRoutes } from './appRoutes'

/*
 * 用真正的 ModuleProviders 與 PendingCountsProvider（不替換 Providers），
 * 只把模組清單換成一個測試模組：它的 Provider 計算掛載次數、保存記憶體中的狀態，usePendingCount 是 spy。
 */

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const probe = vi.hoisted(() => ({ mounts: 0, usePendingCount: vi.fn(() => ({ '/files': 0 })) }))

vi.mock('./featureModules', async (importOriginal) => {
  const actual = await importOriginal<typeof import('./featureModules')>()
  function ProbeProvider({ children }: { children: ReactNode }) {
    const [clicks, setClicks] = useState(0)
    useEffect(() => {
      probe.mounts += 1
    }, [])
    return (
      <div data-probe-provider>
        <button onClick={() => setClicks((value) => value + 1)}>模組狀態 {clicks}</button>
        {children}
      </div>
    )
  }
  return {
    ...actual,
    featureModules: [
      { name: 'probe', routes: { '/files': { element: null } }, Provider: ProbeProvider, usePendingCount: probe.usePendingCount },
    ],
  }
})

let root: Root | null = null

function TestLayout() {
  return (
    <div>
      <nav>側欄</nav>
      <DevRoleSwitcher />
      <Outlet />
    </div>
  )
}

async function mount(path: string, userId?: number) {
  localStorage.clear()
  if (userId) localStorage.setItem(AUTH_STORAGE_KEY, String(userId))
  const routes = buildRootRoutes({ navItems, standalonePages, publicPages, moduleRoutes: {}, modulePublicRoutes: {}, Layout: TestLayout })
  const router = createMemoryRouter(routes, { initialEntries: [path] })
  const container = document.createElement('div')
  document.body.appendChild(container)
  root = createRoot(container)
  await act(async () =>
    root!.render(
      <AuthProvider>
        <RouterProvider router={router} />
      </AuthProvider>,
    ),
  )
  return router
}

const text = () => (document.body.textContent ?? '').replace(/\s+/g, ' ')

beforeEach(() => {
  probe.mounts = 0
  probe.usePendingCount.mockClear()
})

afterEach(() => {
  act(() => root?.unmount())
  root = null
  document.body.innerHTML = ''
})

describe('Module providers wrap only pages that require sign-in', () => {
  it('未登入在 /login：沒有掛模組 Provider，也沒有呼叫 usePendingCount', async () => {
    const router = await mount('/login')
    expect(router.state.location.pathname).toBe('/login')
    expect(document.querySelector('[data-probe-provider]')).toBeNull()
    expect(probe.mounts).toBe(0)
    expect(probe.usePendingCount).not.toHaveBeenCalled()
  })

  it('已登入的頁面：掛上模組 Provider 並呼叫 usePendingCount', async () => {
    await mount('/files', 3)
    expect(document.querySelector('[data-probe-provider]')).not.toBeNull()
    expect(probe.usePendingCount).toHaveBeenCalled()
  })

  it('用開發用角色切換器換人：模組 Provider 不重建，記憶體中的狀態保留', async () => {
    await mount('/files', 1)
    const counter = [...document.querySelectorAll('button')].find((button) => button.textContent?.startsWith('模組狀態'))!
    await act(async () => counter.click())
    expect(text()).toContain('模組狀態 1')

    const select = document.querySelector('select')!
    await act(async () => {
      select.value = '3'
      select.dispatchEvent(new Event('change', { bubbles: true }))
    })

    expect(select.value).toBe('3')
    expect(localStorage.getItem(AUTH_STORAGE_KEY)).toBe('3')
    expect(text()).toContain('模組狀態 1')
    expect(probe.mounts).toBe(1)
  })
})
