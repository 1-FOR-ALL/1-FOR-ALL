// @vitest-environment happy-dom
import { act, useEffect } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { NARROW_QUERY, SIDEBAR_STORAGE_KEY, useSidebarOpen } from './useSidebarOpen'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

/** 可以從測試切換寬窄的 matchMedia 替身 */
function installMatchMedia(initialNarrow: boolean) {
  let narrow = initialNarrow
  const listeners = new Set<() => void>()
  const matchMedia = vi.fn((query: string) => ({
    media: query,
    get matches() {
      return query === NARROW_QUERY && narrow
    },
    addEventListener: (_type: string, listener: () => void) => listeners.add(listener),
    removeEventListener: (_type: string, listener: () => void) => listeners.delete(listener),
  }))
  vi.stubGlobal('matchMedia', matchMedia)
  return {
    setNarrow(next: boolean) {
      narrow = next
      listeners.forEach((listener) => listener())
    },
  }
}

let root: Root | null = null
type SidebarState = ReturnType<typeof useSidebarOpen>
const probe: { current: SidebarState | null } = { current: null }
/** 最近一次畫面更新後的狀態 */
const latest: SidebarState = {
  get open() {
    return probe.current!.open
  },
  get overlay() {
    return probe.current!.overlay
  },
  expand: () => probe.current!.expand(),
  collapse: () => probe.current!.collapse(),
}

function Probe({ pathname }: { pathname: string }) {
  const state = useSidebarOpen(pathname)
  useEffect(() => {
    probe.current = state
  })
  return null
}

function render(pathname: string) {
  if (!root) {
    const container = document.createElement('div')
    document.body.append(container)
    root = createRoot(container)
  }
  act(() => root!.render(<Probe pathname={pathname} />))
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

describe('useSidebarOpen：寬螢幕（640px 以上）', () => {
  it('預設展開、不是浮動模式', () => {
    installMatchMedia(false)
    render('/')
    expect(latest.open).toBe(true)
    expect(latest.overlay).toBe(false)
  })

  it('收合與展開會寫進偏好，重新載入後沿用', () => {
    installMatchMedia(false)
    render('/')
    act(() => latest.collapse())
    expect(latest.open).toBe(false)
    expect(window.localStorage.getItem(SIDEBAR_STORAGE_KEY)).toBe('true')

    act(() => root?.unmount())
    root = null
    render('/')
    expect(latest.open).toBe(false)

    act(() => latest.expand())
    expect(latest.open).toBe(true)
    expect(window.localStorage.getItem(SIDEBAR_STORAGE_KEY)).toBe('false')
  })

  it('換頁不會改變展開狀態', () => {
    installMatchMedia(false)
    render('/')
    render('/calendar')
    expect(latest.open).toBe(true)
  })
})

describe('useSidebarOpen：窄螢幕（小於 640px）', () => {
  it('預設收合，即使偏好存的是展開', () => {
    window.localStorage.setItem(SIDEBAR_STORAGE_KEY, 'false')
    installMatchMedia(true)
    render('/')
    expect(latest.open).toBe(false)
    expect(latest.overlay).toBe(true)
  })

  it('展開與收合都不寫進偏好', () => {
    window.localStorage.setItem(SIDEBAR_STORAGE_KEY, 'false')
    installMatchMedia(true)
    render('/')
    act(() => latest.expand())
    expect(latest.open).toBe(true)
    act(() => latest.collapse())
    expect(latest.open).toBe(false)
    expect(window.localStorage.getItem(SIDEBAR_STORAGE_KEY)).toBe('false')
  })

  it('展開後換頁會自動收合', () => {
    installMatchMedia(true)
    render('/')
    act(() => latest.expand())
    expect(latest.open).toBe(true)
    render('/calendar')
    expect(latest.open).toBe(false)
  })

  it('展開後換到別頁再回到原本那一頁（例如瀏覽器上一頁）：仍是收合', () => {
    installMatchMedia(true)
    render('/calendar')
    act(() => latest.expand())
    expect(latest.open).toBe(true)
    render('/account')
    expect(latest.open).toBe(false)
    render('/calendar')
    expect(latest.open).toBe(false)
    // 重設後仍可以再展開
    act(() => latest.expand())
    expect(latest.open).toBe(true)
  })

  it('展開時按 Esc 會收合', () => {
    installMatchMedia(true)
    render('/')
    act(() => latest.expand())
    act(() => {
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
    })
    expect(latest.open).toBe(false)
  })
})

describe('useSidebarOpen：視窗寬度改變', () => {
  it('寬螢幕展開中的側欄，視窗變窄後自動收合；變寬後恢復原本的偏好', () => {
    const media = installMatchMedia(false)
    render('/')
    expect(latest.open).toBe(true)

    act(() => media.setNarrow(true))
    expect(latest.open).toBe(false)
    expect(latest.overlay).toBe(true)

    act(() => media.setNarrow(false))
    expect(latest.open).toBe(true)
    expect(latest.overlay).toBe(false)
  })

  it.each([
    ['展開', 'false', true],
    ['收合', 'true', false],
  ])('窄螢幕展開 → 拉寬 → 再縮窄：不會自己展開；寬螢幕沿用原本的偏好（%s），偏好沒有被改寫', (_name, stored, wideOpen) => {
    window.localStorage.setItem(SIDEBAR_STORAGE_KEY, stored)
    const media = installMatchMedia(true)
    render('/calendar')
    act(() => latest.expand())
    expect(latest.open).toBe(true)

    act(() => media.setNarrow(false))
    expect(latest.overlay).toBe(false)
    expect(latest.open).toBe(wideOpen)

    act(() => media.setNarrow(true))
    expect(latest.overlay).toBe(true)
    expect(latest.open).toBe(false)
    expect(window.localStorage.getItem(SIDEBAR_STORAGE_KEY)).toBe(stored)
  })

  it('窄螢幕的判斷用 px，不跟著瀏覽器的預設字級變動', () => {
    expect(NARROW_QUERY).toBe('(width < 640px)')
  })

  it('寬螢幕按 Esc 不會收合', () => {
    installMatchMedia(false)
    render('/')
    act(() => {
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
    })
    expect(latest.open).toBe(true)
  })
})
