import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { LoginServiceProvider } from '../data/LoginServiceProvider'
import { createLoginService, type LoginService } from '../data/loginService'
import { loginRoutes } from '../routes'
import { memoryStorage } from './memoryStorage'
export { memoryStorage } from './memoryStorage'

/*
 * 瀏覽器環境（happy-dom）的測試工具：檔案開頭加上 `// @vitest-environment happy-dom` 再使用。
 * 以 MemoryRouter 直接掛 loginRoutes（共用外框註冊登入頁之前，正式路由還不會用到它），首頁以「HOME」代替。
 */

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

export interface Mounted {
  router: ReturnType<typeof createMemoryRouter>
  service: LoginService
}

let current: { root: Root; container: HTMLElement } | null = null

export function unmountLogin() {
  current?.root.unmount()
  current?.container.remove()
  current = null
  document.body.innerHTML = ''
}

/** 掛載登入頁面；預設建立一個使用記憶體儲存空間、token 依序為 t1、t2… 的 LoginService */
export async function mountLogin(path: string, options: { service?: LoginService; state?: unknown } = {}): Promise<Mounted> {
  unmountLogin()
  let n = 0
  const service =
    options.service ?? createLoginService({ storage: memoryStorage(), session: memoryStorage(), createToken: () => `t${++n}` })
  const url = new URL(path, 'http://localhost')
  const router = createMemoryRouter([...loginRoutes, { path: '/', element: <p data-home>HOME</p> }], {
    initialEntries: [{ pathname: url.pathname, search: url.search, state: options.state }],
  })
  const container = document.createElement('div')
  document.body.appendChild(container)
  const root = createRoot(container)
  current = { root, container }
  await act(async () =>
    root.render(
      <LoginServiceProvider service={service}>
        <RouterProvider router={router} />
      </LoginServiceProvider>,
    ),
  )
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
