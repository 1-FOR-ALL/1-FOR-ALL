// @vitest-environment happy-dom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { Sidebar } from './Sidebar'

vi.mock('./SidebarNav', () => ({
  SidebarNav: () => (
    <nav>
      <a href="#calendar" data-testid="nav-link">
        <span data-testid="nav-link-label">行事曆</span>
      </a>
    </nav>
  ),
}))
vi.mock('./ProfileArea', () => ({ ProfileArea: () => <div data-testid="profile">個人區</div> }))

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

let root: Root | null = null
let container: HTMLElement

function render(overlay: boolean) {
  const onCollapse = vi.fn()
  container = document.createElement('div')
  document.body.append(container)
  root = createRoot(container)
  act(() => root!.render(<Sidebar onCollapse={onCollapse} overlay={overlay} />))
  return onCollapse
}

const click = (selector: string) => act(() => container.querySelector<HTMLElement>(selector)!.click())

afterEach(() => {
  act(() => root?.unmount())
  root = null
  document.body.innerHTML = ''
})

describe('Sidebar：浮動模式（窄螢幕）', () => {
  it('側欄固定在畫面上，不佔版面寬度，並顯示遮罩', () => {
    render(true)
    const aside = container.querySelector('aside')!
    expect(aside.className).toContain('fixed')
    expect(aside.className).not.toContain('sticky')
    expect(container.querySelector('[data-sidebar-backdrop]')).not.toBeNull()
  })

  it('點遮罩會收合', () => {
    const onCollapse = render(true)
    click('[data-sidebar-backdrop]')
    expect(onCollapse).toHaveBeenCalledTimes(1)
  })

  it('點選單連結（含連結裡的文字）會收合，包含目前所在頁的連結', () => {
    const onCollapse = render(true)
    click('[data-testid="nav-link-label"]')
    expect(onCollapse).toHaveBeenCalledTimes(1)
  })

  it('點側欄裡不是連結的地方不會收合', () => {
    const onCollapse = render(true)
    click('[data-testid="profile"]')
    expect(onCollapse).not.toHaveBeenCalled()
  })

  it('出現時把焦點移到「收合側欄」', () => {
    render(true)
    expect(document.activeElement).toBe(container.querySelector('button[aria-label="收合側欄"]'))
  })

  it('收合鈕仍可使用', () => {
    const onCollapse = render(true)
    click('button[aria-label="收合側欄"]')
    expect(onCollapse).toHaveBeenCalledTimes(1)
  })
})

describe('Sidebar：一般模式（寬螢幕）', () => {
  it('側欄佔版面寬度、沒有遮罩', () => {
    render(false)
    const aside = container.querySelector('aside')!
    expect(aside.className).toContain('sticky')
    expect(aside.className).not.toContain('fixed')
    expect(container.querySelector('[data-sidebar-backdrop]')).toBeNull()
  })

  it('出現時不搶焦點', () => {
    render(false)
    expect(document.activeElement).toBe(document.body)
  })

  it('點選單連結不會收合', () => {
    const onCollapse = render(false)
    click('[data-testid="nav-link"]')
    expect(onCollapse).not.toHaveBeenCalled()
  })
})
