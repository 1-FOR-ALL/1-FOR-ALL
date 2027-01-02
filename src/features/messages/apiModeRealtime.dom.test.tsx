// @vitest-environment happy-dom
import { act, useEffect } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { CurrentUserContext } from '../../auth/currentUserContext'
import { ApiError } from '../../lib/api/client'
import { mockUsers } from '../../mocks/users'
import { fetchDirectory, fetchMessages, fetchPinned, fetchRooms, putRead } from './api'
import { ApiMessagesProvider } from './ApiMessagesProvider'
import { useMessages, type MessagesContextValue } from './messagesContext'
import type { Message, Room } from './messagesData'
import { connectRealtime, type RealtimeHandlers } from './realtime'

vi.mock('./realtime', () => ({ connectRealtime: vi.fn() }))
vi.mock('./api', async (importActual) => ({
  ...(await importActual<typeof import('./api')>()),
  fetchRooms: vi.fn(),
  fetchMessages: vi.fn(),
  fetchDirectory: vi.fn(),
  fetchPinned: vi.fn(),
  putRead: vi.fn(),
}))

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const connect = vi.mocked(connectRealtime)
const rooms = vi.mocked(fetchRooms)
const messagesOf = vi.mocked(fetchMessages)

const me = mockUsers[0]
const other = mockUsers[1]
const AT = '2026-12-31T01:00:00.000Z'

const message = (id: string, authorId = other.id, text = `訊息 ${id}`): Message => ({ id, authorId, authorName: '同事', text, sentAt: AT })
function room(id: string, last: string, options: { memberIds?: number[]; unread?: number; userId?: number } = {}): Room {
  const userId = options.userId ?? me.id
  return {
    id,
    title: `聊天室 ${id}`,
    kind: 'group',
    memberIds: options.memberIds ?? [userId, other.id],
    messages: [],
    settings: { [userId]: { muted: false } },
    unread: options.unread ?? 0,
    lastMessage: { id: last, text: `訊息 ${last}`, sentAt: AT },
  }
}
type Page = Awaited<ReturnType<typeof fetchMessages>>
function deferred<T>() {
  let resolve!: (value: T) => void
  const promise = new Promise<T>((res) => void (resolve = res))
  return { promise, resolve }
}

/** 每一次連線：測試扮演後端，決定何時連上、送通知、斷線 */
interface Connection {
  handlers: RealtimeHandlers
  stop: ReturnType<typeof vi.fn>
}
let connections: Connection[] = []
const latest = () => connections.at(-1)!

let root: Root
let context: MessagesContextValue
let visibility: DocumentVisibilityState

function Probe() {
  const value = useMessages()
  useEffect(() => {
    context = value
  }, [value])
  return null
}

async function render(user = me) {
  await act(async () => {
    root.render(
      <CurrentUserContext.Provider value={{ currentUser: user, setCurrentUserId: () => {} }}>
        <ApiMessagesProvider>
          <Probe />
        </ApiMessagesProvider>
      </CurrentUserContext.Provider>,
    )
  })
}

const wait = (ms = 0) => act(async () => void (await vi.advanceTimersByTimeAsync(ms)))
const run = <T,>(action: () => T | Promise<T>) => act(async () => await action())
const theRoom = (id: string) => context.rooms.find((entry) => entry.id === id)
const listReads = () => rooms.mock.calls.length
async function setVisibility(state: DocumentVisibilityState) {
  visibility = state
  await act(async () => void document.dispatchEvent(new Event('visibilitychange')))
}
/** 停在通訊管理並開著聊天室 1，即時通知已連線 */
async function openConnected() {
  await render()
  await run(() => void context.watch())
  await run(() => context.openRoom('1'))
  await run(() => latest().handlers.onOpen())
  await wait()
}

beforeEach(() => {
  vi.useFakeTimers()
  visibility = 'visible'
  vi.spyOn(document, 'visibilityState', 'get').mockImplementation(() => visibility)
  connections = []
  connect.mockImplementation((handlers) => {
    const stop = vi.fn()
    connections.push({ handlers, stop })
    return stop
  })
  rooms.mockResolvedValue([room('1', '10')])
  messagesOf.mockResolvedValue({ messages: [message('10')], hasMore: false })
  vi.mocked(fetchDirectory).mockResolvedValue([])
  vi.mocked(fetchPinned).mockResolvedValue([])
  vi.mocked(putRead).mockResolvedValue(true)
  root = createRoot(document.body.appendChild(document.createElement('div')))
})

afterEach(async () => {
  await act(async () => root.unmount())
  document.body.replaceChildren()
  vi.useRealTimers()
  vi.restoreAllMocks()
  for (const mock of [connect, rooms, messagesOf, vi.mocked(fetchPinned)]) mock.mockReset()
})

describe('後端模式：即時通知', () => {
  it('第一次讀到聊天室清單後連線一次，之後的讀取不重複連線；連上時立刻重新讀取清單', async () => {
    const first = deferred<Room[]>()
    rooms.mockReturnValueOnce(first.promise)
    await render()
    expect(connect).not.toHaveBeenCalled()
    await run(() => first.resolve([room('1', '10')]))
    expect(connect).toHaveBeenCalledTimes(1)
    await wait(60_000)
    expect(connect).toHaveBeenCalledTimes(1)
    const before = listReads()
    await run(() => latest().handlers.onOpen())
    expect(listReads()).toBe(before + 1)
  })

  // spectra-scenario: messages-api / 清單讀不到時不連線
  it('清單一直讀不到（例如登入已失效或後端連不上）：不連即時通知，讀到之後才連', async () => {
    rooms.mockRejectedValue(new ApiError(401, 'Invalid or expired access token'))
    await render()
    await wait(60_000)
    expect(connect).not.toHaveBeenCalled()
    rooms.mockResolvedValue([room('1', '10')])
    await run(() => context.reload())
    expect(connect).toHaveBeenCalledTimes(1)
  })

  // spectra-scenario: messages-api / 對方傳來訊息時立刻出現
  it('收到通知：不等定時讀取就重新讀取清單並補抓，新訊息出現在最後', async () => {
    await openConnected()
    rooms.mockResolvedValue([room('1', '11', { unread: 1 })])
    messagesOf.mockResolvedValueOnce({ messages: [message('11', other.id, '午安')], hasMore: false })
    const before = listReads()
    await run(() => latest().handlers.onChange())
    expect(listReads()).toBe(before + 1)
    expect(messagesOf).toHaveBeenLastCalledWith('1', { after: '10', limit: 100 }, expect.any(AbortSignal))
    expect(theRoom('1')?.messages.map(({ text }) => text)).toEqual(['訊息 10', '午安'])
  })

  // spectra-scenario: messages-api / 群組異動時立刻更新
  it('收到通知：成員名單跟著清單更新', async () => {
    await openConnected()
    expect(theRoom('1')?.memberIds).toEqual([me.id, other.id])
    rooms.mockResolvedValue([room('1', '10', { memberIds: [me.id] })])
    await run(() => latest().handlers.onChange())
    expect(theRoom('1')?.memberIds).toEqual([me.id])
  })

  // spectra-scenario: messages-api / 讀取進行中又收到通知
  it('清單讀取進行中連續收到 3 個通知：不另外發請求，那次讀取結束後再讀 1 次', async () => {
    await openConnected()
    const slow = deferred<Room[]>()
    rooms.mockReturnValueOnce(slow.promise)
    await run(() => latest().handlers.onChange())
    const before = listReads()
    await run(() => {
      latest().handlers.onChange()
      latest().handlers.onChange()
      latest().handlers.onChange()
    })
    expect(listReads()).toBe(before)
    rooms.mockResolvedValue([room('1', '11')])
    messagesOf.mockResolvedValueOnce({ messages: [message('11')], hasMore: false })
    await run(() => slow.resolve([room('1', '10')]))
    expect(listReads()).toBe(before + 1)
    expect(theRoom('1')?.messages.map(({ id }) => id)).toEqual(['10', '11'])
    // 之後沒有通知就不再讀
    await wait(1_000)
    expect(listReads()).toBe(before + 1)
  })

  // spectra-scenario: messages-api / 補抓期間清單又讀到更新的訊息
  it('補抓訊息期間又收到通知：補抓結束後接著補到最新，不必等下一個通知或保險讀取', async () => {
    await openConnected()
    const slow = deferred<Page>()
    rooms.mockResolvedValue([room('1', '11')])
    messagesOf.mockReturnValueOnce(slow.promise)
    await run(() => latest().handlers.onChange())
    expect(messagesOf).toHaveBeenLastCalledWith('1', { after: '10', limit: 100 }, expect.any(AbortSignal))
    const reads = messagesOf.mock.calls.length
    // 第一次補抓還沒回來，清單已經讀到更新的一則
    rooms.mockResolvedValue([room('1', '12')])
    await run(() => {
      latest().handlers.onChange()
    })
    await run(() => latest().handlers.onChange())
    expect(messagesOf).toHaveBeenCalledTimes(reads)
    messagesOf.mockResolvedValueOnce({ messages: [message('12')], hasMore: false })
    await run(() => slow.resolve({ messages: [message('11')], hasMore: false }))
    await wait(1_000)
    // 期間的多次通知合併成一次補抓
    expect(messagesOf).toHaveBeenCalledTimes(reads + 1)
    expect(messagesOf).toHaveBeenLastCalledWith('1', { after: '11', limit: 100 }, expect.any(AbortSignal))
    expect(theRoom('1')?.messages.map(({ id }) => id)).toEqual(['10', '11', '12'])
  })

  it('第一次讀取訊息期間收到通知：讀完後接著補抓清單上更新的訊息', async () => {
    const slow = deferred<Page>()
    messagesOf.mockReturnValueOnce(slow.promise)
    await render()
    await run(() => void context.watch())
    await run(() => context.openRoom('1'))
    rooms.mockResolvedValue([room('1', '11')])
    await run(() => latest().handlers.onOpen())
    expect(messagesOf).toHaveBeenCalledTimes(1)
    messagesOf.mockResolvedValueOnce({ messages: [message('11')], hasMore: false })
    await run(() => slow.resolve({ messages: [message('10')], hasMore: false }))
    await wait(1_000)
    expect(messagesOf).toHaveBeenLastCalledWith('1', { after: '10', limit: 100 }, expect.any(AbortSignal))
    expect(theRoom('1')?.messages.map(({ id }) => id)).toEqual(['10', '11'])
  })

  it('載入更早的訊息期間收到通知：載入結束後接著補抓', async () => {
    await openConnected()
    const slow = deferred<Page>()
    messagesOf.mockReturnValueOnce(slow.promise)
    await run(() => void context.loadEarlier('1'))
    rooms.mockResolvedValue([room('1', '11')])
    await run(() => latest().handlers.onChange())
    messagesOf.mockResolvedValueOnce({ messages: [message('11')], hasMore: false })
    await run(() => slow.resolve({ messages: [message('9')], hasMore: false }))
    await wait(1_000)
    expect(messagesOf).toHaveBeenLastCalledWith('1', { after: '10', limit: 100 }, expect.any(AbortSignal))
    expect(theRoom('1')?.messages.map(({ id }) => id)).toEqual(['9', '10', '11'])
  })

  // spectra-scenario: messages-api / 補抓期間收到通知而補抓失敗
  it('補抓期間收到通知、補抓卻失敗：只再試一次，不會連續重試', async () => {
    await openConnected()
    const slow = deferred<Page>()
    rooms.mockResolvedValue([room('1', '11')])
    messagesOf.mockReturnValueOnce(slow.promise.then(() => Promise.reject(new ApiError(0, '無法連線到伺服器'))))
    await run(() => latest().handlers.onChange())
    const reads = messagesOf.mock.calls.length
    await run(() => latest().handlers.onChange())
    messagesOf.mockRejectedValue(new ApiError(0, '無法連線到伺服器'))
    await run(() => slow.resolve({ messages: [], hasMore: false }))
    await wait(1_000)
    expect(messagesOf).toHaveBeenCalledTimes(reads + 1)
    expect(context.syncFailed).toBe(true)
  })

  it('補抓期間沒有再收到通知：結束後不多讀一次', async () => {
    await openConnected()
    rooms.mockResolvedValue([room('1', '11')])
    messagesOf.mockResolvedValueOnce({ messages: [message('11')], hasMore: false })
    await run(() => latest().handlers.onChange())
    const reads = messagesOf.mock.calls.length
    await wait(1_000)
    expect(messagesOf).toHaveBeenCalledTimes(reads)
  })

  // spectra-scenario: messages-api / 釘選訊息讀取期間釘選名單又變了
  it('釘選訊息讀取期間釘選名單又變了：舊名單的內容不採用，讀取結束後照最新的名單再讀一次', async () => {
    await openConnected()
    const pinnedOf = vi.mocked(fetchPinned)
    const calls = pinnedOf.mock.calls.length
    const slow = deferred<Message[]>()
    rooms.mockResolvedValue([{ ...room('1', '10'), pinnedIds: ['3'] }])
    pinnedOf.mockReturnValueOnce(slow.promise)
    await run(() => latest().handlers.onChange())
    expect(pinnedOf).toHaveBeenCalledTimes(calls + 1)
    // 第一次讀取還沒回來，又釘了更早的一則（不在已載入的訊息裡）
    rooms.mockResolvedValue([{ ...room('1', '10'), pinnedIds: ['4', '3'] }])
    await run(() => latest().handlers.onChange())
    expect(pinnedOf).toHaveBeenCalledTimes(calls + 1)
    pinnedOf.mockResolvedValueOnce([message('4'), message('3')])
    await run(() => slow.resolve([message('3')]))
    await wait(1_000)
    expect(pinnedOf).toHaveBeenCalledTimes(calls + 2)
    expect(theRoom('1')?.pinnedIds).toEqual(['4', '3'])
    expect(theRoom('1')?.pinnedMessages?.map(({ id }) => id)).toEqual(['4', '3'])
  })

  // spectra-scenario: messages-api / 釘選訊息讀取期間全部取消釘選
  it('釘選訊息讀取期間全部取消釘選：舊的內容不採用，釘選區清空，不再讀取', async () => {
    await openConnected()
    const pinnedOf = vi.mocked(fetchPinned)
    const calls = pinnedOf.mock.calls.length
    const slow = deferred<Message[]>()
    rooms.mockResolvedValue([{ ...room('1', '10'), pinnedIds: ['3'] }])
    pinnedOf.mockReturnValueOnce(slow.promise)
    await run(() => latest().handlers.onChange())
    rooms.mockResolvedValue([room('1', '10')])
    await run(() => latest().handlers.onChange())
    await run(() => slow.resolve([message('3')]))
    await wait(1_000)
    expect(pinnedOf).toHaveBeenCalledTimes(calls + 1)
    expect(theRoom('1')?.pinnedMessages).toEqual([])
  })

  it('釘選訊息讀取失敗而名單沒變：不連續重試，下一次清單讀取才再試', async () => {
    await openConnected()
    const pinnedOf = vi.mocked(fetchPinned)
    const calls = pinnedOf.mock.calls.length
    rooms.mockResolvedValue([{ ...room('1', '10'), pinnedIds: ['3'] }])
    pinnedOf.mockRejectedValueOnce(new ApiError(0, '無法連線到伺服器'))
    await run(() => latest().handlers.onChange())
    await wait(1_000)
    expect(pinnedOf).toHaveBeenCalledTimes(calls + 1)
    pinnedOf.mockResolvedValueOnce([message('3')])
    await run(() => latest().handlers.onChange())
    expect(pinnedOf).toHaveBeenCalledTimes(calls + 2)
    expect(theRoom('1')?.pinnedMessages?.map(({ id }) => id)).toEqual(['3'])
  })

  // spectra-scenario: messages-api / 即時通知連線期間不頻繁讀取
  it('連線期間不再每 5 秒讀取，只有每 60 秒一次的保險讀取', async () => {
    await openConnected()
    const before = listReads()
    await wait(50_000)
    expect(listReads()).toBe(before)
    await wait(10_000)
    expect(listReads()).toBe(before + 1)
    await wait(60_000)
    expect(listReads()).toBe(before + 2)
  })

  // spectra-scenario: messages-api / 即時通知連不上時退回定時讀取
  it('一直連不上：照原本的間隔定時讀取（停在通訊管理每 5 秒）', async () => {
    await render()
    await run(() => void context.watch())
    await run(() => latest().handlers.onDown())
    const before = listReads()
    await wait(5_000)
    expect(listReads()).toBe(before + 1)
    // 重連一直失敗也不會把定時讀取往後推
    await run(() => latest().handlers.onDown())
    await wait(4_000)
    await run(() => latest().handlers.onDown())
    await wait(1_000)
    expect(listReads()).toBe(before + 2)
  })

  it('沒有停在通訊管理而且連不上：每 30 秒讀取', async () => {
    await render()
    const before = listReads()
    await wait(29_000)
    expect(listReads()).toBe(before)
    await wait(1_000)
    expect(listReads()).toBe(before + 1)
  })

  // spectra-scenario: messages-api / 重連後補上斷線期間的訊息
  it('斷線後退回每 5 秒讀取；重連成功時立刻讀取，補上斷線期間的訊息，之後回到 60 秒', async () => {
    await openConnected()
    await wait(20_000)
    const before = listReads()
    await run(() => latest().handlers.onDown())
    rooms.mockRejectedValue(new ApiError(0, '無法連線到伺服器'))
    await wait(5_000)
    expect(listReads()).toBe(before + 1)
    await wait(5_000)
    expect(listReads()).toBe(before + 2)

    // 斷線期間對方傳了 2 則
    rooms.mockResolvedValue([room('1', '12', { unread: 2 })])
    messagesOf.mockResolvedValueOnce({ messages: [message('11'), message('12')], hasMore: false })
    await run(() => latest().handlers.onOpen())
    expect(listReads()).toBe(before + 3)
    expect(theRoom('1')?.messages.map(({ id }) => id)).toEqual(['10', '11', '12'])
    expect(context.syncFailed).toBe(false)
    await wait(59_000)
    expect(listReads()).toBe(before + 3)
    await wait(1_000)
    expect(listReads()).toBe(before + 4)
  })

  // spectra-scenario: messages-api / 背景分頁關閉連線
  // spectra-scenario: messages-api / 背景分頁暫停讀取
  it('分頁切到背景：關閉連線、不讀取也不重連；回到前景時立刻讀取並重新連線', async () => {
    await openConnected()
    const first = latest()
    const before = listReads()
    await setVisibility('hidden')
    expect(first.stop).toHaveBeenCalledTimes(1)
    await wait(60_000)
    expect(connect).toHaveBeenCalledTimes(1)
    expect(listReads()).toBe(before)

    await setVisibility('visible')
    expect(connect).toHaveBeenCalledTimes(2)
    expect(listReads()).toBe(before + 1)
    // 新連線還沒連上之前照 5 秒讀取
    await wait(5_000)
    expect(listReads()).toBe(before + 2)
  })

  it('在背景時收到的舊連線通知不會觸發讀取', async () => {
    await openConnected()
    const first = latest()
    await setVisibility('hidden')
    const before = listReads()
    // 實際的連線模組停止後不會再呼叫；這裡確認就算晚到也不會在背景排定讀取
    await run(() => first.handlers.onDown())
    await wait(60_000)
    expect(listReads()).toBe(before)
  })

  // spectra-scenario: messages-api / 登出時關閉連線
  it('登出（畫面卸載）時關閉連線', async () => {
    await render()
    const first = latest()
    await act(async () => root.render(null))
    expect(first.stop).toHaveBeenCalledTimes(1)
    await wait(120_000)
    expect(connect).toHaveBeenCalledTimes(1)
  })

  it('登入者換人：關閉前一位的連線，為新的登入者重新連線', async () => {
    await render()
    const first = latest()
    rooms.mockResolvedValue([room('1', '10', { userId: other.id })])
    await render(other)
    expect(first.stop).toHaveBeenCalledTimes(1)
    expect(connect).toHaveBeenCalledTimes(2)
    // 前一位的連線晚到的通知不影響新的登入者
    const before = listReads()
    await run(() => first.handlers.onChange())
    expect(listReads()).toBe(before)
  })
})
