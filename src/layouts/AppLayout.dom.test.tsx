// @vitest-environment happy-dom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { NARROW_QUERY, SIDEBAR_STORAGE_KEY } from '../components/sidebar/useSidebarOpen'
import { AppLayout } from './AppLayout'

vi.mock('../app/featureModules', () => ({ featureModules: [] }))
vi.mock('../components/DevRoleSwitcher', () => ({ DevRoleSwitcher: () => null }))
vi.mock('../components/TopBar', () => ({ TopBar: () => <button type="button">頂部列按鈕</button> }))
vi.mock('../components/sidebar/SidebarNav', () => ({
  SidebarNav: () => (
    <nav>
      <a href="#same">目前頁面</a>
    </nav>
  ),
}))
vi.mock('../components/sidebar/ProfileArea', () => ({ ProfileArea: () => null }))

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

let root: Root | null = null
let router: ReturnType<typeof createMemoryRouter>

function installMatchMedia(initialNarrow: boolean) {
  let narrow = initialNarrow
  const listeners = new Set<() => void>()
  vi.stubGlobal('matchMedia', (query: string) => ({
    media: query,
    get matches() {
      return query === NARROW_QUERY && narrow
    },
    addEventListener: (_type: string, listener: () => void) => listeners.add(listener),
    removeEventListener: (_type: string, listener: () => void) => listeners.delete(listener),
  }))
  return {
    setNarrow(next: boolean) {
      narrow = next
      listeners.forEach((listener) => listener())
    },
  }
}

function mount(narrow: boolean) {
  const media = installMatchMedia(narrow)
  router = createMemoryRouter(
    [
      {
        element: <AppLayout />,
        children: [
          { path: '/calendar', element: <button type="button">行事曆內容</button> },
          { path: '/account', element: <button type="button">帳號內容</button> },
        ],
      },
    ],
    { initialEntries: ['/calendar'] },
  )
  const container = document.createElement('div')
  document.body.append(container)
  root = createRoot(container)
  act(() => root!.render(<RouterProvider router={router} />))
  return media
}

const labelled = (label: string) => document.querySelector<HTMLButtonElement>(`button[aria-label="${label}"]`)
const expandButton = () => labelled('展開側欄')
const collapseButton = () => labelled('收合側欄')
/** 包住展開鈕、頂部列與頁面內容的背景區塊 */
const background = () =>
  [...document.querySelectorAll('button')].find((button) => button.textContent === '頂部列按鈕')!.closest('[inert], div.flex-col')!
const backgroundInert = () =>
  [...document.querySelectorAll('[inert]')].some((element) => element.contains(expandButton()) && element.querySelector('main'))

/** 用鍵盤操作展開鈕：先取得焦點再啟動 */
function expandByKeyboard() {
  act(() => expandButton()!.focus())
  expect(document.activeElement).toBe(expandButton())
  act(() => expandButton()!.click())
}

beforeEach(() => {
  window.localStorage.clear()
})

afterEach(() => {
  act(() => root?.unmount())
  root = null
  document.body.innerHTML = ''
  vi.unstubAllGlobals()
})

describe('AppLayout：窄螢幕的浮動側欄與鍵盤焦點', () => {
  it('展開後焦點移到「收合側欄」，背景（展開鈕、頂部列、頁面內容）設成 inert', () => {
    mount(true)
    expect(backgroundInert()).toBe(false)
    expandByKeyboard()
    expect(document.activeElement).toBe(collapseButton())
    expect(backgroundInert()).toBe(true)
    // 側欄本身不在 inert 的區塊裡
    expect(document.querySelector('aside')!.closest('[inert]')).toBeNull()
    expect(background().contains(document.querySelector('main'))).toBe(true)
  })

  it.each([
    ['按 Esc', () => document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))],
    ['點遮罩', () => document.querySelector<HTMLElement>('[data-sidebar-backdrop]')!.click()],
    ['按收合鈕', () => collapseButton()!.click()],
    ['點目前頁面的連結', () => document.querySelector<HTMLElement>('aside a')!.click()],
  ])('%s關閉後：焦點回到「展開側欄」，背景恢復可操作', (_name, close) => {
    mount(true)
    expandByKeyboard()
    act(() => close())
    expect(document.querySelector('aside')).toBeNull()
    expect(document.activeElement).toBe(expandButton())
    expect(backgroundInert()).toBe(false)
  })

  it('換頁後回到原本那一頁：側欄不會自己展開，背景可操作', async () => {
    mount(true)
    expandByKeyboard()
    await act(() => router.navigate('/account'))
    expect(document.querySelector('aside')).toBeNull()
    await act(() => router.navigate(-1))
    expect(router.state.location.pathname).toBe('/calendar')
    expect(document.querySelector('aside')).toBeNull()
    expect(backgroundInert()).toBe(false)
  })

  it('展開後視窗拉寬再縮窄：寬螢幕沿用偏好、背景不是 inert；縮窄後不會自己展開', () => {
    const media = mount(true)
    expandByKeyboard()
    act(() => media.setNarrow(false))
    expect(document.querySelector('aside')).not.toBeNull()
    expect(document.querySelector('[data-sidebar-backdrop]')).toBeNull()
    expect(document.querySelector('[inert]')).toBeNull()
    act(() => media.setNarrow(true))
    expect(document.querySelector('aside')).toBeNull()
    expect(document.querySelector('[inert]')).toBeNull()
    expect(window.localStorage.getItem(SIDEBAR_STORAGE_KEY)).toBeNull()
  })
})

describe('AppLayout：寬螢幕維持原本的鍵盤行為', () => {
  it('側欄展開時背景不是 inert，也不搶焦點', () => {
    mount(false)
    expect(document.querySelector('aside')).not.toBeNull()
    expect(document.querySelector('[inert]')).toBeNull()
    expect(document.activeElement).toBe(document.body)
  })

  it('收合再展開：不設 inert，焦點不會被移到「收合側欄」', () => {
    mount(false)
    act(() => collapseButton()!.click())
    expect(document.querySelector('aside')).toBeNull()
    act(() => expandButton()!.focus())
    act(() => expandButton()!.click())
    expect(document.querySelector('aside')).not.toBeNull()
    expect(document.querySelector('[inert]')).toBeNull()
    expect(document.activeElement).not.toBe(collapseButton())
  })
})
