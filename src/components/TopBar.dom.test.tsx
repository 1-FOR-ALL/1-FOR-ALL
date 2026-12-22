// @vitest-environment happy-dom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { MemoryRouter } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { TopBar } from './TopBar'
import { TopBarTabsContext, type TopBarTab } from './topBar/topBarTabsContext'

const LONG_NAME = '這是一個剛好二十個中文字的超長人員姓名測試'

let container: HTMLDivElement
let root: Root

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  container = document.createElement('div')
  document.body.append(container)
  root = createRoot(container)
})

afterEach(() => {
  act(() => root.unmount())
  container.remove()
  vi.unstubAllGlobals()
})

function makeTabs(labels: string[], selectedIndex = 0): TopBarTab[] {
  return labels.map((label, index) => ({
    id: `tab-${index}`,
    label,
    selected: index === selectedIndex,
    onSelect: () => {},
    onClose: () => {},
  }))
}

function renderTopBar(tabs: TopBarTab[] | null) {
  act(() =>
    root.render(
      <MemoryRouter initialEntries={['/projects']}>
        <TopBarTabsContext.Provider value={{ tabs, setTabs: () => {} }}>
          <TopBar />
        </TopBarTabsContext.Provider>
      </MemoryRouter>,
    ),
  )
  return container.querySelector<HTMLElement>('[role="tablist"]')!
}

/** happy-dom 不做排版，寬度直接指定 */
function setWidths(list: HTMLElement, scrollWidth: number, clientWidth: number) {
  Object.defineProperty(list, 'scrollWidth', { configurable: true, value: scrollWidth })
  Object.defineProperty(list, 'clientWidth', { configurable: true, value: clientWidth })
}

function wheel(list: HTMLElement, init: WheelEventInit) {
  const event = new WheelEvent('wheel', { bubbles: true, cancelable: true, ...init })
  // happy-dom 的 WheelEvent 不會帶入 ctrlKey，這裡補上
  Object.defineProperty(event, 'ctrlKey', { value: init.ctrlKey ?? false })
  list.dispatchEvent(event)
  return event
}

function rect(left: number, right: number): DOMRect {
  return { left, right, width: right - left, top: 0, bottom: 0, height: 0, x: left, y: 0, toJSON: () => ({}) }
}

describe('頂部列頁籤的滾輪捲動', () => {
  it('頁籤放不下時，上下滾動改成左右捲動頁籤列', () => {
    const list = renderTopBar(makeTabs(['甲', '乙', '丙']))
    setWidths(list, 1000, 400)

    const event = wheel(list, { deltaY: 120 })

    expect(event.defaultPrevented).toBe(true)
    expect(list.scrollLeft).toBe(120)
  })

  it('頁籤放得下時不攔截滾輪', () => {
    const list = renderTopBar(makeTabs(['甲', '乙']))
    setWidths(list, 400, 400)

    const event = wheel(list, { deltaY: 120 })

    expect(event.defaultPrevented).toBe(false)
    expect(list.scrollLeft).toBe(0)
  })

  it('Ctrl＋滾輪交還給瀏覽器縮放，頁籤列不動', () => {
    const list = renderTopBar(makeTabs(['甲', '乙', '丙']))
    setWidths(list, 1000, 400)
    list.scrollLeft = 200

    const event = wheel(list, { deltaY: 120, ctrlKey: true })

    expect(event.defaultPrevented).toBe(false)
    expect(list.scrollLeft).toBe(200)
  })

  it('觸控板的左右滑動維持瀏覽器原本的捲動', () => {
    const list = renderTopBar(makeTabs(['甲', '乙', '丙']))
    setWidths(list, 1000, 400)

    const event = wheel(list, { deltaX: 80, deltaY: 10 })

    expect(event.defaultPrevented).toBe(false)
    expect(list.scrollLeft).toBe(0)
  })

  it('在最左端繼續往上滾時不攔截', () => {
    const list = renderTopBar(makeTabs(['甲', '乙', '丙']))
    setWidths(list, 1000, 400)

    const event = wheel(list, { deltaY: -120 })

    expect(event.defaultPrevented).toBe(false)
    expect(list.scrollLeft).toBe(0)
  })

  it('在最右端繼續往下滾時不攔截', () => {
    const list = renderTopBar(makeTabs(['甲', '乙', '丙']))
    setWidths(list, 1000, 400)
    list.scrollLeft = 600

    const event = wheel(list, { deltaY: 120 })

    expect(event.defaultPrevented).toBe(false)
    expect(list.scrollLeft).toBe(600)
  })

  it('離盡頭不到 1px 時視為已到盡頭', () => {
    const list = renderTopBar(makeTabs(['甲', '乙', '丙']))
    setWidths(list, 1000, 400)
    list.scrollLeft = 599.5

    const event = wheel(list, { deltaY: 120 })

    expect(event.defaultPrevented).toBe(false)
  })

  it('滾動量超過剩餘距離時只捲到盡頭', () => {
    const list = renderTopBar(makeTabs(['甲', '乙', '丙']))
    setWidths(list, 1000, 400)
    list.scrollLeft = 550

    const event = wheel(list, { deltaY: 120 })

    expect(event.defaultPrevented).toBe(true)
    expect(list.scrollLeft).toBe(600)
  })

  it('以「行」為單位的滾輪事件按行換算成像素', () => {
    const list = renderTopBar(makeTabs(['甲', '乙', '丙']))
    setWidths(list, 1000, 400)

    const event = wheel(list, { deltaY: 3, deltaMode: WheelEvent.DOM_DELTA_LINE })

    expect(event.defaultPrevented).toBe(true)
    expect(list.scrollLeft).toBe(48)
  })

  it('以「頁」為單位的滾輪事件一頁捲一個可視寬度', () => {
    const list = renderTopBar(makeTabs(['甲', '乙', '丙']))
    setWidths(list, 1000, 400)

    const event = wheel(list, { deltaY: 1, deltaMode: WheelEvent.DOM_DELTA_PAGE })

    expect(event.defaultPrevented).toBe(true)
    expect(list.scrollLeft).toBe(400)
  })
})

describe('選中的頁籤自動捲進可視範圍', () => {
  function mockRects(list: HTMLElement, listRect: DOMRect, selectedRect: DOMRect) {
    list.getBoundingClientRect = () => listRect
    const selected = list.querySelector<HTMLElement>('[role="tab"][aria-selected="true"]')!
    selected.getBoundingClientRect = () => selectedRect
  }

  it('選中的頁籤超出右緣時往右捲到剛好完整露出', () => {
    const labels = ['甲', '乙', '丙']
    const list = renderTopBar(makeTabs(labels, 0))
    // 改選第三個頁籤前，先指定它重新渲染後量到的位置
    const tabs = list.querySelectorAll<HTMLElement>('[role="tab"]')
    list.getBoundingClientRect = () => rect(100, 500)
    tabs[2].getBoundingClientRect = () => rect(520, 640)

    renderTopBar(makeTabs(labels, 2))

    expect(list.scrollLeft).toBe(140)
  })

  it('選中的頁籤超出左緣時往左捲到剛好完整露出', () => {
    const labels = ['甲', '乙', '丙']
    const list = renderTopBar(makeTabs(labels, 2))
    list.scrollLeft = 300
    const tabs = list.querySelectorAll<HTMLElement>('[role="tab"]')
    list.getBoundingClientRect = () => rect(100, 500)
    tabs[0].getBoundingClientRect = () => rect(20, 140)

    renderTopBar(makeTabs(labels, 0))

    expect(list.scrollLeft).toBe(220)
  })

  it('選中的頁籤已在可視範圍內時不捲動', () => {
    const labels = ['甲', '乙', '丙']
    const list = renderTopBar(makeTabs(labels, 0))
    list.scrollLeft = 50
    mockRects(list, rect(100, 500), rect(100, 220))

    renderTopBar(makeTabs(labels, 0))

    expect(list.scrollLeft).toBe(50)
  })
})

describe('長標題頁籤', () => {
  it('頁籤最寬到頁籤列可視寬度、標題可截斷，完整文字與關閉鈕的名稱都保留', () => {
    const list = renderTopBar(makeTabs([LONG_NAME, '乙']))
    const tab = list.querySelector<HTMLElement>('[role="tab"]')!
    const [select, close] = tab.querySelectorAll('button')

    expect(tab.className).toContain('max-w-full')
    expect(tab.className).toContain('shrink-0')
    expect(select.className).toContain('min-w-0')
    expect(select.className).toContain('truncate')
    expect(select.textContent).toBe(LONG_NAME)
    expect(select.getAttribute('title')).toBe(LONG_NAME)
    expect(close.className).toContain('shrink-0')
    expect(close.getAttribute('aria-label')).toBe(`關閉「${LONG_NAME}」`)
  })

  it('沒有模組頁籤時顯示頁面名稱的單一頁籤，同樣可截斷', () => {
    const list = renderTopBar(null)
    const label = list.querySelector<HTMLElement>('[role="tab"] span')!

    expect(label.className).toContain('truncate')
    expect(label.getAttribute('title')).toBe(label.textContent)
  })
})
