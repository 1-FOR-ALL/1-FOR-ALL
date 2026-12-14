// @vitest-environment happy-dom
import { act, useState } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, describe, expect, it } from 'vitest'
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
