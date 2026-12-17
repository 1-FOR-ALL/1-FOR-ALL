// @vitest-environment happy-dom
import { act, StrictMode, useState, type ReactNode } from 'react'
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
    const { container, opener } = await mountStack()
    // 第一層被設為 inert，按鈕點不到；直接用 React 的 onClick 模擬程式關閉
    await act(async () => byText('關閉第一層').dispatchEvent(new MouseEvent('click', { bubbles: true })))
    expect(document.querySelector('[aria-label="第一層"]')).toBeNull()
    expect(container.inert).toBe(true)
    expect(overlayOf('第二層').inert).toBe(false)
    expect(document.activeElement).toBe(byText('關閉第二層'))

    await act(async () => byText('關閉第二層').click())
    expect(container.inert).toBe(false)
    // 第二層是從第一層開啟的；第一層已先移除，焦點回到最初開啟第一層的按鈕
    expect(document.activeElement).toBe(opener)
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

/** 掛載一個「開啟」按鈕，按下後顯示 render 回傳的對話框 */
async function mountCustom(render: (close: () => void) => ReactNode) {
  function Custom() {
    const [open, setOpen] = useState(false)
    return (
      <main>
        <button type="button" onClick={() => setOpen(true)}>
          開啟
        </button>
        {open && render(() => setOpen(false))}
      </main>
    )
  }
  const container = document.createElement('div')
  document.body.appendChild(container)
  root = createRoot(container)
  await act(async () => root!.render(<Custom />))
  const opener = byText('開啟')
  opener.focus()
  await act(async () => opener.click())
  return { container, opener }
}

/** 在目前的焦點上按 Tab（或 Shift+Tab）；回傳事件是否被攔下 */
function pressTab(shiftKey = false) {
  const event = new KeyboardEvent('keydown', { key: 'Tab', shiftKey, bubbles: true, cancelable: true })
  ;(document.activeElement ?? document.body).dispatchEvent(event)
  return event.defaultPrevented
}

describe('Dialog keeps Tab inside the dialog', () => {
  const twoFields = (close: () => void) => (
    <Dialog
      title="確認"
      actions={
        <button type="button" onClick={close}>
          關閉
        </button>
      }
    >
      <input aria-label="名稱" />
      <input aria-label="備註" />
    </Dialog>
  )

  it('在最後一個元素按 Tab，回到第一個元素', async () => {
    await mountCustom(twoFields)
    byText('關閉').focus()
    expect(pressTab()).toBe(true)
    expect(document.activeElement).toBe(byLabel('名稱'))
  })

  it('在第一個元素按 Shift+Tab，跳到最後一個元素', async () => {
    await mountCustom(twoFields)
    expect(document.activeElement).toBe(byLabel('名稱'))
    expect(pressTab(true)).toBe(true)
    expect(document.activeElement).toBe(byText('關閉'))
  })

  it('中間的元素交給瀏覽器照順序移動', async () => {
    await mountCustom(twoFields)
    expect(pressTab()).toBe(false)
  })

  it('沒有可操作的元素時，Tab 停在對話框本身', async () => {
    await mountCustom(() => (
      <Dialog title="確認" actions={null}>
        <p>內容</p>
      </Dialog>
    ))
    expect(pressTab()).toBe(true)
    expect(document.activeElement).toBe(dialog())
  })
})

describe('Dialog skips elements that cannot take focus', () => {
  it.each([
    ['hidden 屬性', <input key="a" aria-label="名稱" hidden />],
    ['display: none', <input key="b" aria-label="名稱" style={{ display: 'none' }} />],
    ['type="hidden"', <input key="c" aria-label="名稱" type="hidden" />],
    [
      '在隱藏的區塊裡',
      <div key="d" hidden>
        <input aria-label="名稱" />
      </div>,
    ],
  ])('第一個欄位是%s時，焦點移到下一個可操作的元素', async (_, hiddenField) => {
    await mountCustom((close) => (
      <Dialog
        title="確認"
        actions={
          <button type="button" onClick={close}>
            確定
          </button>
        }
      >
        {hiddenField}
      </Dialog>
    ))
    expect(document.activeElement).toBe(byText('確定'))
  })
})

describe('Dialog recovers focus when its content changes', () => {
  function Switcher({ close }: { close: () => void }) {
    const [editing, setEditing] = useState(false)
    return editing ? (
      <Dialog
        title="更換頭貼"
        actions={
          <button type="button" onClick={() => setEditing(false)}>
            取消
          </button>
        }
      >
        <input aria-label="選擇檔案" />
      </Dialog>
    ) : (
      <Dialog
        title="群組資訊"
        actions={
          <button type="button" onClick={close}>
            關閉
          </button>
        }
      >
        <button type="button" onClick={() => setEditing(true)}>
          更換頭貼
        </button>
      </Dialog>
    )
  }

  it('有焦點的元素被移除時，焦點移到新內容的第一個可操作元素', async () => {
    await mountCustom((close) => <Switcher close={close} />)
    byText('更換頭貼').focus()
    await act(async () => byText('更換頭貼').click())
    expect(dialog()!.getAttribute('aria-label')).toBe('更換頭貼')
    expect(document.activeElement).toBe(byLabel('選擇檔案'))

    await act(async () => byText('取消').click())
    expect(document.activeElement).toBe(byText('更換頭貼'))
  })
})

describe('Dialog keeps background added later inert', () => {
  it('開啟期間加到 body 的元素也設為 inert，關閉後恢復', async () => {
    await mountCustom((close) => (
      <Dialog
        title="確認"
        actions={
          <button type="button" onClick={close}>
            關閉
          </button>
        }
      />
    ))
    const late = document.createElement('button')
    late.textContent = '後來的按鈕'
    await act(async () => {
      document.body.appendChild(late)
    })
    expect(late.inert).toBe(true)

    await act(async () => byText('關閉').click())
    expect(late.inert).toBe(false)
  })
})

describe('Dialog stacking: Escape and focus return', () => {
  function pressEscape(target: Element = document.activeElement ?? document.body, prevent = false) {
    const event = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })
    if (prevent) event.preventDefault()
    target.dispatchEvent(event)
  }

  /** 像「重新發布公告」：下層有 ✕，上層（放棄確認）開著時下層不傳 onClose，✕ 因此消失 */
  function Stack({ upperCloses = true }: { upperCloses?: boolean }) {
    const [lower, setLower] = useState(false)
    const [upper, setUpper] = useState(false)
    return (
      <main>
        <button type="button" onClick={() => setLower(true)}>
          開啟
        </button>
        {lower && (
          <Dialog
            title="下層"
            showClose
            onClose={
              upper
                ? undefined
                : () => {
                    closeCounts.lower++
                    setUpper(true)
                  }
            }
            actions={
              <button type="button" onClick={() => setLower(false)}>
                關閉下層
              </button>
            }
          >
            <input aria-label="名稱" />
          </Dialog>
        )}
        {upper && (
          <Dialog
            title="上層"
            onClose={
              upperCloses
                ? () => {
                    closeCounts.upper++
                    setUpper(false)
                  }
                : undefined
            }
            actions={
              <button type="button" onClick={() => setUpper(false)}>
                繼續編輯
              </button>
            }
          />
        )}
      </main>
    )
  }
  /** 各層 onClose 被呼叫的次數；每次掛載時歸零 */
  const closeCounts = { lower: 0, upper: 0 }
  const closes = () => closeCounts

  async function mountStack(upperCloses = true) {
    closeCounts.lower = 0
    closeCounts.upper = 0
    const container = document.createElement('div')
    document.body.appendChild(container)
    root = createRoot(container)
    await act(async () => root!.render(<Stack upperCloses={upperCloses} />))
    byText('開啟').focus()
    await act(async () => byText('開啟').click())
    // 按 ✕ 開啟上層（✕ 因此從下層消失）
    byLabel('關閉').focus()
    await act(async () => byLabel('關閉').click())
  }

  it('疊開時 Esc 只關最上層', async () => {
    await mountStack()
    await act(async () => pressEscape())
    expect(closes()).toEqual({ lower: 1, upper: 1 })
    expect(document.querySelector('[aria-label="上層"]')).toBeNull()
    expect(document.querySelector('[aria-label="下層"]')).not.toBeNull()
  })

  it('最上層沒有 onClose 時，Esc 也不會關下層', async () => {
    await mountStack(false)
    await act(async () => pressEscape())
    expect(closes()).toEqual({ lower: 1, upper: 0 })
    expect(document.querySelector('[aria-label="上層"]')).not.toBeNull()
  })

  it('內部元件已處理的 Esc 不關閉對話框', async () => {
    await mountStack()
    await act(async () => pressEscape(document.activeElement!, true))
    expect(closes()).toEqual({ lower: 1, upper: 0 })
  })

  it('開啟上層的 ✕ 已消失時，關閉上層後焦點移到下層的第一個可操作元素', async () => {
    await mountStack()
    await act(async () => byText('繼續編輯').click())
    expect(document.activeElement).toBe(byLabel('名稱'))
  })
})

describe('Dialog changes inert only when needed', () => {
  it('開啟期間加入新元素時，已設為 inert 的背景不會被反覆切換', async () => {
    const { container } = await mountCustom((close) => (
      <Dialog
        title="確認"
        actions={
          <button type="button" onClick={close}>
            關閉
          </button>
        }
      />
    ))
    expect(container.inert).toBe(true)
    const changes: string[] = []
    const watcher = new MutationObserver((records) => records.forEach((record) => changes.push(record.attributeName ?? '')))
    watcher.observe(container, { attributes: true, attributeFilter: ['inert'] })
    await act(async () => {
      document.body.appendChild(document.createElement('div'))
    })
    watcher.disconnect()
    expect(changes).toEqual([])
    expect(container.inert).toBe(true)
  })
})

describe('Dialog stacking: both layers have onClose', () => {
  it('Esc 只關最上層，下層仍開著', async () => {
    const closed: string[] = []
    function Both() {
      const [lower, setLower] = useState(true)
      const [upper, setUpper] = useState(true)
      return (
        <>
          {lower && (
            <Dialog
              title="下層"
              onClose={() => {
                closed.push('下層')
                setLower(false)
              }}
              actions={null}
            />
          )}
          {upper && (
            <Dialog
              title="上層"
              onClose={() => {
                closed.push('上層')
                setUpper(false)
              }}
              actions={null}
            />
          )}
        </>
      )
    }
    const container = document.createElement('div')
    document.body.appendChild(container)
    root = createRoot(container)
    await act(async () => root!.render(<Both />))
    await act(async () => {
      document.activeElement!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }))
    })
    expect(closed).toEqual(['上層'])
    expect(document.querySelector('[aria-label="下層"]')).not.toBeNull()
  })
})

describe('Dialog moves focus when the focused element can no longer take it', () => {
  function Fields({ change }: { change: 'hide' | 'disable' }) {
    const [gone, setGone] = useState(false)
    return (
      <Dialog
        title="確認"
        actions={
          <button type="button" onClick={() => setGone(true)}>
            套用
          </button>
        }
      >
        <input
          aria-label="名稱"
          style={change === 'hide' && gone ? { visibility: 'hidden' } : undefined}
          disabled={change === 'disable' && gone}
        />
        <input aria-label="備註" />
      </Dialog>
    )
  }

  it.each([
    ['visibility: hidden', 'hide'],
    ['停用', 'disable'],
  ] as const)('有焦點的欄位變成%s時，焦點移到下一個可操作的元素', async (_, change) => {
    await mountCustom(() => <Fields change={change} />)
    expect(document.activeElement).toBe(byLabel('名稱'))
    // 按鈕列的「套用」不移動焦點：直接觸發 React 的 onClick，焦點仍在「名稱」
    await act(async () => byText('套用').dispatchEvent(new MouseEvent('click', { bubbles: true })))
    expect(document.activeElement).toBe(byLabel('備註'))
  })

  it('最後一個可操作的元素被隱藏時，焦點移到對話框本身，按 Tab 仍留在對話框', async () => {
    function LastField() {
      const [gone, setGone] = useState(false)
      return (
        <Dialog
          title="確認"
          actions={
            <button type="button" disabled onClick={() => setGone(true)}>
              送出
            </button>
          }
        >
          <input aria-label="名稱" style={gone ? { visibility: 'hidden' } : undefined} />
          <button type="button" aria-label="隱藏" hidden onClick={() => setGone(true)} />
        </Dialog>
      )
    }
    await mountCustom(() => <LastField />)
    expect(document.activeElement).toBe(byLabel('名稱'))
    // 「隱藏」不在畫面上也不移動焦點：直接觸發 React 的 onClick，焦點仍在「名稱」
    await act(async () => byLabel('隱藏').dispatchEvent(new MouseEvent('click', { bubbles: true })))
    expect(document.activeElement).toBe(dialog())
    expect(pressTab()).toBe(true)
    expect(document.activeElement).toBe(dialog())
  })

  it('有焦點的欄位所在的區塊設為 inert 時，焦點移到下一個可操作的元素', async () => {
    function InertSection() {
      const [locked, setLocked] = useState(false)
      return (
        <Dialog
          title="確認"
          actions={
            <button type="button" onClick={() => setLocked(true)}>
              鎖定
            </button>
          }
        >
          <div inert={locked}>
            <input aria-label="名稱" />
          </div>
          <input aria-label="備註" />
        </Dialog>
      )
    }
    await mountCustom(() => <InertSection />)
    expect(document.activeElement).toBe(byLabel('名稱'))
    await act(async () => byText('鎖定').dispatchEvent(new MouseEvent('click', { bubbles: true })))
    expect(document.activeElement).toBe(byLabel('備註'))
  })
})

describe('Dialog includes embedded content in the Tab order', () => {
  const preview = (close: () => void) => (
    <Dialog
      title="預覽"
      actions={
        <>
          <button type="button" onClick={close}>
            關閉
          </button>
          <button type="button" tabIndex={-1}>
            不在 Tab 順序
          </button>
        </>
      }
    >
      <iframe title="PDF 預覽" />
      <a href="#download">下載</a>
    </Dialog>
  )
  const frame = () => document.querySelector('iframe') as HTMLIFrameElement
  const link = () => document.querySelector('a') as HTMLAnchorElement

  it('開啟時焦點先移到內嵌預覽以外的元素：焦點在 iframe 裡時按鍵送不到對話框，Esc 會沒有作用', async () => {
    await mountCustom(preview)
    expect(document.activeElement).toBe(link())
  })

  it('焦點由瀏覽器原生移出對話框時，頭尾的邊界把它送回另一端', async () => {
    await mountCustom(preview)
    const [start, end] = document.querySelectorAll<HTMLElement>('[data-dialog-focus-guard]')
    await act(async () => end.focus())
    expect(document.activeElement).toBe(frame())
    await act(async () => start.focus())
    expect(document.activeElement).toBe(byText('關閉'))
  })

  it('在下載連結按 Shift+Tab 交給瀏覽器移到內嵌預覽，不會被送到最後的「關閉」', async () => {
    await mountCustom(preview)
    link().focus()
    expect(pressTab(true)).toBe(false)
  })

  it('在最後一個元素按 Tab 回到內嵌預覽；在內嵌預覽按 Shift+Tab 到最後一個元素', async () => {
    await mountCustom(preview)
    byText('關閉').focus()
    expect(pressTab()).toBe(true)
    expect(document.activeElement).toBe(frame())
    expect(pressTab(true)).toBe(true)
    expect(document.activeElement).toBe(byText('關閉'))
  })

  it('tabindex 為負數的元素不算 Tab 循環的頭尾：排在它前面的「關閉」才是最後一個', async () => {
    await mountCustom(preview)
    byText('關閉').focus()
    expect(pressTab()).toBe(true)
    expect(document.activeElement).toBe(frame())
  })
})
