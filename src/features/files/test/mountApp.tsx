import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { createMemoryRouter, RouterProvider, type RouteObject } from 'react-router'
import { CurrentUserContext } from '../../../auth/currentUserContext'
import { AppLayout } from '../../../layouts/AppLayout'
import { mockUsers } from '../../../mocks/users'
import { featureModule } from '../module'
import { createFilesTabsStore, setFilesTabsStore } from '../tabs/useFilesTabs'
import { createMemoryBackend, setBlobBackend } from '../store/blobStore'
import { createFileStore, createMemoryItemsBackend, setFileStore, type FileStore } from '../store/fileStore'
import { withModuleProviders } from './moduleProviders'

/*
 * 瀏覽器環境（happy-dom）的測試工具：檔案開頭加上 `// @vitest-environment happy-dom` 再使用。
 * 和 src/router.tsx 一樣把模組路由掛在共用版面 AppLayout 底下。
 */

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

export interface Mounted {
  container: HTMLElement
  router: ReturnType<typeof createMemoryRouter>
  store: FileStore
  /** 檔案清單的持久層（代表 IndexedDB）；failWrites 設為 true 可模擬儲存失敗 */
  items: ReturnType<typeof createMemoryItemsBackend>
  blobs: ReturnType<typeof createMemoryBackend>
  setUser: (userId: number) => Promise<void>
  unmount: () => void
}

let current: { root: Root; container: HTMLElement } | null = null

/** 換一份全新的示範資料與記憶體 blob 儲存，再以指定身分掛載 /files 路由 */
export async function mountFiles(path: string, userId: number, options: { failBlobKeys?: Set<string> } = {}): Promise<Mounted> {
  current?.root.unmount()
  current?.container.remove()
  localStorage.clear()
  document.body.innerHTML = ''

  const items = createMemoryItemsBackend()
  const store = createFileStore(localStorage, items)
  await store.ready
  setFilesTabsStore(createFilesTabsStore(null))
  setFileStore(store)
  const blobs = createMemoryBackend(options.failBlobKeys)
  setBlobBackend(blobs)

  const routes: RouteObject[] = [{ path: '/', element: <AppLayout />, children: [{ path: 'files', ...featureModule.routes['/files'] }] }]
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
    items,
    blobs,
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

/** 依文字找看得到的可點擊元素（button、a、[role=menuitem]、[role=tab]）；找不到就拋錯 */
export function byText(text: string, root: ParentNode = document.body): HTMLElement {
  const candidates = visible<HTMLElement>('button, a, [role="menuitem"], [role="tab"], [role="option"]', root)
  const found = candidates.find((element) => element.textContent?.trim() === text)
  if (!found) throw new Error(`找不到「${text}」`)
  return found
}

export function byLabel<T extends HTMLElement = HTMLElement>(label: string): T {
  const found = visible<T>(`[aria-label="${label}"]`)[0]
  if (!found) throw new Error(`找不到 aria-label「${label}」`)
  return found
}

export function dialog(): HTMLElement | null {
  return document.querySelector<HTMLElement>('[role="dialog"]')
}

export async function click(element: Element) {
  await act(async () => {
    ;(element as HTMLElement).click()
  })
}

export async function press(element: Element, key: string) {
  await act(async () => {
    element.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }))
  })
}

/** 輸入文字並觸發 React 的 onChange */
export async function type(element: HTMLInputElement | HTMLTextAreaElement, value: string) {
  await act(async () => {
    const prototype = element instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype
    Object.getOwnPropertyDescriptor(prototype, 'value')!.set!.call(element, value)
    element.dispatchEvent(new Event('input', { bubbles: true }))
  })
}

/** 等待非同步工作（IndexedDB、Blob 讀取）完成 */
export async function settle(times = 5) {
  for (let index = 0; index < times; index++) {
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0))
    })
  }
}
