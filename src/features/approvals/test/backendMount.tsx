import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { beforeAll, vi } from 'vitest'
import type { User } from '../../../types'

/**
 * 後端模式的頁面測試：每個案例重新載入模組（後端模式的單例重新建立）、清掉已開頁籤，
 * 以指定的登入者開啟 /approvals 底下的網址。後端的回應由 respond 決定。
 */

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

/**
 * 第一次載入整個外框（AppLayout 與所有模組）要轉譯很多檔案，測試並行時可能超過單一案例的 5 秒上限。
 * 每個測試檔先載入一次（之後的 vi.resetModules 重新執行時已有轉譯快取），這一步另給較長的時間。
 */
beforeAll(async () => {
  await Promise.all([
    import('react-router'),
    import('../../../layouts/AppLayout'),
    import('../module'),
    import('./moduleProviders'),
    import('../../../auth/apiSession'),
    import('../../../auth/currentUserContext'),
  ])
}, 60_000)

export const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status })
export const ok = (data: unknown) => json(200, { message: 'ok', data })

export interface BackendPage {
  fetchMock: ReturnType<typeof vi.fn<typeof fetch>>
  /** 回應 /api/approvals、/api/directory 的請求；其他模組的請求一律回空清單 */
  respond: (url: string, init: RequestInit | undefined) => Promise<Response>
  /** path 可帶 history state（例如送出途中失敗時換到修改頁帶的提示） */
  open(path: string | { pathname: string; state: unknown }, user: User): Promise<void>
  settle(): Promise<void>
  /** 目前顯示的頁籤（略過保持掛載的背景頁籤） */
  visible(): HTMLElement
  clickButton(text: string): Promise<void>
  fill(selector: string, value: string): Promise<void>
  cleanup(): Promise<void>
  /** 在同一個 router 換頁（例如離開簽核模組，讓表單卸載） */
  navigate(path: string): Promise<void>
  path(): string
  /** 目前網址的 history state */
  locationState(): unknown
}

export function setupBackendPage(): BackendPage {
  vi.resetModules()
  vi.stubEnv('VITE_API_BASE_URL', 'https://api.test')
  const fetchMock = vi.fn<typeof fetch>()
  vi.stubGlobal('fetch', fetchMock)
  localStorage.clear()
  // 已開的頁籤記在 sessionStorage，上一個案例開過的頁籤不能留到這個案例
  sessionStorage.clear()
  const container = document.createElement('div')
  document.body.appendChild(container)
  const root: Root = createRoot(container)
  let router: { state: { location: { pathname: string; state: unknown } }; navigate(path: string): Promise<void> } | null = null

  const page: BackendPage = {
    fetchMock,
    respond: async () => ok([]),
    async open(path, user) {
      fetchMock.mockImplementation(async (input, init) => {
        const url = String(input)
        if (url.includes('/api/approvals') || url.includes('/api/directory')) return page.respond(url, init)
        return ok([])
      })
      const { writeApiSession } = await import('../../../auth/apiSession')
      writeApiSession({ token: 'tok', expiresAt: Date.now() + 60_000, user })
      const { createMemoryRouter, RouterProvider } = await import('react-router')
      const { CurrentUserContext } = await import('../../../auth/currentUserContext')
      const { AppLayout } = await import('../../../layouts/AppLayout')
      const { featureModule } = await import('../module')
      const { withModuleProviders } = await import('./moduleProviders')
      const memoryRouter = createMemoryRouter(
        [{ path: '/', element: <AppLayout />, children: [{ path: 'approvals', ...featureModule.routes['/approvals'] }] }],
        { initialEntries: [path] },
      )
      router = memoryRouter
      await act(async () =>
        root.render(
          <CurrentUserContext.Provider value={{ currentUser: user, setCurrentUserId: () => {} }}>
            {withModuleProviders(<RouterProvider router={memoryRouter} />)}
          </CurrentUserContext.Provider>,
        ),
      )
      await page.settle()
    },
    async settle() {
      for (let index = 0; index < 8; index++) await act(async () => new Promise((resolve) => setTimeout(resolve, 0)))
    },
    visible() {
      const main = container.querySelector('main')!
      return [...main.querySelectorAll<HTMLElement>('[data-tab]')].find((tab) => !tab.hidden) ?? main
    },
    async clickButton(text) {
      const scope = document.querySelector<HTMLElement>('[role="dialog"]') ?? page.visible()
      const button = [...scope.querySelectorAll('button')].find((element) => element.textContent?.trim() === text)
      if (!button) throw new Error(`找不到「${text}」`)
      await act(async () => button.click())
      await page.settle()
    },
    async fill(selector, value) {
      const scope = document.querySelector<HTMLElement>('[role="dialog"]') ?? page.visible()
      const element = scope.querySelector<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>(selector)
      if (!element) throw new Error(`找不到 ${selector}`)
      await act(async () => {
        Object.getOwnPropertyDescriptor(Object.getPrototypeOf(element), 'value')!.set!.call(element, value)
        element.dispatchEvent(new Event(element.tagName === 'SELECT' ? 'change' : 'input', { bubbles: true }))
      })
      await page.settle()
    },
    async cleanup() {
      await act(async () => root.unmount())
      container.remove()
      vi.unstubAllEnvs()
      vi.unstubAllGlobals()
    },
    async navigate(path) {
      await act(async () => router!.navigate(path))
      await page.settle()
    },
    path: () => router?.state.location.pathname ?? '',
    locationState: () => router?.state.location.state,
  }
  return page
}
