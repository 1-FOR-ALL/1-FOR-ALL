// @vitest-environment happy-dom
import { act, useState } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, describe, expect, it } from 'vitest'
import { Dialog } from './Dialog'
import { Select } from './Select'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

let root: Root | null = null

const options: { value: 'a' | 'b'; label: string }[] = [
  { value: 'a', label: '甲' },
  { value: 'b', label: '乙' },
]

function Harness() {
  const [value, setValue] = useState<'a' | 'b'>('a')
  return <Select label="使用者" value={value} options={options} onChange={setValue} />
}

async function mount() {
  const container = document.createElement('div')
  document.body.appendChild(container)
  root = createRoot(container)
  await act(async () => root!.render(<Harness />))
  const button = container.querySelector('button')!
  await act(async () => button.click())
  const option = (label: string) =>
    [...container.querySelectorAll('[role="option"]')].find((li) => li.textContent?.includes(label)) as HTMLElement
  return { container, button, option }
}

afterEach(() => {
  act(() => root?.unmount())
  root = null
  document.body.innerHTML = ''
})

describe('Select returns focus to its button after closing the list', () => {
  it('用 Enter 選取選項後，選單收起、值更新、焦點回到下拉按鈕', async () => {
    const { container, button, option } = await mount()
    const li = option('乙')
    li.focus()
    await act(async () => li.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })))

    expect(container.querySelector('[role="listbox"]')).toBeNull()
    expect(button.textContent).toContain('乙')
    expect(document.activeElement).toBe(button)
  })

  it('用滑鼠點選選項後，焦點也回到下拉按鈕', async () => {
    const { button, option } = await mount()
    await act(async () => option('乙').click())
    expect(document.activeElement).toBe(button)
  })

  it('在選項上按 Escape 收起選單時，焦點回到下拉按鈕且值不變', async () => {
    const { container, button, option } = await mount()
    const li = option('乙')
    li.focus()
    await act(async () => li.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })))

    expect(container.querySelector('[role="listbox"]')).toBeNull()
    expect(button.textContent).toContain('甲')
    expect(document.activeElement).toBe(button)
  })
})

describe('Select inside a dialog handles Escape itself while open', () => {
  function InDialog({ onClose }: { onClose: () => void }) {
    const [value, setValue] = useState<'a' | 'b'>('a')
    return (
      <Dialog title="邀請" onClose={onClose} actions={null}>
        <input aria-label="搜尋" defaultValue="王" />
        <Select label="部門" value={value} options={options} onChange={setValue} />
        <input aria-label="直接搜尋" defaultValue="陳" />
      </Dialog>
    )
  }

  const pressEscape = (target: Element) =>
    act(async () => {
      target.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }))
    })

  async function openList() {
    let closed = 0
    const container = document.createElement('div')
    document.body.appendChild(container)
    root = createRoot(container)
    await act(async () => root!.render(<InDialog onClose={() => closed++} />))
    const button = document.querySelector<HTMLButtonElement>('[aria-haspopup="listbox"]')!
    await act(async () => button.click())
    expect(document.querySelector('[role="listbox"]')).not.toBeNull()
    return { button, closed: () => closed }
  }

  it('焦點在下拉按鈕：第一次 Esc 只收起選單，第二次才關閉對話框', async () => {
    const { button, closed } = await openList()
    button.focus()
    await pressEscape(button)
    expect(document.querySelector('[role="listbox"]')).toBeNull()
    expect(closed()).toBe(0)
    expect((document.querySelector('[aria-label="搜尋"]') as HTMLInputElement).value).toBe('王')

    await pressEscape(button)
    expect(closed()).toBe(1)
  })

  it('焦點在選項上：Esc 收起選單、焦點回到下拉按鈕，對話框不關閉', async () => {
    const { button, closed } = await openList()
    const li = document.querySelector<HTMLElement>('[role="option"]')!
    li.focus()
    await pressEscape(li)
    expect(document.querySelector('[role="listbox"]')).toBeNull()
    expect(document.activeElement).toBe(button)
    expect(closed()).toBe(0)
  })

  it('焦點在下拉按鈕和選項之間移動時，選單保持展開', async () => {
    const { button } = await openList()
    button.focus()
    await act(async () => document.querySelector<HTMLElement>('[role="option"]')!.focus())
    expect(document.querySelector('[role="listbox"]')).not.toBeNull()
    await act(async () => button.focus())
    expect(document.querySelector('[role="listbox"]')).not.toBeNull()
  })

  it('用 Tab 離開選單到下一個欄位時，選單收起，焦點與文字都留在該欄位；之後 Esc 才關閉對話框', async () => {
    const { closed } = await openList()
    const options = document.querySelectorAll<HTMLElement>('[role="option"]')
    options[options.length - 1].focus()
    const search = document.querySelector<HTMLInputElement>('[aria-label="直接搜尋"]')!
    await act(async () => search.focus())
    expect(document.querySelector('[role="listbox"]')).toBeNull()
    expect(document.activeElement).toBe(search)
    expect(search.value).toBe('陳')
    expect(closed()).toBe(0)

    await pressEscape(search)
    expect(closed()).toBe(1)
  })
})
