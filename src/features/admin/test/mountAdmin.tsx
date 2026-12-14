import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { CurrentUserContext } from '../../../auth/currentUserContext'
import { mockUsers } from '../../../mocks/users'
import { featureModule } from '../module'
import { TestShell } from './TestShell'

/*
 * 瀏覽器環境（happy-dom）的測試工具：檔案開頭加上 `// @vitest-environment happy-dom` 再使用。
 * 直接掛載模組註冊的 /admin 路由（不經過共用 navItems，#45 合併前也能測），
 * 並用簡化的頂部列顯示模組透過 useTopBarTabs() 提供的頁籤。
 */

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

export interface Mounted {
  router: ReturnType<typeof createMemoryRouter>
  /** 重新掛載（保留 localStorage／sessionStorage），模擬重新整理 */
  reload: () => Promise<void>
}

let current: Root | null = null

/**
 * 以指定身分（預設 1 張雅婷，管理員）從 path 開始掛載後臺。
 * keepStorage 為 false（預設）時先清空 localStorage 與 sessionStorage。
 */
export async function mountAdmin(path: string, options: { userId?: number; keepStorage?: boolean } = {}): Promise<Mounted> {
  current?.unmount()
  document.body.innerHTML = ''
  if (!options.keepStorage) {
    localStorage.clear()
    sessionStorage.clear()
  }
  const user = mockUsers.find((item) => item.id === (options.userId ?? 1))!

  const mount = async (initial: string) => {
    const router = createMemoryRouter([{ path: '/admin', ...featureModule.routes['/admin'] }], { initialEntries: [initial] })
    const container = document.createElement('div')
    document.body.appendChild(container)
    const root = createRoot(container)
    current = root
    await act(async () =>
      root.render(
        <CurrentUserContext.Provider value={{ currentUser: user, setCurrentUserId: () => {} }}>
          <TestShell>
            <RouterProvider router={router} />
          </TestShell>
        </CurrentUserContext.Provider>,
      ),
    )
    return router
  }

  const mounted: Mounted = {
    router: await mount(path),
    reload: async () => {
      const at = mounted.router.state.location
      await act(async () => current?.unmount())
      document.body.innerHTML = ''
      mounted.router = await mount(at.pathname + at.search)
    },
  }
  return mounted
}

export const location = (mounted: Mounted) => mounted.router.state.location.pathname + mounted.router.state.location.search

/** 主要內容的純文字 */
export function mainText(): string {
  return (document.querySelector('main')?.textContent ?? '').replace(/\s+/g, ' ')
}

/** 整頁的純文字（含以 portal 掛在 body 的對話框） */
export function pageText(): string {
  return (document.body.textContent ?? '').replace(/\s+/g, ' ')
}

export const topTabs = () => [...document.querySelectorAll<HTMLButtonElement>('[data-top-tab]')]
export const tabLabels = () => topTabs().map((tab) => tab.textContent?.trim())
export const activeTabs = () =>
  topTabs()
    .filter((tab) => tab.getAttribute('aria-pressed') === 'true')
    .map((tab) => tab.textContent?.trim())
export const topTab = (label: string) => topTabs().find((tab) => tab.textContent?.trim() === label)!
export const closeButton = (label: string) => document.querySelector<HTMLButtonElement>(`[aria-label="關閉「${label}」"]`)

/** 依文字找主要內容或對話框裡的按鈕或連結（不含頂部列）；找不到就拋錯 */
export function byText(text: string): HTMLElement {
  const found = [...document.querySelectorAll<HTMLElement>('button, a')]
    .filter((element) => !element.closest('[data-top-bar]'))
    .find((element) => element.textContent?.trim() === text || element.getAttribute('aria-label') === text)
  if (!found) throw new Error(`找不到「${text}」`)
  return found
}

export function queryText(text: string): HTMLElement | undefined {
  try {
    return byText(text)
  } catch {
    return undefined
  }
}

/** 依欄位標題找輸入框 */
export function field(label: string): HTMLInputElement {
  const labelElement = [...document.querySelectorAll('label')].find((element) => element.textContent?.trim() === label)
  if (!labelElement) throw new Error(`找不到欄位「${label}」`)
  return document.getElementById(labelElement.htmlFor) as HTMLInputElement
}

/** 依 aria-label 或欄位標題找下拉按鈕 */
export function selectButton(label: string): HTMLButtonElement {
  const byAria = document.querySelector<HTMLButtonElement>(`button[aria-haspopup="listbox"][aria-label="${label}"]`)
  if (byAria) return byAria
  const span = [...document.querySelectorAll('span[id]')].find((element) => element.textContent?.trim() === label)
  const button = span && document.querySelector<HTMLButtonElement>(`button[aria-labelledby="${span.id}"]`)
  if (!button) throw new Error(`找不到下拉「${label}」`)
  return button
}

export async function choose(label: string, option: string) {
  await click(selectButton(label))
  const item = [...document.querySelectorAll<HTMLElement>('[role="option"]')].find(
    (element) => element.textContent?.replace('✓ ', '').trim() === option,
  )
  if (!item) throw new Error(`下拉「${label}」沒有「${option}」`)
  await click(item)
}

export function dialog(): HTMLElement | null {
  return document.querySelector<HTMLElement>('[role="dialog"]')
}

export function dialogButton(text: string): HTMLButtonElement {
  const found = [...(dialog()?.querySelectorAll<HTMLButtonElement>('button') ?? [])].find((button) => button.textContent?.trim() === text)
  if (!found) throw new Error(`對話框沒有「${text}」`)
  return found
}

/** 表格每一列的姓名欄文字 */
export function rowNames(): string[] {
  return [...document.querySelectorAll('tbody tr')].map((row) => row.querySelector('td')?.textContent?.trim() ?? '')
}

/** 姓名欄以 name 開頭的那一列 */
export function row(name: string): HTMLTableRowElement {
  const found = [...document.querySelectorAll<HTMLTableRowElement>('tbody tr')].find((item) =>
    item.querySelector('td')?.textContent?.trim().startsWith(name),
  )
  if (!found) throw new Error(`表格沒有「${name}」`)
  return found
}

export function toastText(): string | null {
  return document.querySelector('[role="status"]')?.textContent?.replace(/\s+/g, ' ') ?? null
}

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

export async function go(mounted: Mounted, path: string) {
  await act(async () => {
    await mounted.router.navigate(path)
  })
}
