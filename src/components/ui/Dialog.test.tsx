// @vitest-environment happy-dom
import { act, useState } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, describe, expect, it } from 'vitest'
import { Dialog } from './Dialog'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

let root: Root | null = null

function Harness({ body }: { body?: 'field' | 'autoFocus' | 'none' }) {
  const [open, setOpen] = useState(false)
  return (
    <main>
      <button type="button" onClick={() => setOpen(true)}>
        開啟
      </button>
      <input aria-label="背景欄位" />
      {open && (
        <Dialog
          title="確認"
          actions={
            body === 'none' ? null : (
              <button type="button" onClick={() => setOpen(false)}>
                關閉
              </button>
            )
          }
        >
          {body === 'field' && <input aria-label="名稱" />}
          {body === 'autoFocus' && (
            <>
              <input aria-label="名稱" />
              <input aria-label="備註" autoFocus />
            </>
          )}
          {body === 'none' && <p>內容</p>}
        </Dialog>
      )}
    </main>
  )
}

const byLabel = (label: string) => document.querySelector(`[aria-label="${label}"]`) as HTMLElement
const byText = (text: string) => [...document.querySelectorAll('button')].find((button) => button.textContent === text)!
const dialog = () => document.querySelector('[role="dialog"]') as HTMLElement | null

async function mount(body?: 'field' | 'autoFocus' | 'none') {
  const container = document.createElement('div')
  document.body.appendChild(container)
  root = createRoot(container)
  await act(async () => root!.render(<Harness body={body} />))
  const opener = byText('開啟')
  opener.focus()
  await act(async () => opener.click())
  return { container, opener }
}

afterEach(() => {
  act(() => root?.unmount())
  root = null
  document.body.innerHTML = ''
})

describe('Dialog moves keyboard focus into the dialog', () => {
  it('開啟時焦點移到對話框內第一個可操作的元素', async () => {
    await mount('field')
    expect(document.activeElement).toBe(byLabel('名稱'))
  })

  it('沒有欄位時焦點移到按鈕列的第一個按鈕', async () => {
    await mount()
    expect(document.activeElement).toBe(byText('關閉'))
  })

  it('內容裡有 autoFocus 的元素時，保留它的焦點', async () => {
    await mount('autoFocus')
    expect(document.activeElement).toBe(byLabel('備註'))
  })

  it('沒有可操作的元素時，焦點移到對話框本身', async () => {
    await mount('none')
    expect(document.activeElement).toBe(dialog())
  })
})

describe('Dialog makes the page behind it inert', () => {
  it('開啟期間背景設為 inert，關閉後恢復', async () => {
    const { container } = await mount()
    expect(container.inert).toBe(true)
    expect(dialog()!.closest('[inert]')).toBeNull()
    await act(async () => byText('關閉').click())
    expect(container.inert).toBe(false)
  })

  it('原本就是 inert 的背景元素，關閉後仍保持 inert', async () => {
    const other = document.createElement('div')
    other.inert = true
    document.body.appendChild(other)
    await mount()
    await act(async () => byText('關閉').click())
    expect(other.inert).toBe(true)
  })
})

describe('Dialog returns focus after closing', () => {
  it('關閉後焦點回到開啟前的元素', async () => {
    const { opener } = await mount()
    await act(async () => byText('關閉').click())
    expect(dialog()).toBeNull()
    expect(document.activeElement).toBe(opener)
  })
})
