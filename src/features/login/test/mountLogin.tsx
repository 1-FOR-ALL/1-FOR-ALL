import { act, StrictMode, type ReactNode } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { createMemoryRouter, RouterProvider, type RouteObject } from 'react-router'
import type { AuthContextValue } from '../../../auth/authContext'
import { AUTH_STORAGE_KEY, AuthProvider } from '../../../auth/AuthProvider'
import { AuthProbe } from './AuthProbe'
import { LoginServiceProvider } from '../data/LoginServiceProvider'
import { createLoginService, type LoginService } from '../data/loginService'
import { loginPublicRoutes } from '../routes'
import { memoryStorage } from './memoryStorage'
export { memoryStorage } from './memoryStorage'

/*
 * 瀏覽器環境（happy-dom）的測試工具：檔案開頭加上 `// @vitest-environment happy-dom` 再使用。
 * 以 MemoryRouter 掛 loginPublicRoutes，外層包共用外框的 AuthProvider；首頁以「HOME」、其他頁面以「OTHER」代替。
 * 經由網站實際路由（buildRootRoutes）的測試在 pages/site.dom.test.tsx。
 */

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

export interface Mounted {
  router: ReturnType<typeof createMemoryRouter>
  service: LoginService
}

let current: { root: Root; container: HTMLElement } | null = null
let auth: AuthContextValue | null = null

const captureAuth = (value: AuthContextValue) => {
  auth = value
}

/** 共用外框記錄的登入者 id（useAuth().userId） */
export function authUserId(): number | null {
  if (!auth) throw new Error('尚未掛載登入頁面')
  return auth.userId
}

export function unmountLogin() {
  current?.root.unmount()
  current?.container.remove()
  current = null
  auth = null
  document.body.innerHTML = ''
}

const loginRoutes: RouteObject[] = Object.entries(loginPublicRoutes).map(([path, route]) => ({ path, ...route }))

/**
 * 掛載登入頁面；預設建立一個使用記憶體儲存空間、token 依序為 t1、t2… 的 LoginService。
 * signedInAs：掛載前已透過共用外框登入的使用者；keepAuth：保留上一次掛載留下的登入狀態（模擬重新整理）；
 * strict：包在 StrictMode 裡（和開發模式的 src/main.tsx 一樣，初始化與 effect 會多跑一次）。
 */
export async function mountLogin(
  path: string,
  options: { service?: LoginService; state?: unknown; signedInAs?: number; keepAuth?: boolean; strict?: boolean } = {},
): Promise<Mounted> {
  unmountLogin()
  if (!options.keepAuth) localStorage.removeItem(AUTH_STORAGE_KEY)
  if (options.signedInAs !== undefined) localStorage.setItem(AUTH_STORAGE_KEY, String(options.signedInAs))
  let n = 0
  const service = options.service ?? createLoginService({ storage: memoryStorage(), createToken: () => `t${++n}` })
  const url = new URL(path, 'http://localhost')
  const router = createMemoryRouter(
    [...loginRoutes, { path: '/', element: <p data-home>HOME</p> }, { path: '*', element: <p data-other>OTHER</p> }],
    { initialEntries: [{ pathname: url.pathname, search: url.search, state: options.state }] },
  )
  const container = document.createElement('div')
  document.body.appendChild(container)
  const root = createRoot(container)
  current = { root, container }
  const app: ReactNode = (
    <AuthProvider>
      <AuthProbe onAuth={captureAuth} />
      <LoginServiceProvider service={service}>
        <RouterProvider router={router} />
      </LoginServiceProvider>
    </AuthProvider>
  )
  await act(async () => root.render(options.strict ? <StrictMode>{app}</StrictMode> : app))
  return { router, service }
}

export const path = (mounted: Mounted) => mounted.router.state.location.pathname + mounted.router.state.location.search

export const pageText = () => document.body.textContent ?? ''

export function byText(text: string, root: ParentNode = document.body): HTMLElement {
  const found = [...root.querySelectorAll<HTMLElement>('button, a, h1, h2, p, label')].find(
    (element) => element.textContent?.trim() === text,
  )
  if (!found) throw new Error(`找不到「${text}」`)
  return found
}

export function field(label: string): HTMLInputElement {
  const element = [...document.querySelectorAll('label')].find((item) => item.textContent === label)
  if (!element) throw new Error(`找不到欄位「${label}」`)
  return document.getElementById(element.htmlFor) as HTMLInputElement
}

/** 欄位下方的錯誤訊息 */
export function fieldError(label: string): string | undefined {
  return field(label).closest('div.flex-col')?.querySelector('[role="alert"]')?.textContent ?? undefined
}

export const banners = () => [...document.querySelectorAll('[data-notice]')].map((element) => element.textContent ?? '')

export const dialog = () => document.querySelector<HTMLElement>('[role="dialog"]')

export const ruleStates = () =>
  Object.fromEntries(
    [...document.querySelectorAll('[data-rule]')].map((element) => [element.getAttribute('data-rule'), element.getAttribute('data-state')]),
  )

export async function click(element: HTMLElement) {
  await act(async () => element.click())
}

export async function type(input: HTMLInputElement, value: string) {
  await act(async () => {
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!
    setter.call(input, value)
    input.dispatchEvent(new Event('input', { bubbles: true }))
  })
}

export async function submit(input: HTMLInputElement) {
  await act(async () => input.form!.requestSubmit())
}
