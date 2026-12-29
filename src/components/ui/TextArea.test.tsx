// @vitest-environment happy-dom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, describe, expect, it } from 'vitest'
import { TextArea } from './TextArea'
;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

let root: Root | undefined

afterEach(() => {
  act(() => root?.unmount())
  root = undefined
  document.body.replaceChildren()
})

describe('TextArea 字數顯示', () => {
  it('未設定 counterOver 時保留原本計數樣式；超限及恢復正常時切換顏色', async () => {
    const container = document.body.appendChild(document.createElement('div'))
    root = createRoot(container)
    await act(async () => root!.render(<TextArea label="訊息" counter="0 / 5000" />))
    expect(container.querySelector('span.text-ink-2')?.textContent).toBe('0 / 5000')
    expect(container.querySelector('span.text-ink-2')?.classList.contains('shrink-0')).toBe(true)
    expect(container.querySelector('span.text-warning')).toBeNull()

    await act(async () =>
      root!.render(<TextArea label="訊息" counter="5001 / 5000" counterOver error="訊息不可超過 5000 字，請刪減後再送出" />),
    )
    expect(container.querySelector('span.text-warning')?.textContent).toBe('5001 / 5000')
    expect(container.querySelector('span.text-warning')?.classList.contains('shrink-0')).toBe(true)
    expect(container.querySelector('textarea')?.getAttribute('aria-invalid')).toBe('true')
    expect(container.querySelector('textarea')?.hasAttribute('counterOver')).toBe(false)

    await act(async () => root!.render(<TextArea label="訊息" counter="5000 / 5000" counterOver={false} />))
    expect(container.querySelector('span.text-ink-2')?.textContent).toBe('5000 / 5000')
    expect(container.querySelector('span.text-warning')).toBeNull()
    expect(container.querySelector('textarea')?.getAttribute('aria-invalid')).toBeNull()
  })

  it('沒有 counter 時不會額外產生字數計數', async () => {
    const container = document.body.appendChild(document.createElement('div'))
    root = createRoot(container)
    await act(async () => root!.render(<TextArea label="說明" counterOver />))
    expect(container.querySelector('span.text-warning')).toBeNull()
    expect(container.querySelector('span.text-ink-2')).toBeNull()
  })
})
