// @vitest-environment happy-dom
import { act, StrictMode, useState } from 'react'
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

  it('內容裡有 autoFocus 的元素時，關閉後焦點仍回到開啟前的元素', async () => {
    const { opener } = await mount('autoFocus')
    await act(async () => byText('關閉').click())
    expect(document.activeElement).toBe(opener)
  })
})

describe('Dialog with a close button', () => {
  function CloseHarness({ withField }: { withField: boolean }) {
    const [open, setOpen] = useState(false)
    return (
      <main>
        <button type="button" onClick={() => setOpen(true)}>
          開啟
        </button>
        {open && (
          <Dialog
            title="確認"
            showClose
            onClose={() => setOpen(false)}
            actions={
              withField ? (
                <button type="button" onClick={() => setOpen(false)}>
                  取消
                </button>
              ) : null
            }
          >
            {withField && <input aria-label="名稱" />}
          </Dialog>
        )}
      </main>
    )
  }

  async function mountClose(withField: boolean) {
    const container = document.createElement('div')
    document.body.appendChild(container)
    root = createRoot(container)
    await act(async () => root!.render(<CloseHarness withField={withField} />))
    await act(async () => byText('開啟').click())
  }

  it('焦點先移到內容與按鈕列，而不是標題旁的 ✕', async () => {
    await mountClose(true)
    expect(document.activeElement).toBe(byLabel('名稱'))
  })

  it('內容與按鈕列都沒有可操作的元素時，焦點移到 ✕', async () => {
    await mountClose(false)
    expect(document.activeElement).toBe(byLabel('關閉'))
  })
})

describe('Dialog stacked on another dialog', () => {
  function StackHarness() {
    const [first, setFirst] = useState(false)
    const [second, setSecond] = useState(false)
    return (
      <main>
        <button type="button" onClick={() => setFirst(true)}>
          開啟
        </button>
        {first && (
          <Dialog
            title="第一層"
            actions={
              <>
                <button type="button" onClick={() => setSecond(true)}>
                  開啟第二層
                </button>
                <button type="button" onClick={() => setFirst(false)}>
                  關閉第一層
                </button>
              </>
            }
          />
        )}
        {second && (
          <Dialog
            title="第二層"
            actions={
              <button type="button" onClick={() => setSecond(false)}>
                關閉第二層
              </button>
            }
          />
        )}
      </main>
    )
  }

  const overlayOf = (title: string) => (document.querySelector(`[role="dialog"][aria-label="${title}"]`) as HTMLElement).parentElement!

  async function mountStack() {
    const container = document.createElement('div')
    document.body.appendChild(container)
    root = createRoot(container)
    await act(async () => root!.render(<StackHarness />))
    const opener = byText('開啟')
    opener.focus()
    await act(async () => opener.click())
    await act(async () => byText('開啟第二層').click())
    return { container, opener }
  }

  it('只有最上層的對話框可以操作', async () => {
    const { container } = await mountStack()
    expect(container.inert).toBe(true)
    expect(overlayOf('第一層').inert).toBe(true)
    expect(overlayOf('第二層').inert).toBe(false)
    expect(document.activeElement).toBe(byText('關閉第二層'))
  })

  it('先關閉下層的對話框，上層仍開著時背景保持 inert', async () => {
    const { container } = await mountStack()
    // 第一層被設為 inert，按鈕點不到；直接用 React 的 onClick 模擬程式關閉
    await act(async () => byText('關閉第一層').dispatchEvent(new MouseEvent('click', { bubbles: true })))
    expect(document.querySelector('[aria-label="第一層"]')).toBeNull()
    expect(container.inert).toBe(true)
    expect(overlayOf('第二層').inert).toBe(false)
    expect(document.activeElement).toBe(byText('關閉第二層'))

    await act(async () => byText('關閉第二層').click())
    expect(container.inert).toBe(false)
  })

  it('依序關閉時，焦點回到各自開啟前的元素，背景恢復', async () => {
    const { container, opener } = await mountStack()
    await act(async () => byText('關閉第二層').click())
    expect(overlayOf('第一層').inert).toBe(false)
    expect(container.inert).toBe(true)
    expect(document.activeElement).toBe(byText('開啟第二層'))

    await act(async () => byText('關閉第一層').click())
    expect(container.inert).toBe(false)
    expect(document.activeElement).toBe(opener)
  })
})

describe('Dialog under StrictMode', () => {
  it('effect 重跑時保留 autoFocus 的焦點，關閉後回到開啟前的元素', async () => {
    const container = document.createElement('div')
    document.body.appendChild(container)
    root = createRoot(container)
    await act(async () =>
      root!.render(
        <StrictMode>
          <Harness body="autoFocus" />
        </StrictMode>,
      ),
    )
    const opener = byText('開啟')
    opener.focus()
    await act(async () => opener.click())
    expect(document.activeElement).toBe(byLabel('備註'))
    expect(container.inert).toBe(true)

    await act(async () => byText('關閉').click())
    expect(container.inert).toBe(false)
    expect(document.activeElement).toBe(opener)
  })
})
