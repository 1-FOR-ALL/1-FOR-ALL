// @vitest-environment happy-dom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { CurrentUserContext } from '../../../auth/currentUserContext'
import { AppLayout } from '../../../layouts/AppLayout'
import { mockUsers } from '../../../mocks/users'
import { messages } from '../domain/workflow'
import { featureModule } from '../module'
import { withModuleProviders } from '../test/moduleProviders'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

/** 王小明（員工）：示範資料 demo-03 是他被退回的申請，demo-01 是他簽核中的申請 */
const EMPLOYEE_ID = 9

let root: Root
let container: HTMLElement
let router: ReturnType<typeof createMemoryRouter>

/** 和 src/router.tsx 一樣把 /approvals 路由掛在共用版面底下，以員工身分開啟指定路徑 */
async function open(path: string) {
  router = createMemoryRouter(
    [{ path: '/', element: <AppLayout />, children: [{ path: 'approvals', ...featureModule.routes['/approvals'] }] }],
    { initialEntries: [path] },
  )
  const currentUser = mockUsers.find((user) => user.id === EMPLOYEE_ID)!
  await act(async () =>
    root.render(
      <CurrentUserContext.Provider value={{ currentUser, setCurrentUserId: () => {} }}>
        {withModuleProviders(<RouterProvider router={router} />)}
      </CurrentUserContext.Provider>,
    ),
  )
  await settle()
}

/** 等待儲存與導向完成 */
async function settle() {
  for (let index = 0; index < 5; index++) await act(async () => new Promise((resolve) => setTimeout(resolve, 0)))
}

/** 看得到的元素：略過保持掛載的背景頁籤 */
function visible<T extends HTMLElement>(selector: string): T[] {
  return [...document.querySelectorAll<T>(selector)].filter((element) => !element.closest('[data-tab][hidden]'))
}

async function clickButton(text: string) {
  const button = visible<HTMLButtonElement>('button').find((element) => element.textContent?.trim() === text)
  if (!button) throw new Error(`找不到「${text}」`)
  await act(async () => button.click())
  await settle()
}

async function fill(selector: string, value: string) {
  const element = visible<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>(selector)[0]
  await act(async () => {
    Object.getOwnPropertyDescriptor(Object.getPrototypeOf(element), 'value')!.set!.call(element, value)
    element.dispatchEvent(new Event(element.tagName === 'SELECT' ? 'change' : 'input', { bubbles: true }))
  })
}

const dialogText = () => document.querySelector('[role="dialog"]')?.textContent ?? null
const path = () => router.state.location.pathname

beforeEach(() => {
  container = document.createElement('div')
  document.body.appendChild(container)
  root = createRoot(container)
})

afterEach(async () => {
  await act(async () => root.unmount())
  container.remove()
})

describe('Submitting from the edit page', () => {
  it('shows the success dialog after a draft is submitted, then opens the request', async () => {
    await open('/approvals/new')
    await fill('main select', 'purchase')
    await fill('main input[placeholder="請輸入主旨"]', '採購測試')
    await fill('main textarea', '測試內容')
    await clickButton('存草稿')
    const editPath = path()
    expect(editPath).toMatch(/^\/approvals\/requests\/.+\/edit$/)

    await clickButton('送出申請')
    expect(dialogText()).toContain('申請已送出')
    expect(path()).toBe(editPath)

    await clickButton('查看申請')
    expect(dialogText()).toBeNull()
    expect(path()).toBe(editPath.replace(/\/edit$/, ''))
  })

  it('shows the success dialog after a returned request is resubmitted, then goes home', async () => {
    await open('/approvals/requests/demo-03/edit')
    await clickButton('重新送出')
    expect(dialogText()).toContain('申請已重新送出')
    expect(path()).toBe('/approvals/requests/demo-03/edit')

    await clickButton('返回首頁')
    expect(dialogText()).toBeNull()
    expect(path()).toBe('/approvals')
  })

  it('stays on the edit page and shows the error when the description is missing', async () => {
    await open('/approvals/new')
    await fill('main select', 'purchase')
    await fill('main input[placeholder="請輸入主旨"]', '缺內容說明')
    await clickButton('存草稿')
    const editPath = path()
    expect(editPath).toMatch(/\/edit$/)

    await clickButton('送出申請')
    expect(dialogText()).toBeNull()
    expect(path()).toBe(editPath)
    expect(visible('main [role=alert]').map((element) => element.textContent)).toContain(messages.descriptionRequired)
  })

  it('still redirects to the request when the edit page of a submitted request is opened', async () => {
    await open('/approvals/requests/demo-01/edit')
    expect(dialogText()).toBeNull()
    expect(path()).toBe('/approvals/requests/demo-01')
  })
})
