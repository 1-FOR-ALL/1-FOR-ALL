// @vitest-environment happy-dom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { createMemoryRouter, Outlet, RouterProvider } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { CurrentUserContext } from '../../auth/currentUserContext'
import { TopBarTabsContext } from '../../components/topBar/topBarTabsContext'
import { mockUsers } from '../../mocks/users'
import {
  fetchAttachmentUrl,
  fetchDirectory,
  fetchMessages,
  fetchPinned,
  fetchRooms,
  postMessage,
  putPin,
  putRead,
  searchRoomMessages,
} from './api'
import { ApiMessagesProvider } from './ApiMessagesProvider'
import type { Message, Room } from './messagesData'
import { MessagesPage } from './MessagesPage'

/** 後端模式下頁面與資料層接在一起的行為：只把 api.ts 換成假的 */

// 即時通知另有專門的測試；這裡不連線，清單照定時重新讀取
vi.mock('./realtime', () => ({ connectRealtime: () => () => undefined }))
vi.mock('./api', async (importActual) => ({
  ...(await importActual<typeof import('./api')>()),
  fetchRooms: vi.fn(),
  fetchMessages: vi.fn(),
  fetchDirectory: vi.fn(),
  postMessage: vi.fn(),
  fetchAttachmentUrl: vi.fn(),
  fetchPinned: vi.fn(),
  searchRoomMessages: vi.fn(),
  putPin: vi.fn(),
  postDirect: vi.fn(),
  putRead: vi.fn(),
  putMute: vi.fn(),
}))

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const rooms = vi.mocked(fetchRooms)
const messagesOf = vi.mocked(fetchMessages)
const read = vi.mocked(putRead)
const send = vi.mocked(postMessage)

const [me, other] = mockUsers
const AT = '2026-12-30T01:00:00.000Z'

const message = (id: string, text = `訊息 ${id}`): Message => ({ id, authorId: other.id, authorName: '同事', text, sentAt: AT })

function room(id: string, last: string, unread = 0): Room {
  return {
    id,
    title: `聊天室 ${id}`,
    kind: 'group',
    memberIds: [me.id, other.id],
    messages: [],
    settings: { [me.id]: { muted: false } },
    unread,
    lastMessage: { id: last, text: `訊息 ${last}`, sentAt: AT },
  }
}

let root: Root

async function mount(path: string, user = me) {
  const router = createMemoryRouter(
    [
      {
        path: '/messages',
        element: <Outlet />,
        children: [
          { index: true, element: <MessagesPage /> },
          { path: 'chat/:roomId', element: <MessagesPage /> },
        ],
      },
    ],
    { initialEntries: [path] },
  )
  await act(async () => {
    root.render(
      <CurrentUserContext.Provider value={{ currentUser: user, setCurrentUserId: () => {} }}>
        <TopBarTabsContext.Provider value={{ tabs: null, setTabs: () => {} }}>
          <ApiMessagesProvider>
            <RouterProvider router={router} />
          </ApiMessagesProvider>
        </TopBarTabsContext.Provider>
      </CurrentUserContext.Provider>,
    )
  })
  await wait()
  return router
}

const wait = (ms = 0) => act(async () => void (await vi.advanceTimersByTimeAsync(ms)))
const log = () => document.querySelector<HTMLDivElement>('[role="log"]')!

beforeEach(() => {
  vi.useFakeTimers()
  vi.mocked(fetchDirectory).mockResolvedValue([])
  read.mockResolvedValue(true)
  root = createRoot(document.body.appendChild(document.createElement('div')))
})

afterEach(async () => {
  await act(async () => root.unmount())
  document.body.replaceChildren()
  vi.useRealTimers()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  for (const mock of [rooms, messagesOf, read, send, vi.mocked(fetchDirectory)]) mock.mockReset()
})

type Sent = Awaited<ReturnType<typeof postMessage>>
const link = vi.mocked(fetchAttachmentUrl)
const pin = vi.mocked(putPin)
const pinnedOf = vi.mocked(fetchPinned)
const search = vi.mocked(searchRoomMessages)
const mine = (id: string, text: string, extra: Partial<Message> = {}): Message => ({ ...message(id, text), authorId: me.id, ...extra })
const button = (name: string, container: ParentNode = document) =>
  [...container.querySelectorAll('button')].find((entry) => (entry.getAttribute('aria-label') ?? entry.textContent?.trim()) === name)
const click = (name: string) => act(async () => button(name)!.click())
const dialog = () => document.querySelector<HTMLElement>('[role="dialog"]')
const entries = () => [...log().querySelectorAll('li')].map((entry) => entry.textContent ?? '')

async function sendAttachment(file: File) {
  await click('加入附件')
  const input = document.querySelector<HTMLInputElement>('input[type="file"]')!
  Object.defineProperty(input, 'files', { value: [file] })
  await act(async () => input.dispatchEvent(new Event('change', { bubbles: true })))
  await click('傳送附件')
  await wait()
}

/** 測試用假計時器，瀏覽器的讀檔不會完成：換成立刻讀完的版本（附件視窗只需要知道讀得到） */
class InstantReader {
  onload: (() => void) | null = null
  onerror: (() => void) | null = null
  readAsArrayBuffer() {
    queueMicrotask(() => this.onload?.())
  }
  abort() {}
}

beforeEach(() => {
  vi.stubGlobal('FileReader', InstantReader)
  rooms.mockResolvedValue([room('1', '10'), room('2', '20')])
  messagesOf.mockResolvedValue({ messages: [message('10')], hasMore: false })
})

afterEach(() => {
  for (const mock of [link, pin, pinnedOf, search]) mock.mockReset()
})

describe('後端模式：傳送附件', () => {
  let photo: File
  beforeEach(() => {
    photo = new File(['abc'], '合照.png', { type: 'image/png' })
  })

  // spectra-scenario: messages-api / 傳送圖片
  it('確認傳送後視窗關閉，檔名立刻出現並標示「傳送中」；後端確認後變成可以按的附件', async () => {
    let finish!: (result: Sent) => void
    send.mockReturnValueOnce(new Promise((resolve) => void (finish = resolve)))
    await mount('/messages/chat/1')
    await sendAttachment(photo)
    expect(dialog()).toBeNull()
    expect(entries().at(-1)).toContain('合照.png')
    expect(entries().at(-1)).toContain('傳送中')
    expect(send).toHaveBeenCalledWith('1', '', photo, expect.any(String))
    expect(button('加入附件')).toBeDefined()

    const file = { name: '合照.png', mimeType: 'image/png', size: 3 }
    await act(async () => finish({ ok: true, message: mine('11', '', { file }) }))
    await wait()
    expect(log().textContent).not.toContain('傳送中')
    expect([...log().querySelectorAll('button')].some((entry) => entry.textContent === '合照.png')).toBe(true)
  })

  it('文字草稿和附件一起送出，送出後兩者都清空', async () => {
    send.mockReturnValueOnce(new Promise(() => {}))
    await mount('/messages/chat/1')
    await act(async () => {
      const box = document.querySelector('textarea')!
      Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!.call(box, '看這張')
      box.dispatchEvent(new Event('input', { bubbles: true }))
    })
    await sendAttachment(photo)
    expect(send).toHaveBeenCalledWith('1', '看這張', photo, expect.any(String))
    expect(document.querySelector('textarea')!.value).toBe('')
    expect(button('加入附件')).toBeDefined()
  })

  // spectra-scenario: messages-api / 後端拒絕附件
  // spectra-scenario: messages-api / 後端拒絕附件 / 附件的後端回應與提示
  it.each([
    ['413', '檔案超過大小上限（影片 20 MB、其他檔案 10 MB）。'],
    ['400 VIDEO_TOO_LONG', '影片超過 1 分鐘。'],
  ])('後端回應 %s：那則訊息標示未送出與原因', async (_name, error) => {
    send.mockResolvedValueOnce({ ok: false, error, unknown: false, roomGone: false })
    await mount('/messages/chat/1')
    await sendAttachment(photo)
    expect(entries().at(-1)).toContain('合照.png')
    expect(entries().at(-1)).toContain(`未送出：${error}`)
  })

  it('超過 10 MB 的檔案在送出前就擋下', async () => {
    await mount('/messages/chat/1')
    const big = new File(['x'], '大檔.zip', { type: 'application/zip' })
    Object.defineProperty(big, 'size', { value: 10 * 1024 * 1024 + 1 })
    await click('加入附件')
    const input = document.querySelector<HTMLInputElement>('input[type="file"]')!
    Object.defineProperty(input, 'files', { value: [big] })
    await act(async () => input.dispatchEvent(new Event('change', { bubbles: true })))
    expect(dialog()!.textContent).toContain('檔案超過 10 MB')
    expect(button('傳送附件')!.disabled).toBe(true)
    expect(send).not.toHaveBeenCalled()
  })
})

describe('後端模式：預覽與下載附件', () => {
  const withFile = (name: string, mimeType: string) => {
    messagesOf.mockResolvedValue({ messages: [message('10'), { ...message('11', ''), file: { name, mimeType, size: 3 } }], hasMore: false })
    rooms.mockResolvedValue([room('1', '11'), room('2', '20')])
  }

  // spectra-scenario: messages-api / 預覽圖片
  it('圖片：預覽視窗顯示圖片與「下載附件」', async () => {
    withFile('合照.png', 'image/png')
    link.mockResolvedValue({ url: 'https://files.example.com/a?sig=1', inline: true })
    await mount('/messages/chat/1')
    await click('合照.png')
    await wait()
    expect(link).toHaveBeenCalledWith('1', '11', true)
    expect(dialog()!.querySelector('img')?.getAttribute('src')).toBe('https://files.example.com/a?sig=1')
    expect(button('下載附件', dialog()!)).toBeDefined()
  })

  // spectra-scenario: messages-api / 不能預覽的檔案
  it('後端不允許預覽的檔案：只顯示檔名與「下載附件」', async () => {
    withFile('報表.xlsx', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet')
    link.mockResolvedValue({ url: 'https://files.example.com/b?sig=1', inline: false })
    await mount('/messages/chat/1')
    await click('報表.xlsx')
    await wait()
    expect(dialog()!.textContent).toContain('報表.xlsx')
    expect(dialog()!.querySelector('img, video, object')).toBeNull()
    expect(button('下載附件', dialog()!)).toBeDefined()
  })

  it('按「下載附件」時用 inline=false 再取一次網址，交給瀏覽器下載', async () => {
    withFile('合照.png', 'image/png')
    link.mockResolvedValueOnce({ url: 'https://files.example.com/a?sig=1', inline: true })
    await mount('/messages/chat/1')
    await click('合照.png')
    await wait()
    const opened: string[] = []
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
      opened.push(this.href)
    })
    link.mockResolvedValueOnce({ url: 'https://files.example.com/a?download=1', inline: false })
    await click('下載附件')
    await wait()
    expect(link).toHaveBeenLastCalledWith('1', '11', false)
    expect(opened).toEqual(['https://files.example.com/a?download=1'])
  })

  // spectra-scenario: messages-api / 每次開啟都重新取得網址
  it('關閉後再開一次同一個附件：重新向後端取得網址', async () => {
    withFile('合照.png', 'image/png')
    link.mockResolvedValueOnce({ url: 'https://files.example.com/a?sig=1', inline: true })
    await mount('/messages/chat/1')
    await click('合照.png')
    await wait()
    await click('關閉預覽')
    link.mockResolvedValueOnce({ url: 'https://files.example.com/a?sig=2', inline: true })
    await click('合照.png')
    await wait()
    expect(link).toHaveBeenCalledTimes(2)
    expect(dialog()!.querySelector('img')?.getAttribute('src')).toBe('https://files.example.com/a?sig=2')
  })

  // spectra-scenario: messages-api / 取得網址失敗
  it('取得網址失敗：顯示提示', async () => {
    withFile('合照.png', 'image/png')
    link.mockResolvedValue(null)
    await mount('/messages/chat/1')
    await click('合照.png')
    await wait()
    expect(dialog()!.textContent).toContain('無法開啟附件，請稍後再試。')
    expect(dialog()!.querySelector('img')).toBeNull()
  })
})

describe('後端模式：釘選訊息', () => {
  const pinnedArea = () => document.querySelector('section[aria-label="釘選訊息"]')
  const withPins = (ids: string[]): Room => ({ ...room('1', '10'), pinnedIds: ids })

  // spectra-scenario: messages-api / 釘選的訊息不在已讀取的訊息裡
  it('釘選區顯示還沒讀進畫面的釘選訊息', async () => {
    rooms.mockResolvedValue([withPins(['3'])])
    pinnedOf.mockResolvedValue([message('3', '週五交報告')])
    await mount('/messages/chat/1')
    expect(log().textContent).not.toContain('週五交報告')
    expect(pinnedArea()?.textContent).toContain('週五交報告')
    // 發送者用後端給的姓名，不是用員工編號去查示範資料
    expect(pinnedArea()?.textContent).toContain('同事：')
  })

  // spectra-scenario: messages-api / 釘選後所有成員都看得到
  it('釘選一則訊息：呼叫後端並立刻出現在釘選區；別人釘選的在重新讀取後出現', async () => {
    rooms.mockResolvedValue([withPins([])])
    await mount('/messages/chat/1')
    expect(pinnedArea()).toBeNull()
    pin.mockResolvedValue({ ok: true, value: undefined })
    rooms.mockResolvedValue([withPins(['10'])])
    pinnedOf.mockResolvedValue([message('10')])
    await click('訊息操作：訊息 10')
    await click('釘選這則訊息')
    await wait()
    expect(pin).toHaveBeenCalledWith('1', '10', true)
    expect(pinnedArea()?.textContent).toContain('訊息 10')

    // 另一位成員又釘了一則更早的訊息
    rooms.mockResolvedValue([withPins(['3', '10'])])
    pinnedOf.mockResolvedValue([message('3', '週五交報告'), message('10')])
    await wait(5_000)
    expect(pinnedArea()?.textContent).toContain('週五交報告')
  })

  // spectra-scenario: messages-api / 取消釘選
  it('取消釘選唯一一則：釘選區消失', async () => {
    rooms.mockResolvedValue([withPins(['10'])])
    pinnedOf.mockResolvedValue([message('10')])
    await mount('/messages/chat/1')
    expect(pinnedArea()).not.toBeNull()
    pin.mockResolvedValue({ ok: true, value: undefined })
    rooms.mockResolvedValue([withPins([])])
    await click('訊息操作：訊息 10')
    await click('取消釘選')
    await wait()
    expect(pin).toHaveBeenCalledWith('1', '10', false)
    expect(pinnedArea()).toBeNull()
  })

  it('還沒送出的訊息沒有釘選的操作', async () => {
    send.mockReturnValueOnce(new Promise(() => {}))
    await mount('/messages/chat/1')
    await act(async () => {
      const box = document.querySelector('textarea')!
      Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!.call(box, '還在路上')
      box.dispatchEvent(new Event('input', { bubbles: true }))
    })
    await act(async () => document.querySelector('form')!.requestSubmit())
    expect(log().textContent).toContain('還在路上')
    expect(button('訊息操作：還在路上')).toBeUndefined()
    expect(button('訊息操作：訊息 10')).toBeDefined()
  })
})

describe('後端模式：搜尋訊息', () => {
  type Found = Awaited<ReturnType<typeof searchRoomMessages>>
  const results = () => [...dialog()!.querySelectorAll('li button')].map((entry) => entry.textContent ?? '')

  async function openSearch() {
    await mount('/messages/chat/1')
    await click('搜尋聊天訊息')
  }

  async function type(value: string) {
    const input = dialog()!.querySelector<HTMLInputElement>('input[type="search"]')!
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, value)
      input.dispatchEvent(new Event('input', { bubbles: true }))
    })
  }

  // spectra-scenario: messages-api / 找到還沒讀進畫面的舊訊息
  it('停止輸入 300 毫秒後才向後端搜尋，列出還沒讀進畫面的舊訊息', async () => {
    search.mockResolvedValue({ messages: [message('3', '合約草稿')], hasMore: false })
    await openSearch()
    await type('  合約 ')
    await wait(299)
    expect(search).not.toHaveBeenCalled()
    await wait(1)
    expect(search).toHaveBeenCalledWith('1', '合約', undefined)
    expect(results()).toEqual(['同事合約草稿'])
    expect(log().textContent).not.toContain('合約草稿')
  })

  it('只有空白時不送出請求', async () => {
    await openSearch()
    await type('   ')
    await wait(1000)
    expect(search).not.toHaveBeenCalled()
  })

  // spectra-scenario: messages-api / 沒有符合的訊息
  it('後端回傳 0 則：顯示「找不到符合的訊息」', async () => {
    search.mockResolvedValue({ messages: [], hasMore: false })
    await openSearch()
    await type('不存在')
    await wait(300)
    expect(dialog()!.textContent).toContain('找不到符合的訊息')
  })

  // spectra-scenario: messages-api / 較早的搜尋比較晚回來
  it('較早送出的搜尋比較晚回來：顯示的是後來那次的結果', async () => {
    let finishFirst!: (page: Found) => void
    search.mockReturnValueOnce(new Promise((resolve) => void (finishFirst = resolve)))
    search.mockResolvedValueOnce({ messages: [message('5', '合約定稿')], hasMore: false })
    await openSearch()
    await type('合')
    await wait(300)
    await type('合約')
    await wait(300)
    expect(results()).toEqual(['同事合約定稿'])
    await act(async () => finishFirst({ messages: [message('4', '合作案')], hasMore: false }))
    expect(results()).toEqual(['同事合約定稿'])
  })

  // spectra-scenario: messages-api / 載入更多結果
  it('結果由新到舊；「載入更多結果」用最舊一則的 id 當 before，接在下方', async () => {
    search.mockResolvedValueOnce({ messages: [message('8', '合約 A'), message('9', '合約 B')], hasMore: true })
    await openSearch()
    await type('合約')
    await wait(300)
    expect(results()).toEqual(['同事合約 B', '同事合約 A'])
    search.mockResolvedValueOnce({ messages: [message('6', '合約 C')], hasMore: false })
    await click('載入更多結果')
    expect(search).toHaveBeenLastCalledWith('1', '合約', '8')
    expect(results()).toEqual(['同事合約 B', '同事合約 A', '同事合約 C'])
    expect(button('載入更多結果')).toBeUndefined()
  })

  it('載入更多結果還沒回來就改了關鍵字，再改回來：按鈕可以再按', async () => {
    search.mockResolvedValueOnce({ messages: [message('9', '合約 B')], hasMore: true })
    await openSearch()
    await type('合約')
    await wait(300)
    let finishMore!: (page: Found) => void
    search.mockReturnValueOnce(new Promise((resolve) => void (finishMore = resolve)))
    await click('載入更多結果')
    search.mockResolvedValue({ messages: [message('9', '合約 B')], hasMore: true })
    await type('合約書')
    await wait(300)
    await act(async () => finishMore({ messages: [message('6', '合約 C')], hasMore: false }))
    await type('合約')
    await wait(300)
    expect(results()).toEqual(['同事合約 B'])
    expect(button('載入更多結果')!.disabled).toBe(false)
  })

  it('搜尋失敗：顯示提示；關鍵字最多 100 字', async () => {
    search.mockResolvedValue(null)
    await openSearch()
    await type('字'.repeat(120))
    await wait(300)
    expect(search).toHaveBeenCalledWith('1', '字'.repeat(100), undefined)
    expect(dialog()!.textContent).toContain('無法搜尋訊息，請稍後再試。')
  })
})

describe('後端模式：跳到還沒讀進來的訊息', () => {
  async function openResult() {
    messagesOf.mockResolvedValueOnce({ messages: [message('300')], hasMore: true })
    rooms.mockResolvedValue([room('1', '300'), room('2', '20')])
    search.mockResolvedValue({ messages: [message('180', '合約草稿')], hasMore: false })
    await mount('/messages/chat/1')
    await click('搜尋聊天訊息')
    const input = dialog()!.querySelector<HTMLInputElement>('input[type="search"]')!
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, '合約')
      input.dispatchEvent(new Event('input', { bubbles: true }))
    })
    await wait(300)
    messagesOf.mockClear()
  }
  const clickResult = () => act(async () => dialog()!.querySelector<HTMLButtonElement>('li button')!.click())

  // spectra-scenario: messages-api / 點選較早的搜尋結果
  it('點選較早的搜尋結果：往前讀 2 次後那則訊息出現在聊天室並標示出來', async () => {
    await openResult()
    messagesOf.mockResolvedValueOnce({ messages: [message('200'), message('299')], hasMore: true })
    messagesOf.mockResolvedValueOnce({ messages: [message('180', '合約草稿'), message('199')], hasMore: true })
    await clickResult()
    await wait()
    expect(dialog()).toBeNull()
    expect(messagesOf).toHaveBeenCalledTimes(2)
    const target = [...log().querySelectorAll('li')].find((entry) => entry.textContent?.includes('合約草稿'))
    expect(target?.querySelector('.outline-teal-600')).not.toBeNull()
    expect(document.body.textContent).not.toContain('這則訊息太早')
  })

  // spectra-scenario: messages-api / 訊息太早
  it('往前讀 20 次仍沒讀到：顯示提示，沒有訊息被標示', async () => {
    await openResult()
    const view = log()
    Object.defineProperty(view, 'scrollHeight', { get: () => view.querySelectorAll('li').length * 100 })
    view.scrollTop = 50
    await act(async () => view.dispatchEvent(new Event('scroll')))
    messagesOf.mockImplementation(async (_id, options) => ({ messages: [message(String(Number(options?.before) - 1))], hasMore: true }))
    await clickResult()
    await wait()
    expect(messagesOf).toHaveBeenCalledTimes(20)
    expect(document.body.textContent).toContain('這則訊息太早，無法直接跳到。')
    expect(log().querySelector('.outline-teal-600')).toBeNull()
    // 上方多了 20 則（每則高 100）：原本看到的位置不變
    expect(log().scrollTop).toBe(50 + 20 * 100)
  })

  it('讀取失敗：顯示提示', async () => {
    await openResult()
    messagesOf.mockRejectedValueOnce(new Error('x'))
    await clickResult()
    await wait()
    expect(document.body.textContent).toContain('無法載入更早的訊息，請稍後再試。')
  })
})
