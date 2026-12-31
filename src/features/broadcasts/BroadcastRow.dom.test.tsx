// @vitest-environment happy-dom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, describe, expect, it } from 'vitest'
import { BroadcastRow } from './BroadcastBar'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

let root: Root | null = null
let container: HTMLElement

function render(ui: React.ReactNode) {
  container = document.createElement('div')
  document.body.append(container)
  root = createRoot(container)
  act(() => root!.render(ui))
}

const classesOf = (element: Element) => element.className.split(/\s+/)

/** 找出文字剛好等於 text 的最內層元素 */
function elementWithText(text: string): HTMLElement {
  const found = [...container.querySelectorAll<HTMLElement>('*')].filter((element) => element.textContent === text)
  const innermost = found.at(-1)
  if (!innermost) throw new Error(`找不到文字為「${text}」的元素`)
  return innermost
}

afterEach(() => {
  act(() => root?.unmount())
  root = null
  document.body.innerHTML = ''
})

const broadcast = { message: '年終尾牙報名開始了', button_text: '立即報名', link_url: 'https://example.com' }

// happy-dom 不計算版面，這裡只確認「窄螢幕（小於 640px）會讓出空間」的樣式有掛上；實際寬度要在瀏覽器裡看
describe('BroadcastRow：窄螢幕讓出空間給廣播文字', () => {
  it('「廣播通知」標籤在窄螢幕只留圖示，文字仍留給螢幕閱讀器', () => {
    render(<BroadcastRow broadcast={broadcast} />)
    const label = elementWithText('廣播通知')
    expect(classesOf(label)).toContain('max-sm:sr-only')
    expect(label.parentElement!.querySelector('svg')).not.toBeNull()
  })

  it('計數在窄螢幕只顯示「1／3」，完整文字仍是「廣播 1／3」', () => {
    render(<BroadcastRow broadcast={broadcast} counter="1／3" />)
    const prefix = elementWithText('廣播 ')
    expect(classesOf(prefix)).toContain('max-sm:sr-only')
    expect(prefix.parentElement!.textContent).toBe('廣播 1／3')
  })

  it('沒有計數時不顯示計數', () => {
    render(<BroadcastRow broadcast={broadcast} />)
    expect(container.textContent).not.toContain('／')
  })

  it('窄螢幕縮小左右內距與項目間距，640px 以上維持原本的 24px', () => {
    render(<BroadcastRow broadcast={broadcast} />)
    const row = classesOf(container.firstElementChild!)
    expect(row).toEqual(expect.arrayContaining(['px-3', 'gap-2', 'sm:px-6', 'sm:gap-6']))
    expect(row).not.toContain('px-6')
    expect(row).not.toContain('gap-6')
  })

  it('廣播文字是唯一可以縮短的項目，其餘項目不會被壓縮', () => {
    render(
      <BroadcastRow broadcast={broadcast} counter="1／3" onDismiss={() => {}} expandControl={{ expanded: false, onToggle: () => {} }} />,
    )
    const message = elementWithText(broadcast.message)
    expect(classesOf(message)).toEqual(expect.arrayContaining(['truncate', 'min-w-0']))
    expect(classesOf(message)).not.toContain('shrink-0')
    expect(classesOf(elementWithText('立即報名'))).toContain('shrink-0')
    for (const button of container.querySelectorAll('button')) expect(classesOf(button)).toContain('shrink-0')
  })

  it('跳轉按鈕在窄螢幕縮小字級與內距', () => {
    render(<BroadcastRow broadcast={broadcast} />)
    const jump = classesOf(elementWithText('立即報名'))
    expect(jump).toEqual(expect.arrayContaining(['px-2', 'text-[13px]', 'sm:px-3', 'sm:text-[15px]']))
  })
})
