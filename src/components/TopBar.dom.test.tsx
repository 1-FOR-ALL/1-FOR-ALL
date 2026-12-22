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

  it('頁籤列中段的小幅滾動（每次不到 1px）照常捲動頁籤列，不漏給頁面', () => {
    const list = renderTopBar(makeTabs(['甲', '乙', '丙']))
    setWidths(list, 1000, 400)
    list.scrollLeft = 300

    const events = Array.from({ length: 30 }, () => wheel(list, { deltaY: 0.8 }))

    expect(events.every((event) => event.defaultPrevented)).toBe(true)
    expect(list.scrollLeft).toBeCloseTo(324)
  })

  it('瀏覽器把捲動位置取整時，小幅滾動的零頭會累積，不會永遠捲不動', () => {
    const list = renderTopBar(makeTabs(['甲', '乙', '丙']))
    setWidths(list, 1000, 400)
    // 模擬取整：寫入的捲動位置一律捨去小數
    let position = 300
    Object.defineProperty(list, 'scrollLeft', {
      configurable: true,
      get: () => position,
      set: (value: number) => (position = Math.floor(value)),
    })

    for (let i = 0; i < 30; i++) wheel(list, { deltaY: 0.8 })
    expect(position).toBeGreaterThanOrEqual(322)
    expect(position).toBeLessThanOrEqual(324)

    // 換方向時不帶著先前的零頭
    for (let i = 0; i < 30; i++) wheel(list, { deltaY: -0.8 })
    expect(position).toBeGreaterThanOrEqual(298)
    expect(position).toBeLessThanOrEqual(301)
  })

  it('先讀滾動單位、再讀滾動量（Firefox 先讀滾動量時會把行、頁單位換成像素）', () => {
    const list = renderTopBar(makeTabs(['甲', '乙', '丙']))
    setWidths(list, 1000, 400)
    // 模擬 Firefox：還沒讀過 deltaMode 就讀 deltaY 時，回傳已換算成像素的值，之後 deltaMode 讀到的是「像素」
    const event = new WheelEvent('wheel', { bubbles: true, cancelable: true })
    let modeRead = false
    let convertedToPixels = false
    Object.defineProperty(event, 'ctrlKey', { value: false })
    Object.defineProperty(event, 'deltaX', { get: () => 0 })
    Object.defineProperty(event, 'deltaMode', {
      get: () => {
        modeRead = true
        return convertedToPixels ? WheelEvent.DOM_DELTA_PIXEL : WheelEvent.DOM_DELTA_PAGE
      },
    })
    Object.defineProperty(event, 'deltaY', {
      get: () => {
        if (!modeRead) convertedToPixels = true
        return convertedToPixels ? 100 : 1
      },
    })

    list.dispatchEvent(event)

    // 一頁＝頁籤列的可視寬度 400px；讀取順序錯了會只捲 100px
    expect(list.scrollLeft).toBe(400)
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

describe('頁籤寬度改變（例如字型較晚載入）', () => {
  it('頁籤列寬度沒變、頁籤變寬時，重新把選中的頁籤捲進可視範圍', () => {
    const observed: Element[] = []
    let notify: () => void = () => {}
    vi.stubGlobal(
      'ResizeObserver',
      class {
        constructor(callback: () => void) {
          notify = callback
        }
        observe(element: Element) {
          observed.push(element)
        }
        disconnect() {}
      },
    )
    const list = renderTopBar(makeTabs(['甲', '乙', '丙'], 2))
    const tabs = [...list.querySelectorAll<HTMLElement>('[role="tab"]')]
    // 頁籤列和每個頁籤都有被觀察
    expect(observed).toContain(list)
    for (const tab of tabs) expect(observed).toContain(tab)

    // 字型載入後頁籤變寬：選中的頁籤右緣超出頁籤列 40px
    list.getBoundingClientRect = () => rect(100, 500)
    tabs[2].getBoundingClientRect = () => rect(420, 540)
    notify()

    expect(list.scrollLeft).toBe(40)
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
