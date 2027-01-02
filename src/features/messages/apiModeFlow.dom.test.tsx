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

async function mount(path: string) {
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
      <CurrentUserContext.Provider value={{ currentUser: me, setCurrentUserId: () => {} }}>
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

describe('後端模式：開著的聊天室回報已讀', () => {
  // spectra-scenario: messages-api / 開啟聊天室後未讀數歸零
  it('訊息少到不用捲動的聊天室：訊息讀進來後就回報，之後收到新訊息也回報', async () => {
    rooms.mockResolvedValue([room('1', '11', 2)])
    messagesOf.mockResolvedValue({ messages: [message('10'), message('11')], hasMore: false })
    await mount('/messages/chat/1')
    expect(read).toHaveBeenCalledTimes(1)
    expect(read).toHaveBeenCalledWith('1', '11')
    expect(row('聊天室 1')).not.toContain('則未讀訊息')

    // 開著的時候對方又傳了一則：清單的未讀數先到，訊息補抓回來後才回報新的一則
    rooms.mockResolvedValue([room('1', '12', 1)])
    messagesOf.mockResolvedValue({ messages: [message('12')], hasMore: false })
    await wait(5_000)
    expect(read).toHaveBeenCalledTimes(2)
    expect(read).toHaveBeenLastCalledWith('1', '12')
    expect(row('聊天室 1')).not.toContain('則未讀訊息')
  })

  // spectra-scenario: messages-api / 沒有捲到最底時不回報
  it('沒有捲在最底時不回報，捲回最底後才回報', async () => {
    rooms.mockResolvedValue([room('1', '11')])
    messagesOf.mockResolvedValue({ messages: [message('10'), message('11')], hasMore: false })
    await mount('/messages/chat/1')
    expect(read).not.toHaveBeenCalled()

    const timeline = log()
    Object.defineProperties(timeline, { scrollHeight: { value: 1000 }, clientHeight: { value: 300 } })
    timeline.scrollTop = 200
    await act(async () => void timeline.dispatchEvent(new Event('scroll')))

    rooms.mockResolvedValue([room('1', '12', 1)])
    messagesOf.mockResolvedValue({ messages: [message('12')], hasMore: false })
    await wait(5_000)
    expect(read).not.toHaveBeenCalled()
    expect(row('聊天室 1')).toContain('1 則未讀訊息')

    timeline.scrollTop = 700
    await act(async () => void timeline.dispatchEvent(new Event('scroll')))
    expect(read).toHaveBeenCalledWith('1', '12')
    expect(row('聊天室 1')).not.toContain('則未讀訊息')
  })
})

describe('後端模式：網址沒有指定聊天室', () => {
  it('寬畫面右側顯示的預設聊天室看得到最新訊息時回報已讀', async () => {
    rooms.mockResolvedValue([room('1', '11', 1)])
    messagesOf.mockResolvedValue({ messages: [message('10'), message('11')], hasMore: false })
    await mount('/messages')
    expect(read).toHaveBeenCalledTimes(1)
    expect(read).toHaveBeenCalledWith('1', '11')
    expect(row('聊天室 1')).not.toContain('則未讀訊息')
  })

  it('窄畫面只顯示聊天室列表時不回報，聊天區顯示出來後才回報', async () => {
    let displayed = false
    vi.spyOn(HTMLElement.prototype, 'checkVisibility').mockImplementation(() => displayed)
    const resized: (() => void)[] = []
    vi.stubGlobal(
      'ResizeObserver',
      class {
        constructor(callback: () => void) {
          resized.push(callback)
        }
        observe() {}
        disconnect() {}
      },
    )
    rooms.mockResolvedValue([room('1', '11', 1)])
    messagesOf.mockResolvedValue({ messages: [message('10'), message('11')], hasMore: false })
    await mount('/messages')
    await wait(5_000)
    expect(read).not.toHaveBeenCalled()
    expect(row('聊天室 1')).toContain('1 則未讀訊息')

    // 視窗拉寬，聊天區從隱藏變成顯示
    displayed = true
    await act(async () => resized.forEach((notify) => notify()))
    expect(read).toHaveBeenCalledTimes(1)
    expect(read).toHaveBeenCalledWith('1', '11')
  })

  it('分頁在背景或視窗蓋住聊天區時，預設聊天室不回報', async () => {
    const visibility = vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden')
    rooms.mockResolvedValue([room('1', '11', 1)])
    messagesOf.mockResolvedValue({ messages: [message('10'), message('11')], hasMore: false })
    await mount('/messages')
    expect(read).not.toHaveBeenCalled()

    // 回到前景之前先開啟「加入好友」視窗
    const friend = [...document.querySelectorAll('button')].find((entry) => entry.textContent?.includes('加入好友'))!
    await act(async () => friend.click())
    visibility.mockReturnValue('visible')
    await act(async () => void document.dispatchEvent(new Event('visibilitychange')))
    await wait()
    expect(read).not.toHaveBeenCalled()
  })

  it('清單重新排序後，畫面上的聊天室不會被換掉', async () => {
    rooms.mockResolvedValue([room('1', '10'), room('2', '20')])
    messagesOf.mockResolvedValue({ messages: [message('10')], hasMore: false })
    await mount('/messages')
    expect(heading()).toContain('聊天室 1')

    // 另一個聊天室來了新訊息，後端把它排到最前面
    rooms.mockResolvedValue([room('2', '21', 1), room('1', '10')])
    await wait(5_000)
    expect(row('聊天室 2')).toContain('1 則未讀訊息')
    expect(heading()).toContain('聊天室 1')
    expect(messagesOf.mock.calls.every(([id]) => id === '1')).toBe(true)
  })
})

describe('後端模式：傳送結果不明的標示', () => {
  const type = (value: string) =>
    act(async () => {
      const box = document.querySelector('textarea')!
      Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!.call(box, value)
      box.dispatchEvent(new Event('input', { bubbles: true }))
    })
  const press = (name: string) =>
    act(async () => [...document.querySelectorAll('button')].find((entry) => entry.textContent?.trim().includes(name))!.click())
  const UNKNOWN = '無法確認訊息是否送出，請確認聊天室後再試。'
  /** 聊天室裡那則訊息上的標示 */
  const LABEL = '無法確認是否送出'

  it('只顯示在送出的那個聊天室，切換聊天室與開關視窗後仍在', async () => {
    rooms.mockResolvedValue([room('1', '10'), room('2', '20')])
    messagesOf.mockResolvedValue({ messages: [message('10')], hasMore: false })
    let finish!: (result: Awaited<ReturnType<typeof postMessage>>) => void
    const unknown = { ok: false as const, error: UNKNOWN, unknown: true, roomGone: false }
    // 給 A 的訊息一直連不上；給 B 的會成功
    send.mockImplementation(async (id, text) => (id === '2' ? { ok: true, message: { ...message('21', text), authorId: me.id } } : unknown))
    send.mockReturnValueOnce(new Promise((resolve) => void (finish = resolve)))
    const router = await mount('/messages/chat/1')
    await type('給 A 的訊息')
    await act(async () => document.querySelector('form')!.requestSubmit())

    // 回應還沒回來就切到另一個聊天室，之後才收到連線逾時；自動重送 3 次（2、5、10 秒）都沒有結果
    await act(async () => void router.navigate('/messages/chat/2'))
    await wait()
    expect(heading()).toContain('聊天室 2')
    await act(async () => finish(unknown))
    await wait(17_000)
    expect(send).toHaveBeenCalledTimes(4)
    expect(document.body.textContent).not.toContain(LABEL)

    await press('加入好友')
    await press('取消')
    await act(async () => void router.navigate('/messages/chat/1'))
    await wait()
    expect(heading()).toContain('聊天室 1')
    expect(document.body.textContent).toContain(LABEL)
    // 文字留在聊天室裡那則訊息上，輸入框已清空
    expect(log().textContent).toContain('給 A 的訊息')
    expect(document.querySelector('textarea')!.value).toBe('')
    expect(send).toHaveBeenCalledWith('1', '給 A 的訊息', undefined, expect.any(String))

    // 在另一個聊天室成功送出，不會清掉這個聊天室的標示
    await act(async () => void router.navigate('/messages/chat/2'))
    await wait()
    await type('給 B 的訊息')
    await act(async () => document.querySelector('form')!.requestSubmit())
    await wait()
    await act(async () => void router.navigate('/messages/chat/1'))
    await wait()
    expect(document.body.textContent).toContain(LABEL)
  })

  it('送出的聊天室之後從清單消失時，舊的提示不會出現在別的聊天室', async () => {
    rooms.mockResolvedValue([room('1', '10'), room('2', '20')])
    messagesOf.mockResolvedValue({ messages: [message('10')], hasMore: false })
    send.mockResolvedValue({ ok: false, error: UNKNOWN, unknown: true, roomGone: false })
    const router = await mount('/messages/chat/1')
    await type('給 A 的訊息')
    await act(async () => document.querySelector('form')!.requestSubmit())
    await wait(17_000)
    expect(document.body.textContent).toContain(LABEL)

    await act(async () => void router.navigate('/messages/chat/2'))
    await wait()
    expect(heading()).toContain('聊天室 2')
    expect(document.body.textContent).not.toContain(LABEL)

    // 下一輪清單裡已經沒有 A
    rooms.mockResolvedValue([room('2', '20')])
    await wait(5_000)
    expect(heading()).toContain('聊天室 2')
    expect(document.body.textContent).not.toContain(LABEL)
  })

  it.each([
    ['傳送的回應先回來', false],
    ['清單更新先完成', true],
  ])('送出的聊天室已不存在（%s）：頁面上方的提示標出是哪個聊天室', async (_name, pollFirst) => {
    rooms.mockResolvedValue([room('1', '10'), room('2', '20')])
    messagesOf.mockResolvedValue({ messages: [message('10')], hasMore: false })
    let finish!: (result: Awaited<ReturnType<typeof postMessage>>) => void
    send.mockReturnValueOnce(new Promise((resolve) => void (finish = resolve)))
    const router = await mount('/messages/chat/1')
    await type('給 A 的訊息')
    await act(async () => document.querySelector('form')!.requestSubmit())

    await act(async () => void router.navigate('/messages/chat/2'))
    await wait()
    expect(heading()).toContain('聊天室 2')

    // 之後的清單裡已經沒有 A
    rooms.mockResolvedValue([room('2', '20')])
    if (pollFirst) {
      await wait(5_000)
      expect(row('聊天室 1')).toBe('')
    }
    await act(async () => finish({ ok: false, error: '這個聊天室已不存在，或你已不是成員。', unknown: false, roomGone: true }))
    await wait()

    expect(heading()).toContain('聊天室 2')
    expect(row('聊天室 1')).toBe('')
    expect(document.body.textContent).toContain('聊天室「聊天室 1」已不存在，或你已不是成員。')
    expect(send).toHaveBeenCalledTimes(1)
    expect(send).toHaveBeenCalledWith('1', '給 A 的訊息', undefined, expect.any(String))
  })
})

describe('後端模式：傳送成功的回應比清單更新晚回來', () => {
  it.each([
    ['留在原本的聊天室', false],
    ['已經切到別的聊天室', true],
  ])('列表預覽不會退回較舊的訊息，已讀也不會重送（%s）', async (_name, switchAway) => {
    const mine101: Message = { ...message('101', '我的 101'), authorId: me.id }
    rooms.mockResolvedValue([room('1', '100'), room('2', '90')])
    messagesOf.mockImplementation(async (id, query) => {
      if (id === '2') return { messages: [message('90')], hasMore: false }
      if (query?.after === '100') return { messages: [mine101, message('102')], hasMore: false }
      if (query?.after) return { messages: [], hasMore: false }
      return { messages: [message('100')], hasMore: false }
    })
    let finish!: (result: Awaited<ReturnType<typeof postMessage>>) => void
    send.mockReturnValueOnce(new Promise((resolve) => void (finish = resolve)))
    const router = await mount('/messages/chat/1')
    await act(async () => {
      const box = document.querySelector('textarea')!
      Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!.call(box, '我的 101')
      box.dispatchEvent(new Event('input', { bubbles: true }))
    })
    await act(async () => document.querySelector('form')!.requestSubmit())

    // 傳送還在等回應，清單更新先讀到自己的 101 和同事的 102，並回報已讀到 102
    rooms.mockResolvedValue([room('1', '102', 1), room('2', '90')])
    await wait(5_000)
    const reads102 = () => read.mock.calls.filter(([id, last]) => id === '1' && last === '102')
    expect(row('聊天室 1')).toContain('訊息 102')
    expect(reads102()).toHaveLength(1)
    if (switchAway) {
      await act(async () => void router.navigate('/messages/chat/2'))
      await wait()
      expect(heading()).toContain('聊天室 2')
    }

    // 傳送成功的回應這時才回來，而且緊接著的清單重新讀取失敗
    rooms.mockRejectedValueOnce(new Error('offline'))
    await act(async () => finish({ ok: true, message: mine101 }))
    await wait()
    expect(row('聊天室 1')).toContain('訊息 102')
    expect(row('聊天室 1')).not.toContain('我的 101')
    if (switchAway) {
      expect(heading()).toContain('聊天室 2')
      await act(async () => void router.navigate('/messages/chat/1'))
      await wait()
    }
    const shown = [...log().querySelectorAll('li')].map((entry) => entry.textContent ?? '').join('|')
    const texts = ['訊息 100', '我的 101', '訊息 102']
    for (const text of texts) expect(shown.split(text)).toHaveLength(2)
    expect(texts.map((text) => shown.indexOf(text))).toEqual(texts.map((text) => shown.indexOf(text)).sort((a, b) => a - b))

    // 清單的未讀數還沒跟上（仍回傳未讀 1）：不會再回報一次
    await wait(5_000)
    expect(reads102()).toHaveLength(1)
    expect(send).toHaveBeenCalledTimes(1)
    expect(send).toHaveBeenCalledWith('1', '我的 101', undefined, expect.any(String))
  })
})

describe('後端模式：載入更早的訊息失敗', () => {
  const EARLIER_FAILED = '無法載入更早的訊息，請稍後再試。'
  const press = (name: string) =>
    act(async () => [...document.querySelectorAll('button')].find((entry) => entry.textContent?.trim().includes(name))!.click())
  const shown = () => [...document.querySelectorAll('[role="log"] li[id^="message-"]')].map((entry) => entry.id)
  const pages = (earlier: () => Promise<{ messages: Message[]; hasMore: boolean }>) =>
    messagesOf.mockImplementation(async (id, query) => {
      if (query?.before) return earlier()
      return id === '1' ? { messages: [message('10')], hasMore: true } : { messages: [message('20')], hasMore: false }
    })

  it('提示只顯示在原本的聊天室，切回去後可以重試', async () => {
    rooms.mockResolvedValue([room('1', '10'), room('2', '20')])
    let fail!: (error: unknown) => void
    const earlier = vi.fn(() => new Promise<{ messages: Message[]; hasMore: boolean }>((_, reject) => void (fail = reject)))
    pages(earlier)
    const router = await mount('/messages/chat/1')
    await press('載入更早的訊息')
    expect(messagesOf).toHaveBeenCalledWith('1', { before: '10' }, expect.anything())

    await act(async () => void router.navigate('/messages/chat/2'))
    await wait()
    expect(heading()).toContain('聊天室 2')
    await act(async () => fail(new Error('連線失敗')))
    await wait()
    expect(document.body.textContent).not.toContain(EARLIER_FAILED)

    await act(async () => void router.navigate('/messages/chat/1'))
    await wait()
    expect(document.body.textContent).toContain(EARLIER_FAILED)
    earlier.mockResolvedValueOnce({ messages: [message('9')], hasMore: false })
    await press('載入更早的訊息')
    await wait()
    expect(shown()).toEqual(['message-9', 'message-10'])
    expect(document.body.textContent).not.toContain(EARLIER_FAILED)
  })

  it('第一次失敗、重試成功後，提示與按鈕都消失', async () => {
    rooms.mockResolvedValue([room('1', '10')])
    const earlier = vi
      .fn<() => Promise<{ messages: Message[]; hasMore: boolean }>>()
      .mockRejectedValueOnce(new Error('連線失敗'))
      .mockResolvedValueOnce({ messages: [message('9')], hasMore: false })
    pages(earlier)
    await mount('/messages/chat/1')
    await press('載入更早的訊息')
    await wait()
    expect(document.body.textContent).toContain(EARLIER_FAILED)

    await press('載入更早的訊息')
    await wait()
    expect(shown()).toEqual(['message-9', 'message-10'])
    expect(document.body.textContent).not.toContain(EARLIER_FAILED)
    expect(document.body.textContent).not.toContain('載入更早的訊息')
  })
})
