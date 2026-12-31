import { act, type ReactNode } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { CurrentUserContext } from '../../../auth/currentUserContext'
import { TopBarTabsContext, type TopBarTab } from '../../../components/topBar/topBarTabsContext'
import { mockUsers } from '../../../mocks/users'
import type { User } from '../../../types'
import { AnnouncementsProvider } from '../AnnouncementsProvider'
import { useAnnouncements, type AnnouncementsContextValue } from '../announcementsContext'
import { featureModule } from '../module'
import type { Announcement } from '../types'

/*
 * 瀏覽器環境（happy-dom）的測試工具：檔案開頭加上 `// @vitest-environment happy-dom` 再使用。
 * 掛載公告的資料層（AnnouncementsProvider）與模組路由；不經過共用版面與登入流程，登入者直接由 context 給。
 */

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

export const userOf = (id: number): User => {
  const user = mockUsers.find((item) => item.id === id)
  if (!user) throw new Error(`沒有 id 為 ${id} 的 mock 使用者`)
  return user
}

/** 測試用的公告（後端回傳的樣子）；時間以 base 為準往前後推（分鐘），預設是已發布的全公司公告 */
export function announcement(
  id: string,
  base: Date,
  overrides: Partial<Announcement> & { publishIn?: number; expireIn?: number } = {},
): Announcement {
  const { publishIn = -60, expireIn = 24 * 60, ...rest } = overrides
  const at = (minutes: number) => new Date(base.getTime() + minutes * 60_000).toISOString()
  return {
    id,
    title: `公告 ${id}`,
    content: `公告 ${id} 的內文`,
    scope: 'company',
    department_id: null,
    publish_at: at(publishIn),
    expire_at: at(expireIn),
    status: publishIn > 0 ? 'scheduled' : expireIn <= 0 ? 'expired' : 'published',
    // 狀態是後端判斷的（api.ts 轉出來的公告都有這個標記）
    status_from_server: true,
    is_pinned: false,
    created_by: 21,
    created_by_name: '林雅婷',
    can_manage: true,
    created_at: at(publishIn),
    updated_at: at(publishIn),
    ...rest,
  }
}

export interface Mounted {
  container: HTMLElement
  /** 最近一次渲染時 useAnnouncements() 的值 */
  ctx: () => AnnouncementsContextValue
  /** 模組提供給頂部列的頁籤 */
  tabs: () => TopBarTab[] | null
  router: ReturnType<typeof createMemoryRouter> | null
  /** 目前的路徑（含查詢字串） */
  path: () => string
  setUser: (user: User) => Promise<void>
  unmount: () => void
}

let current: { root: Root; container: HTMLElement } | null = null

export function unmountAnnouncements() {
  if (!current) return
  const { root, container } = current
  current = null
  act(() => root.unmount())
  container.remove()
}

/**
 * 掛載公告資料層。path 有值時連同模組路由（/announcements 與 /announcements/manage 底下的頁面）一起掛載；
 * 沒有時只掛資料層，相當於使用者停在其他模組的頁面。
 */
export async function mountAnnouncements(user: User, path?: string): Promise<Mounted> {
  unmountAnnouncements()
  document.body.innerHTML = ''
  const container = document.createElement('div')
  document.body.appendChild(container)
  const root = createRoot(container)
  current = { root, container }

  let latest: AnnouncementsContextValue | null = null
  let tabs: TopBarTab[] | null = null
  function Probe() {
    latest = useAnnouncements()
    return null
  }
  const topBar = {
    tabs: null,
    setTabs: (next: TopBarTab[] | null) => {
      tabs = next
    },
  }
  const routes = featureModule.routes ?? {}
  const router = path
    ? createMemoryRouter(
        [
          { path: '/announcements', ...routes['/announcements'] },
          { path: '/announcements/manage', ...routes['/announcements/manage'] },
          { path: '*', element: <p>其他頁面</p> },
        ],
        { initialEntries: [path] },
      )
    : null
  const setCurrentUserId = () => {}
  const tree = (currentUser: User): ReactNode => (
    <CurrentUserContext.Provider value={{ currentUser, setCurrentUserId }}>
      <TopBarTabsContext.Provider value={topBar}>
        <AnnouncementsProvider>
          <Probe />
          {router && <RouterProvider router={router} />}
        </AnnouncementsProvider>
      </TopBarTabsContext.Provider>
    </CurrentUserContext.Provider>
  )
  await act(async () => {
    root.render(tree(user))
  })
  await settle()
  return {
    container,
    ctx: () => {
      if (!latest) throw new Error('資料層還沒有渲染')
      return latest
    },
    tabs: () => tabs,
    router,
    path: () => (router ? router.state.location.pathname + router.state.location.search : ''),
    setUser: async (next) => {
      await act(async () => {
        root.render(tree(next))
      })
      await settle()
    },
    unmount: unmountAnnouncements,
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
    for (let turn = 0; turn < 8; turn += 1) await Promise.resolve()
  })
}

/** 畫面上的文字（包含對話框：Dialog 以 portal 掛在 body） */
export const pageText = () => document.body.textContent ?? ''

export function buttonNamed(name: string): HTMLButtonElement {
  const found = [...document.body.querySelectorAll('button')].find(
    (button) => button.textContent?.trim() === name || button.getAttribute('aria-label') === name,
  )
  if (!found) throw new Error(`找不到按鈕「${name}」`)
  return found
}

export const hasButton = (name: string) =>
  [...document.body.querySelectorAll('button')].some(
    (button) => button.textContent?.trim() === name || button.getAttribute('aria-label') === name,
  )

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

/** 在搜尋框輸入文字並按 Enter 套用 */
export async function search(text: string) {
  const input = document.body.querySelector<HTMLInputElement>('input[type="search"]')
  if (!input) throw new Error('找不到搜尋框')
  await typeInto(input, text)
  await act(async () => {
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))
  })
  await settle()
}

/** 列表上的公告卡片數（卡片是帶 h2 標題的按鈕） */
export const cardTitles = () => [...document.body.querySelectorAll('button > h2')].map((heading) => heading.textContent ?? '')

/** 歷史公告表格的資料列數 */
export const historyRows = () => document.body.querySelectorAll('button[role="row"]').length
