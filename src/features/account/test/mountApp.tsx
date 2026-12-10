import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { createMemoryRouter, RouterProvider, type RouteObject } from 'react-router'
import { CurrentUserContext } from '../../../auth/currentUserContext'
import { AppLayout } from '../../../layouts/AppLayout'
import { mockUsers } from '../../../mocks/users'
import { createAccountStore, setAccountStore, type AccountStore, type StorageLike } from '../data/accountStore'
import { featureModule } from '../module'
export { memoryStorage } from './memoryStorage'
import { createAccountTabsStore, setAccountTabsStore, type SessionStorageLike } from '../tabs/useAccountTabs'
import { withModuleProviders } from './moduleProviders'

/*
 * 瀏覽器環境（happy-dom）的測試工具：檔案開頭加上 `// @vitest-environment happy-dom` 再使用。
 * 和 src/router.tsx 一樣把模組路由掛在共用版面 AppLayout 底下（共用外框支援 /account 註冊前，正式路由還不會用到它）。
 */

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

export interface Mounted {
  container: HTMLElement
  router: ReturnType<typeof createMemoryRouter>
  store: AccountStore
  setUser: (userId: number) => Promise<void>
  unmount: () => void
}

let current: { root: Root; container: HTMLElement } | null = null

export interface MountOptions {
  /** 帳號資料的儲存位置；預設為清空的 localStorage */
  storage?: StorageLike
  /** 已開頁籤的儲存位置；預設不保存（每次掛載都是新的） */
  session?: SessionStorageLike | null
}

/** 以指定身分掛載 /account 路由 */
export async function mountAccount(path: string, userId: number, options: MountOptions = {}): Promise<Mounted> {
  current?.root.unmount()
  current?.container.remove()
  document.body.innerHTML = ''
  if (!options.storage) localStorage.clear()

  const store = createAccountStore(options.storage ?? localStorage)
  setAccountStore(store)
  setAccountTabsStore(createAccountTabsStore(options.session ?? null))

  const routes: RouteObject[] = [
    { path: '/', element: <AppLayout />, children: [{ path: 'account', ...featureModule.routes['/account'] }] },
  ]
  const router = createMemoryRouter(routes, { initialEntries: [path] })
  const container = document.createElement('div')
  document.body.appendChild(container)
  const root = createRoot(container)
  current = { root, container }

  const render = (id: number) =>
    root.render(
      <CurrentUserContext.Provider value={{ currentUser: mockUsers.find((user) => user.id === id)!, setCurrentUserId: () => {} }}>
        {withModuleProviders(<RouterProvider router={router} />)}
      </CurrentUserContext.Provider>,
    )
  await act(async () => render(userId))

  return {
    container,
    router,
    store,
    setUser: (id) => act(async () => render(id)),
    unmount: () => {
      root.unmount()
      container.remove()
      current = null
    },
  }
}

/** 看得到的元素：略過保持掛載的背景頁籤（hidden） */
export function visible<T extends Element>(selector: string, root: ParentNode = document.body): T[] {
  return [...root.querySelectorAll<T>(selector)].filter((element) => element.closest('[data-tab][hidden]') === null)
}

/** 整頁看得到的純文字（含對話框，對話框以 portal 掛在 body；不含背景頁籤） */
export function pageText(): string {
  const copy = document.body.cloneNode(true) as HTMLElement
  for (const hidden of copy.querySelectorAll('[data-tab][hidden]')) hidden.remove()
  return (copy.textContent ?? '').replace(/\s+/g, ' ')
}

/** 主要內容（<main>，不含背景頁籤與側欄）的純文字 */
export function mainText(): string {
  const main = document.querySelector('main')!.cloneNode(true) as HTMLElement
  for (const hidden of main.querySelectorAll('[data-tab][hidden]')) hidden.remove()
  return (main.textContent ?? '').replace(/\s+/g, ' ')
}

/** 依文字找看得到、不在頂部列的按鈕或連結；找不到就拋錯 */
export function byText(text: string, root: ParentNode = document.body): HTMLElement {
  const candidates = visible<HTMLElement>('button, a', root).filter((element) => element.closest('[role="tablist"]') === null)
  const found = candidates.find((element) => element.textContent?.trim() === text)
  if (!found) throw new Error(`找不到「${text}」`)
  return found
}

/** 依欄位標題找看得到的輸入框 */
export function field(label: string): HTMLInputElement {
  const labelElement = visible<HTMLLabelElement>('label').find((element) => element.textContent?.trim() === label)
  if (!labelElement) throw new Error(`找不到欄位「${label}」`)
  return document.getElementById(labelElement.htmlFor) as HTMLInputElement
}

export function dialog(): HTMLElement | null {
  return document.querySelector<HTMLElement>('[role="dialog"]')
}

export const topBar = () => document.querySelector('[role="tablist"]')!
export const tabLabels = () => [...topBar().querySelectorAll('[role="tab"]')].map((tab) => tab.textContent?.trim())
export const selectTab = (label: string) =>
  click([...topBar().querySelectorAll('button')].find((button) => button.textContent?.trim() === label)!)
export const closeTabButton = (label: string) => document.querySelector<HTMLElement>(`[aria-label="關閉「${label}」"]`)!

export async function click(element: Element) {
  await act(async () => {
    ;(element as HTMLElement).click()
  })
}

/** 輸入文字並觸發 React 的 onChange */
export async function type(element: HTMLInputElement, value: string) {
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(element, value)
    element.dispatchEvent(new Event('input', { bubbles: true }))
  })
}

/** 換頁並等待畫面更新 */
export async function go(router: Mounted['router'], path: string) {
  await act(async () => {
    await router.navigate(path)
  })
}
