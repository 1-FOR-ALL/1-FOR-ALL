// @vitest-environment happy-dom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { createMemoryRouter, Outlet, RouterProvider } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { CurrentUserContext } from '../../auth/currentUserContext'
import { TopBarTabsContext } from '../../components/topBar/topBarTabsContext'
import { mockUsers } from '../../mocks/users'
import { fetchDirectory, fetchMessages, fetchRooms, postMessage, putRead } from './api'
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
const heading = () => document.querySelector('h2')?.textContent ?? ''
const row = (title: string) =>
  [...document.querySelectorAll('nav[aria-label="聊天室"] a')].find((entry) => entry.textContent?.includes(title))?.textContent ?? ''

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
const mine = (id: string, text: string): Message => ({ ...message(id, text), authorId: me.id })
const FAILED: Sent = { ok: false, error: '無法傳送訊息，請稍後再試。', unknown: false, roomGone: false }
const UNKNOWN: Sent = { ok: false, error: '無法確認訊息是否送出，請確認聊天室後再試。', unknown: true, roomGone: false }

function deferred() {
  let resolve!: (result: Sent) => void
  const promise = new Promise<Sent>((res) => void (resolve = res))
  return { promise, resolve }
}

const type = (value: string) =>
  act(async () => {
    const box = document.querySelector('textarea')!
    Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!.call(box, value)
    box.dispatchEvent(new Event('input', { bubbles: true }))
  })
const submit = () => act(async () => document.querySelector('form')!.requestSubmit())
const say = async (text: string) => {
  await type(text)
  await submit()
}
const press = (label: string) =>
  act(async () => [...document.querySelectorAll('button')].find((entry) => entry.getAttribute('aria-label') === label)!.click())
const sendButton = () => document.querySelector<HTMLButtonElement>('button[type="submit"]')!
/** 聊天室裡每一則訊息的文字（含標示） */
const entries = () => [...log().querySelectorAll('li')].map((entry) => entry.textContent ?? '')
const count = (text: string) => entries().filter((entry) => entry.includes(text)).length

beforeEach(() => {
  rooms.mockResolvedValue([room('2', '20'), room('1', '10')])
  messagesOf.mockResolvedValue({ messages: [message('10')], hasMore: false })
})

describe('後端模式：傳出的訊息立刻顯示', () => {
  // spectra-scenario: messages-api / 對方看得到我傳的訊息
  it('按下傳送就出現並標示「傳送中」、草稿清空、聊天室排到最上方；後端確認後標示消失', async () => {
    const response = deferred()
    send.mockReturnValueOnce(response.promise)
    await mount('/messages/chat/1')
    await say('午安')
    expect(entries().at(-1)).toContain('午安')
    expect(entries().at(-1)).toContain('傳送中')
    expect(document.querySelector('textarea')!.value).toBe('')
    expect(document.querySelector('nav[aria-label="聊天室"] a')!.textContent).toContain('聊天室 1')
    expect(row('聊天室 1')).toContain('午安')
    expect(send).toHaveBeenCalledWith('1', '午安', undefined, expect.any(String))

    await act(async () => response.resolve({ ok: true, message: mine('11', '午安') }))
    await wait()
    expect(count('午安')).toBe(1)
    expect(log().textContent).not.toContain('傳送中')
  })

  // spectra-scenario: messages-api / 等待回應時可以連續傳送
  it('等待回應時輸入框與傳送按鈕不停用，可以接著傳下一則，順序照送出的順序', async () => {
    const first = deferred()
    send.mockReturnValueOnce(first.promise)
    await mount('/messages/chat/1')
    await say('第一則')
    expect(document.querySelector('textarea')!.readOnly).toBe(false)
    await type('第二則')
    expect(sendButton().disabled).toBe(false)
    await submit()
    expect(
      entries()
        .slice(-2)
        .map((entry) => entry.replace('傳送中', '')),
    ).toEqual(['第一則', '第二則'])
    expect(count('傳送中')).toBe(2)
    expect(send).toHaveBeenCalledTimes(1)

    send.mockResolvedValueOnce({ ok: true, message: mine('12', '第二則') })
    await act(async () => first.resolve({ ok: true, message: mine('11', '第一則') }))
    await wait()
    expect(send).toHaveBeenCalledTimes(2)
    expect(send).toHaveBeenLastCalledWith('1', '第二則', undefined, expect.any(String))
    expect(log().textContent).not.toContain('傳送中')
    expect(entries().slice(-2)).toEqual([expect.stringContaining('第一則'), expect.stringContaining('第二則')])
  })

  it('超過字數的內容不送出也不顯示', async () => {
    await mount('/messages/chat/1')
    await type('字'.repeat(5001))
    await submit()
    expect(send).not.toHaveBeenCalled()
    expect(log().textContent).not.toContain('傳送中')
  })

  // spectra-scenario: messages-api / 傳送失敗的訊息留在聊天室並可以重新傳送
  it('後端回應 500：訊息留在最下方並標示「未送出」與原因，可以重新傳送', async () => {
    send.mockResolvedValueOnce(FAILED)
    await mount('/messages/chat/1')
    await say('午安')
    await wait()
    expect(entries().at(-1)).toContain('午安')
    expect(entries().at(-1)).toContain('未送出：無法傳送訊息，請稍後再試。')
    expect(document.querySelector('textarea')!.value).toBe('')

    send.mockResolvedValueOnce({ ok: true, message: mine('11', '午安') })
    await press('重新傳送：午安')
    await wait()
    expect(send).toHaveBeenCalledTimes(2)
    expect(send).toHaveBeenLastCalledWith('1', '午安', undefined, expect.any(String))
    expect(count('午安')).toBe(1)
    expect(log().textContent).not.toContain('未送出')
  })

  it('按「刪除」後未送出的訊息從畫面消失，不再送', async () => {
    send.mockResolvedValueOnce(FAILED)
    await mount('/messages/chat/1')
    await say('午安')
    await wait()
    await press('刪除：午安')
    expect(count('午安')).toBe(0)
    expect(send).toHaveBeenCalledTimes(1)
  })

  // spectra-scenario: messages-api / 傳送失敗的訊息留在聊天室並可以重新傳送 / 後端回應與提示的對應
  it.each<[string, Sent, string]>([
    ['狀態 0', UNKNOWN, '無法確認是否送出'],
    [
      '400',
      { ok: false, error: '訊息內容不符合規定，請修改後再試。', unknown: false, roomGone: false },
      '未送出：訊息內容不符合規定，請修改後再試。',
    ],
    ['401', { ok: false, error: '', unknown: false, roomGone: false }, '未送出'],
    ['其他', FAILED, '未送出：無法傳送訊息，請稍後再試。'],
  ])('後端回應 %s 時這則訊息的標示', async (_name, result, label) => {
    send.mockResolvedValue(result)
    await mount('/messages/chat/1')
    await say('午安')
    // 狀態 0 會先自動重送 3 次（2、5、10 秒）才標示
    await wait(17_000)
    const entry = entries().at(-1)!
    expect(entry).toContain('午安')
    expect(entry).toContain(label)
    expect(entry).toContain('重新傳送')
    expect(entry).toContain('刪除')
    expect(document.querySelector('[role="alert"]')?.textContent ?? '').not.toContain('午安')
  })

  // spectra-scenario: messages-api / 一則失敗不影響後面的訊息
  it('連續送出兩則、第一則失敗：第二則照常送出，第一則留在最下方', async () => {
    const first = deferred()
    send.mockReturnValueOnce(first.promise).mockResolvedValueOnce({ ok: true, message: mine('11', '乙') })
    await mount('/messages/chat/1')
    await say('甲')
    await say('乙')
    await act(async () => first.resolve(FAILED))
    await wait()
    expect(entries().slice(-2)).toEqual([expect.stringMatching(/^(?!.*未送出).*乙/), expect.stringContaining('甲未送出')])
  })

  // spectra-scenario: messages-api / 聊天室已不存在時清除還沒送出的訊息
  it('後端回應 404：頁面上方標出聊天室名稱，別的聊天室看不到那則訊息', async () => {
    send.mockResolvedValueOnce({ ok: false, error: '這個聊天室已不存在，或你已不是成員。', unknown: false, roomGone: true })
    await mount('/messages/chat/1')
    rooms.mockResolvedValue([room('2', '20')])
    await say('給一的訊息')
    await wait()
    expect(document.body.textContent).toContain('聊天室「聊天室 1」已不存在，或你已不是成員。')
    expect(row('聊天室 1')).toBe('')
    expect(log()?.textContent ?? '').not.toContain('給一的訊息')
  })
})

describe('後端模式：連不上或逾時的訊息', () => {
  // spectra-scenario: messages-api / 第一次逾時、自動重送成功
  it('第一次逾時：維持「傳送中」，自動重送成功後只出現一次，從頭到尾沒有「無法確認是否送出」', async () => {
    send.mockResolvedValueOnce(UNKNOWN).mockResolvedValueOnce({ ok: true, message: mine('11', '收到了嗎') })
    await mount('/messages/chat/1')
    await say('收到了嗎')
    await wait(1_000)
    expect(entries().at(-1)).toContain('收到了嗎傳送中')
    expect(log().textContent).not.toContain('無法確認是否送出')
    await wait(1_000)
    expect(send).toHaveBeenCalledTimes(2)
    expect(count('收到了嗎')).toBe(1)
    expect(log().textContent).not.toContain('傳送中')
    expect(log().textContent).not.toContain('無法確認是否送出')
  })

  // spectra-scenario: messages-api / 一直連不上
  // spectra-scenario: messages-api / 不再顯示可能重複的提醒
  it('一直連不上：送 4 次後標示「無法確認是否送出」，可以重新傳送或刪除，沒有可能重複的提醒', async () => {
    send.mockResolvedValue(UNKNOWN)
    await mount('/messages/chat/1')
    await say('收到了嗎')
    await wait(16_000)
    expect(entries().at(-1)).toContain('收到了嗎傳送中')
    await wait(1_000)
    expect(send).toHaveBeenCalledTimes(4)
    expect(entries().at(-1)).toContain('收到了嗎無法確認是否送出')
    expect(document.body.textContent).not.toContain('可能已送出')
    expect(document.querySelector('[aria-label="刪除：收到了嗎"]')).not.toBeNull()

    send.mockResolvedValue({ ok: true, message: mine('11', '收到了嗎') })
    await press('重新傳送：收到了嗎')
    await wait()
    expect(send).toHaveBeenCalledTimes(5)
    expect(new Set(send.mock.calls.map((call) => call[3])).size).toBe(1)
    expect(count('收到了嗎')).toBe(1)
    expect(log().textContent).not.toContain('無法確認是否送出')
  })

  it('連續傳兩則「好」、第一則一直連不上而第二則成功：一則已送出，另一則維持標示', async () => {
    await mount('/messages/chat/1')
    let firstKey: string | undefined
    send.mockImplementation(async (_id, _text, _file, key) => {
      firstKey ??= key
      return key === firstKey ? UNKNOWN : { ok: true, message: mine('11', '好') }
    })
    await say('好')
    await say('好')
    // 第二則排在第一則後面，等第一則 4 次都沒有結果才送出
    await wait(17_000)
    const last = entries().slice(-2)
    expect(last[0]).not.toContain('無法確認是否送出')
    expect(last[1]).toContain('好無法確認是否送出')
    expect(send).toHaveBeenCalledTimes(5)
  })
})

describe('後端模式：還沒送出的訊息只留在目前的頁面', () => {
  // spectra-scenario: messages-api / 換人登入後看不到前一位還沒送出的訊息
  it('換人登入後，前一位未送出的訊息不會出現', async () => {
    send.mockResolvedValueOnce(FAILED)
    await mount('/messages/chat/1')
    await say('甲的訊息')
    await wait()
    expect(log().textContent).toContain('甲的訊息')

    rooms.mockResolvedValue([{ ...room('1', '10'), memberIds: [other.id, me.id], settings: { [other.id]: { muted: false } } }])
    await mount('/messages/chat/1', other)
    await wait()
    expect(heading()).toContain('聊天室 1')
    expect(document.body.textContent).not.toContain('甲的訊息')
  })
})
