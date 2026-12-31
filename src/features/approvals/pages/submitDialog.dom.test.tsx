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
import { getApprovalStore } from '../store/approvalStore'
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

/** 包含背景頁籤：已關閉的對話框不可留在保持掛載的頁籤裡 */
const dialogText = () => document.querySelector('[role="dialog"]')?.textContent ?? null
const path = () => router.state.location.pathname
/** 保持掛載的頁籤（含模組首頁） */
const tabKeys = () => [...document.querySelectorAll('[data-tab]')].map((element) => element.getAttribute('data-tab'))

/** 像點頂部列頁籤一樣換到指定路徑 */
async function goTo(to: string) {
  await act(async () => router.navigate(to))
  await settle()
}

/** 建立申請頁直接送出（不先存草稿） */
async function submitNewRequest(subject: string) {
  await open('/approvals/new')
  await fill('main select', 'purchase')
  await fill('main input[placeholder="請輸入主旨"]', subject)
  await fill('main textarea', '測試內容')
  await clickButton('送出申請')
  expect(dialogText()).toContain('申請已送出')
}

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
    // 回歸：修改頁曾留在背景頁籤，重新點開又出現已關閉的對話框
    expect(tabKeys()).not.toContain('/approvals/requests/demo-03')

    // 主管再次退回後重新開啟：顯示目前的退回狀態，而不是舊的「申請已重新送出」
    const store = getApprovalStore()
    const resubmitted = store.getSnapshot().find((request) => request.id === 'demo-03')!
    const approverId = resubmitted.stages[resubmitted.currentStageIndex!].approverId
    const returned = await act(async () =>
      store.dispatch('demo-03', { type: 'return', comment: '請再補充', notifyApplicant: true }, approverId),
    )
    expect(returned.ok).toBe(true)
    await goTo('/approvals/requests/demo-03/edit')
    expect(dialogText()).toBeNull()
    expect(visible('button').some((element) => element.textContent?.trim() === '重新送出')).toBe(true)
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

  // 回歸：建立申請頁送出後留在背景頁籤，重新點開「建立申請」又出現已關閉的對話框
  it('closes the new-request tab when going home from the success dialog', async () => {
    await submitNewRequest('返回首頁測試')

    await clickButton('返回首頁')
    expect(path()).toBe('/approvals')
    expect(tabKeys()).not.toContain('/approvals/new')

    await goTo('/approvals/new')
    expect(dialogText()).toBeNull()
    expect(visible<HTMLInputElement>('main input[placeholder="請輸入主旨"]')[0].value).toBe('')
  })

  it('replaces the new-request tab with the request when viewing it from the success dialog', async () => {
    await submitNewRequest('查看申請測試')

    await clickButton('查看申請')
    const requestPath = path()
    expect(requestPath).toMatch(/^\/approvals\/requests\/[^/]+$/)
    expect(tabKeys()).toContain(requestPath)
    expect(tabKeys()).not.toContain('/approvals/new')

    await goTo('/approvals/new')
    expect(dialogText()).toBeNull()
  })

  it('still redirects to the request when the edit page of a submitted request is opened', async () => {
    await open('/approvals/requests/demo-01/edit')
    expect(dialogText()).toBeNull()
    expect(path()).toBe('/approvals/requests/demo-01')
  })
})

describe('Request fields and validation on the form', () => {
  // spectra-scenario: approval-workflow / Field limits / limit boundaries
  it('a 101-character subject blocks submit and shows 主旨最多 100 字 under the subject', async () => {
    await open('/approvals/new')
    await fill('main select', 'purchase')
    await fill('main input[placeholder="請輸入主旨"]', '字'.repeat(101))
    await fill('main textarea', '測試內容')
    await clickButton('送出申請')
    expect(dialogText()).toBeNull()
    expect(path()).toBe('/approvals/new')
    expect(visible('main [role="alert"]').map((element) => element.textContent)).toContain('主旨最多 100 字')
  })
})
