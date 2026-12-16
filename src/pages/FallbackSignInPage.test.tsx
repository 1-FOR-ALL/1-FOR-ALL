// @vitest-environment happy-dom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { AUTH_STORAGE_KEY, AuthProvider } from '../auth/AuthProvider'
import { markSignedOut, clearSignOutWindowName, forgetSignOutInPage } from '../auth/signOutMarker'
import { FallbackSignInPage } from './FallbackSignInPage'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const NOTICE = '此分頁已登出，其他分頁可能仍保持登入。'
let root: Root | null = null

async function mountSignInPage() {
  const router = createMemoryRouter([{ path: '/login', element: <FallbackSignInPage /> }], { initialEntries: ['/login'] })
  const container = document.createElement('div')
  document.body.appendChild(container)
  root = createRoot(container)
  await act(async () =>
    root!.render(
      <AuthProvider>
        <RouterProvider router={router} />
      </AuthProvider>,
    ),
  )
  return container
}

beforeEach(() => {
  sessionStorage.clear()
  localStorage.clear()
  forgetSignOutInPage()
  clearSignOutWindowName()
})

afterEach(() => {
  act(() => root?.unmount())
  root = null
  document.body.innerHTML = ''
  vi.restoreAllMocks()
})

describe('Fallback sign-in page warns when other tabs may still be signed in', () => {
  it('這個分頁已登出、共用登入紀錄仍是舊帳號時顯示提示', async () => {
    // 登出時刪除與改寫都被拒絕，重新整理後的狀態：分頁有登出標記，存檔仍是 9
    localStorage.setItem(AUTH_STORAGE_KEY, '9')
    markSignedOut()
    const page = await mountSignInPage()
    expect(page.querySelector('[role="status"]')?.textContent).toBe(NOTICE)
  })

  it('一般未登入時不顯示提示', async () => {
    const page = await mountSignInPage()
    expect(page.textContent).not.toContain(NOTICE)
  })
})
