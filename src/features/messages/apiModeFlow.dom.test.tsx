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
