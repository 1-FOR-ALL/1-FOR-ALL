// @vitest-environment happy-dom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, expect, it, vi } from 'vitest'
import { GroupAvatarField } from './GroupAvatarField'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

let root: Root

afterEach(async () => {
  await act(async () => root.unmount())
  document.body.replaceChildren()
})

it('只接受 JPEG 與 PNG：其他圖片格式在選檔時就擋下', async () => {
  const onChange = vi.fn()
  root = createRoot(document.body.appendChild(document.createElement('div')))
  await act(async () => root.render(<GroupAvatarField onChange={onChange} onEditingChange={() => {}} />))
  const input = document.querySelector<HTMLInputElement>('input[type="file"]')!
  expect(input.accept).toBe('image/jpeg,image/png')
  Object.defineProperty(input, 'files', { value: [new File(['x'], 'avatar.webp', { type: 'image/webp' })] })
  await act(async () => input.dispatchEvent(new Event('change', { bubbles: true })))
  expect(document.body.textContent).toContain('頭貼只接受 JPEG 或 PNG 圖片')
  expect(onChange).not.toHaveBeenCalled()
})
