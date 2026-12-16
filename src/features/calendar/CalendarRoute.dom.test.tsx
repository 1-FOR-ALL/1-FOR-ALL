// @vitest-environment happy-dom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { expect, it, vi } from 'vitest'
import { CurrentUserContext } from '../../auth/currentUserContext'
import { TopBarTabsContext } from '../../components/topBar/topBarTabsContext'
import { mockUsers } from '../../mocks/users'
import { CalendarProvider } from './CalendarProvider'
import { CalendarRoute } from './CalendarRoute'

it('日檢視入口只消耗日期參數，點側欄不重掛行事曆或清除草稿', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  const container = document.createElement('div')
  document.body.append(container)
  const root = createRoot(container)
  const router = createMemoryRouter([{ path: '/calendar', element: <CalendarRoute /> }], {
    initialEntries: ['/calendar?day=2026-12-15&source=home'],
  })
  const timeline = (day: string) => container.querySelector(`[aria-label="日行程時間軸"] [aria-label="${day}"]`)
  const button = (label: string) => Array.from(container.querySelectorAll('button')).find((item) => item.textContent?.trim() === label)!

  try {
    await act(() =>
      root.render(
        <CurrentUserContext.Provider value={{ currentUser: mockUsers[0], setCurrentUserId: () => {} }}>
          <TopBarTabsContext.Provider value={{ tabs: null, setTabs: () => {} }}>
            <CalendarProvider>
              <RouterProvider router={router} />
            </CalendarProvider>
          </TopBarTabsContext.Provider>
        </CurrentUserContext.Provider>,
      ),
    )
    expect(timeline('2026-12-15')).not.toBeNull()
    expect(router.state.location.search).toBe('?source=home')
    expect(router.state.historyAction).toBe('REPLACE')

    await act(() => button('新增行程').click())
    const input = container.querySelector<HTMLInputElement>('input[name="title"]')!
    input.value = '尚未儲存的行程'
    await act(() => router.navigate('/calendar'))
    expect(container.querySelector('input[name="title"]')).toBe(input)
    expect(input.closest('[hidden]')).toBeNull()
    expect(input.value).toBe('尚未儲存的行程')
    expect(timeline('2026-12-15')).not.toBeNull()

    await act(() => router.navigate('/calendar?day=2026-02-30&source=home'))
    expect(router.state.location.search).toBe('?source=home')
    expect(input.value).toBe('尚未儲存的行程')
    expect(timeline('2026-12-15')).not.toBeNull()

    await act(() => router.navigate('/calendar?day=2026-12-21'))
    expect(router.state.location.search).toBe('')
    expect(timeline('2026-12-21')).not.toBeNull()
    expect(input.value).toBe('尚未儲存的行程')
    expect(input.closest('[hidden]')).not.toBeNull()
  } finally {
    await act(() => root.unmount())
    router.dispose()
    container.remove()
    vi.unstubAllGlobals()
  }
})
