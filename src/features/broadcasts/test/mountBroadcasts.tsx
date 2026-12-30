import { act, type ReactNode } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { CurrentUserContext } from '../../../auth/currentUserContext'
import { TopBarTabsContext, type TopBarTab } from '../../../components/topBar/topBarTabsContext'
import { mockUsers } from '../../../mocks/users'
import type { User } from '../../../types'
import { BroadcastBar } from '../BroadcastBar'
import { BroadcastsProvider } from '../BroadcastsProvider'
import { useBroadcasts, type BroadcastsContextValue } from '../broadcastsContext'
import { featureModule } from '../module'
import type { Broadcast } from '../types'

/*
 * 瀏覽器環境（happy-dom）的測試工具：檔案開頭加上 `// @vitest-environment happy-dom` 再使用。
 * 掛載廣播的資料層（BroadcastsProvider）、廣播列與模組路由；不經過共用版面與登入流程，登入者直接由 context 給。
 */

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

export const userOf = (id: number): User => {
  const user = mockUsers.find((item) => item.id === id)
  if (!user) throw new Error(`沒有 id 為 ${id} 的 mock 使用者`)
  return user
}

/** 測試用的廣播；時間以 base 為準往前後推（分鐘） */
export function broadcast(id: string, base: Date, overrides: Partial<Broadcast> & { startIn?: number; endIn?: number } = {}): Broadcast {
  const { startIn = -60, endIn = 60, ...rest } = overrides
  const at = (minutes: number) => new Date(base.getTime() + minutes * 60_000).toISOString()
  return {
    id,
    message: `廣播 ${id}`,
    button_text: null,
    link_url: null,
    start_at: at(startIn),
    end_at: at(endIn),
    status: 'live',
    ended_at: null,
    end_reason: null,
    created_by: 21,
    created_by_name: '林雅婷',
    created_at: at(startIn),
    updated_at: at(startIn),
    ...rest,
  }
}

export interface Mounted {
  container: HTMLElement
  /** 最近一次渲染時 useBroadcasts() 的值 */
  ctx: () => BroadcastsContextValue
  /** 模組提供給頂部列的頁籤 */
  tabs: () => TopBarTab[] | null
  router: ReturnType<typeof createMemoryRouter> | null
  setUser: (user: User) => Promise<void>
  unmount: () => void
}

let current: { root: Root; container: HTMLElement } | null = null

export function unmountBroadcasts() {
  if (!current) return
  const { root, container } = current
  current = null
  act(() => root.unmount())
  container.remove()
}

/**
 * 掛載廣播資料層。path 有值時連同模組路由（/broadcasts 底下的頁面）一起掛載；
 * 沒有時只掛資料層與廣播列，相當於使用者停在其他模組的頁面。
 */
export async function mountBroadcasts(user: User, path?: string): Promise<Mounted> {
  unmountBroadcasts()
  document.body.innerHTML = ''
  const container = document.createElement('div')
  document.body.appendChild(container)
  const root = createRoot(container)
  current = { root, container }

  let latest: BroadcastsContextValue | null = null
  let tabs: TopBarTab[] | null = null
  function Probe() {
    latest = useBroadcasts()
    return null
  }
  const topBar = {
    tabs: null,
    setTabs: (next: TopBarTab[] | null) => {
      tabs = next
    },
  }
  const route = featureModule.routes?.['/broadcasts']
  const router = path
    ? createMemoryRouter(
        [
          { path: '/broadcasts', ...route },
          { path: '*', element: <p>其他頁面</p> },
        ],
        { initialEntries: [path] },
      )
    : null
  const setCurrentUserId = () => {}
  const tree = (currentUser: User): ReactNode => (
    <CurrentUserContext.Provider value={{ currentUser, setCurrentUserId }}>
      <TopBarTabsContext.Provider value={topBar}>
        <BroadcastsProvider>
          <Probe />
          <BroadcastBar />
          {router && <RouterProvider router={router} />}
        </BroadcastsProvider>
      </TopBarTabsContext.Provider>
    </CurrentUserContext.Provider>
  )
  await act(async () => {
    root.render(tree(user))
  })
  return {
    container,
    ctx: () => {
      if (!latest) throw new Error('資料層還沒有渲染')
      return latest
    },
    tabs: () => tabs,
    router,
    setUser: async (next) => {
      await act(async () => {
        root.render(tree(next))
      })
    },
    unmount: unmountBroadcasts,
  }
}

/** 可以從外面決定何時完成的 Promise：模擬還沒回來的後端回應 */
export function deferred<T>() {
  let resolve!: (value: T) => void
  let reject!: (reason: unknown) => void
  const promise = new Promise<T>((res, rej) => {
    resolve = res
    reject = rej
  })
  return { promise, resolve, reject }
}

/** 等待已經排入的非同步工作（Promise 回呼與 React 更新）完成 */
export async function settle() {
  await act(async () => {
    await Promise.resolve()
    await Promise.resolve()
    await Promise.resolve()
  })
}

/** 畫面上的文字（包含對話框：Dialog 以 portal 掛在 body） */
export const pageText = () => document.body.textContent ?? ''

export function buttonNamed(name: string): HTMLButtonElement {
  const found = [...document.body.querySelectorAll('button')].find((button) => button.textContent?.trim() === name)
  if (!found) throw new Error(`找不到按鈕「${name}」`)
  return found
}

export async function click(element: HTMLElement) {
  await act(async () => {
    element.click()
  })
  await settle()
}

/** 在受控的輸入框輸入文字（觸發 React 的 onChange） */
export async function typeInto(element: HTMLInputElement | HTMLTextAreaElement, value: string) {
  const proto = element instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype
  const setter = Object.getOwnPropertyDescriptor(proto, 'value')?.set
  await act(async () => {
    setter?.call(element, value)
    element.dispatchEvent(new Event('input', { bubbles: true }))
  })
}
