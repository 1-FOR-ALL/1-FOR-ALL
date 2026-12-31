// @vitest-environment happy-dom
import { act, StrictMode, useEffect } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { CurrentUserContext } from '../../auth/currentUserContext'
import { ApiError } from '../../lib/api/client'
import { mockUsers } from '../../mocks/users'
import { fetchDirectory, fetchMessages, fetchRooms, postDirect, postMessage, putMute, putRead } from './api'
import { ApiMessagesProvider } from './ApiMessagesProvider'
import { useMessages, useMessagesPendingCount, type MessagesContextValue } from './messagesContext'
import type { Message, Room } from './messagesData'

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
const directory = vi.mocked(fetchDirectory)
const send = vi.mocked(postMessage)
const direct = vi.mocked(postDirect)
const read = vi.mocked(putRead)
const mute = vi.mocked(putMute)

const me = mockUsers[0]
const other = mockUsers[1]
const AT = '2026-12-30T01:00:00.000Z'

const message = (id: string, authorId = other.id, text = `訊息 ${id}`): Message => ({ id, authorId, authorName: '同事', text, sentAt: AT })

/** api.fetchRooms 回傳的聊天室：不含訊息，last 是最後一則訊息的 id */
function room(id: string, options: { last?: string; unread?: number; muted?: boolean; userId?: number } = {}): Room {
  const userId = options.userId ?? me.id
  return {
    id,
    title: `聊天室 ${id}`,
    kind: 'group',
    memberIds: [userId, other.id],
    messages: [],
    settings: { [userId]: { muted: options.muted ?? false } },
    unread: options.unread ?? 0,
    lastMessage: options.last ? { id: options.last, text: `訊息 ${options.last}`, sentAt: AT } : undefined,
  }
}

/** 可以由測試決定何時回來的請求 */
function deferred<T>() {
  let resolve!: (value: T) => void
  let reject!: (error: unknown) => void
  const promise = new Promise<T>((res, rej) => {
    resolve = res
    reject = rej
  })
  return { promise, resolve, reject }
}

let root: Root
let context: MessagesContextValue
let pending: number
let visibility: DocumentVisibilityState

function Probe() {
  const value = useMessages()
  const count = useMessagesPendingCount()['/messages']
  useEffect(() => {
    context = value
    pending = count
  }, [value, count])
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

async function setVisibility(state: DocumentVisibilityState) {
  visibility = state
  await act(async () => void document.dispatchEvent(new Event('visibilitychange')))
}

beforeEach(() => {
  vi.useFakeTimers()
  visibility = 'visible'
  vi.spyOn(document, 'visibilityState', 'get').mockImplementation(() => visibility)
  rooms.mockResolvedValue([room('1', { last: '10' })])
  messagesOf.mockResolvedValue({ messages: [message('10')], hasMore: false })
  directory.mockResolvedValue([])
  read.mockResolvedValue(true)
  root = createRoot(document.body.appendChild(document.createElement('div')))
})

afterEach(async () => {
  await act(async () => root.unmount())
  document.body.replaceChildren()
  vi.useRealTimers()
  vi.restoreAllMocks()
  for (const mock of [rooms, messagesOf, directory, send, direct, read, mute]) mock.mockReset()
})

describe('後端模式：讀取聊天室清單', () => {
  it('讀到之前是載入中，讀到後列出後端的聊天室，沒有為了列表讀取訊息', async () => {
    const first = deferred<Room[]>()
    rooms.mockReturnValueOnce(first.promise)
    await render()
    expect(context.loadState).toBe('loading')
    expect(context.features).toEqual({ groups: false, attachments: false, pins: false, search: false })
    await run(() => first.resolve([room('1', { last: '10', unread: 3 }), room('2')]))
    expect(context.loadState).toBe('ready')
    expect(context.rooms.map(({ id }) => id)).toEqual(['1', '2'])
    // spectra-scenario: messages-api / 列表顯示未讀數與預覽
    expect(theRoom('1')).toMatchObject({ unread: 3, lastMessage: { text: '訊息 10' } })
    expect(messagesOf).not.toHaveBeenCalled()
  })

  // spectra-scenario: messages-api / 第一次讀取失敗後重試成功
  it.each([
    [new ApiError(0, '無法連線到伺服器'), '無法連線到伺服器，請稍後再試。'],
    [new ApiError(500, 'Internal Server Error'), '伺服器暫時無法提供聊天室資料，請稍後再試。'],
  ])('第一次讀取失敗時說明原因，重新讀取成功後列出聊天室（%#）', async (failure, reason) => {
    rooms.mockRejectedValueOnce(failure)
    await render()
    expect(context.loadState).toBe('failed')
    expect(context.loadError).toBe(reason)
    await run(() => context.reload())
    expect(context.loadState).toBe('ready')
    expect(context.rooms).toHaveLength(1)
  })

  // spectra-scenario: messages-api / 換人後看不到前一位的聊天室
  it('登入者換人時清掉前一位的資料，前一位較晚回來的結果不顯示', async () => {
    await render()
    await run(() => context.openRoom('1'))
    expect(theRoom('1')?.messages).toHaveLength(1)

    const late = deferred<Room[]>()
    rooms.mockReturnValueOnce(late.promise)
    await wait(30_000)
    const next = deferred<Room[]>()
    rooms.mockReturnValueOnce(next.promise)
    await render(other)
    expect(context.rooms).toEqual([])
    expect(context.loadState).toBe('loading')
    expect(rooms.mock.calls.at(-1)?.[0]).toBe(other.id)
    expect(rooms.mock.calls.at(-2)?.[1]?.aborted).toBe(true)

    await run(() => late.resolve([room('1', { last: '10' })]))
    expect(context.rooms).toEqual([])
    await run(() => next.resolve([room('7', { userId: other.id })]))
    expect(context.rooms.map(({ id }) => id)).toEqual(['7'])
  })
})

describe('後端模式：每位登入者各自的清單', () => {
  // spectra-scenario: messages-api / 兩位員工看到同一個聊天室
  it('同部門的兩位員工都看到部門群組，各自有自己的記事', async () => {
    const department = (userId: number): Room => ({ ...room('1', { userId }), kind: 'department', title: '資訊部群組' })
    const notes = (id: string, userId: number): Room => ({ ...room(id, { userId }), kind: 'notes', title: '我的記事', memberIds: [userId] })
    rooms.mockImplementation(async (userId) => [department(userId), userId === me.id ? notes('7', me.id) : notes('8', other.id)])

    await render(me)
    expect(rooms).toHaveBeenLastCalledWith(me.id, expect.anything())
    expect(context.rooms.map(({ id, kind }) => [id, kind])).toEqual([
      ['1', 'department'],
      ['7', 'notes'],
    ])

    await render(other)
    expect(rooms).toHaveBeenLastCalledWith(other.id, expect.anything())
    expect(context.rooms.map(({ id, kind }) => [id, kind])).toEqual([
      ['1', 'department'],
      ['8', 'notes'],
    ])
  })
})

describe('後端模式：開發模式的重複掛載', () => {
  function Watcher() {
    const { watch, openRoom, loadState } = useMessages()
    useEffect(() => watch(), [watch])
    useEffect(() => {
      if (loadState === 'ready') openRoom('1')
    }, [loadState, openRoom])
    return null
  }

  it('StrictMode 先停止再重新開始之後，清單、通訊錄與定時讀取都照常', async () => {
    const contact = { id: other.id, name: '王小明', employeeNumber: 'E1', department: '資訊部', email: '' }
    directory.mockResolvedValue([contact])
    await act(async () => {
      root.render(
        <StrictMode>
          <CurrentUserContext.Provider value={{ currentUser: me, setCurrentUserId: () => {} }}>
            <ApiMessagesProvider>
              <Probe />
              <Watcher />
            </ApiMessagesProvider>
          </CurrentUserContext.Provider>
        </StrictMode>,
      )
    })
    await wait()
    expect(context.loadState).toBe('ready')
    expect(context.directory).toEqual([contact])
    expect(theRoom('1')).toMatchObject({ messagesState: 'ready', messages: [{ id: '10' }] })
    const before = rooms.mock.calls.length
    await wait(5_000)
    expect(rooms).toHaveBeenCalledTimes(before + 1)
  })
})

describe('後端模式：定時重新讀取', () => {
  it('在其他頁面每 30 秒、停在通訊管理每 5 秒，離開後回到 30 秒', async () => {
    await render()
    expect(rooms).toHaveBeenCalledTimes(1)
    await wait(29_999)
    expect(rooms).toHaveBeenCalledTimes(1)
    await wait(1)
    expect(rooms).toHaveBeenCalledTimes(2)

    let stop!: () => void
    await run(() => void (stop = context.watch()))
    expect(rooms).toHaveBeenCalledTimes(3)
    await wait(5_000)
    expect(rooms).toHaveBeenCalledTimes(4)
    await wait(5_000)
    expect(rooms).toHaveBeenCalledTimes(5)

    await run(() => stop())
    await wait(29_999)
    expect(rooms).toHaveBeenCalledTimes(5)
    await wait(1)
    expect(rooms).toHaveBeenCalledTimes(6)
  })

  // spectra-scenario: messages-api / 背景分頁暫停讀取
  it('分頁在背景時暫停，回到前景立即讀取一次', async () => {
    await render()
    await setVisibility('hidden')
    await wait(60_000)
    expect(rooms).toHaveBeenCalledTimes(1)
    await setVisibility('visible')
    expect(rooms).toHaveBeenCalledTimes(2)
    await wait(30_000)
    expect(rooms).toHaveBeenCalledTimes(3)
  })

  it('較早送出的讀取比較晚才回來時丟棄', async () => {
    await render()
    const early = deferred<Room[]>()
    const late = deferred<Room[]>()
    rooms.mockReturnValueOnce(early.promise).mockReturnValueOnce(late.promise)
    await run(() => context.reload())
    await run(() => context.reload())
    await run(() => late.resolve([room('1', { last: '10', unread: 2 })]))
    await run(() => early.resolve([room('1', { last: '10', unread: 9 })]))
    expect(theRoom('1')?.unread).toBe(2)
  })

  // spectra-scenario: messages-api / 重新讀取失敗時保留畫面
  it('讀到過之後的失敗保留資料並標示無法同步，下一次成功後消失', async () => {
    await render()
    rooms.mockRejectedValueOnce(new ApiError(0, '無法連線到伺服器'))
    await wait(30_000)
    expect(context.syncFailed).toBe(true)
    expect(context.loadState).toBe('ready')
    expect(context.rooms).toHaveLength(1)
    await wait(30_000)
    expect(context.syncFailed).toBe(false)
  })

  // spectra-scenario: messages-api / 在其他頁面收到訊息
  // spectra-scenario: messages-api / 靜音後不計入側欄未讀數
  it('側欄未讀數是未靜音聊天室的未讀數總和，隨重新讀取更新', async () => {
    rooms.mockResolvedValue([room('1', { unread: 2 }), room('2', { unread: 3, muted: true }), room('3', { unread: 1 })])
    await render()
    expect(pending).toBe(3)
    rooms.mockResolvedValue([room('1', { unread: 3 }), room('2', { unread: 3, muted: true }), room('3', { unread: 1 })])
    await wait(30_000)
    expect(pending).toBe(4)
  })
})

describe('後端模式：聊天室的訊息', () => {
  // spectra-scenario: messages-api / 開啟聊天室顯示最新一頁
  it('開啟聊天室時讀取最新一頁，並知道還有更早的訊息', async () => {
    const page = deferred<{ messages: Message[]; hasMore: boolean }>()
    messagesOf.mockReturnValueOnce(page.promise)
    await render()
    await run(() => context.openRoom('1'))
    expect(messagesOf).toHaveBeenCalledWith('1', {}, expect.any(AbortSignal))
    expect(theRoom('1')?.messagesState).toBe('loading')
    await run(() => page.resolve({ messages: [message('9'), message('10')], hasMore: true }))
    expect(theRoom('1')).toMatchObject({ messagesState: 'ready', hasEarlier: true })
    expect(theRoom('1')?.messages.map(({ id }) => id)).toEqual(['9', '10'])
  })

  // spectra-scenario: messages-api / 載入更早的訊息
  // spectra-scenario: messages-api / 沒有更早的訊息
  it('載入更早的訊息：以最舊一則帶 before，接在前面；沒有更早的就不再提供', async () => {
    messagesOf.mockResolvedValueOnce({ messages: [message('9'), message('10')], hasMore: true })
    await render()
    await run(() => context.openRoom('1'))
    messagesOf.mockResolvedValueOnce({ messages: [message('7'), message('8')], hasMore: false })
    await run(() => context.loadEarlier('1'))
    expect(messagesOf).toHaveBeenLastCalledWith('1', { before: '9' }, expect.any(AbortSignal))
    expect(theRoom('1')?.messages.map(({ id }) => id)).toEqual(['7', '8', '9', '10'])
    expect(theRoom('1')?.hasEarlier).toBe(false)
  })

  it('載入更早的訊息失敗時原因記在那個聊天室，重試成功後清除', async () => {
    rooms.mockResolvedValue([room('1', { last: '10' }), room('2')])
    messagesOf.mockResolvedValueOnce({ messages: [message('10')], hasMore: true })
    await render()
    await run(() => context.openRoom('1'))
    messagesOf.mockRejectedValueOnce(new ApiError(500, '伺服器錯誤'))
    await run(() => context.loadEarlier('1'))
    expect(theRoom('1')?.earlierError).toBe('無法載入更早的訊息，請稍後再試。')
    expect(theRoom('2')?.earlierError).toBeUndefined()
    expect(context.writeError).toBe('')
    expect(theRoom('1')?.hasEarlier).toBe(true)

    messagesOf.mockResolvedValueOnce({ messages: [message('9')], hasMore: false })
    await run(() => context.loadEarlier('1'))
    expect(theRoom('1')?.earlierError).toBeUndefined()
    expect(theRoom('1')?.messages.map(({ id }) => id)).toEqual(['9', '10'])
  })

  // spectra-scenario: messages-api / 訊息讀取失敗
  it('訊息讀取失敗時標示失敗，重試後顯示訊息；聊天室清單不受影響', async () => {
    messagesOf.mockRejectedValueOnce(new ApiError(0, '無法連線到伺服器'))
    await render()
    await run(() => context.openRoom('1'))
    expect(theRoom('1')?.messagesState).toBe('failed')
    expect(context.loadState).toBe('ready')
    await run(() => context.reloadMessages('1'))
    expect(theRoom('1')?.messagesState).toBe('ready')
    expect(theRoom('1')?.messages).toHaveLength(1)
  })

  // spectra-scenario: messages-api / 開著的聊天室收到新訊息
  // spectra-scenario: messages-api / 沒有新訊息時不補抓
  it('清單的最後一則比已讀取的新才補抓，沒有變化時不讀訊息', async () => {
    await render()
    await run(() => context.openRoom('1'))
    await run(() => void context.watch())
    expect(messagesOf).toHaveBeenCalledTimes(1)
    await wait(5_000)
    expect(messagesOf).toHaveBeenCalledTimes(1)

    rooms.mockResolvedValue([room('1', { last: '12', unread: 2 })])
    messagesOf.mockResolvedValueOnce({ messages: [message('11'), message('12')], hasMore: false })
    await wait(5_000)
    expect(messagesOf).toHaveBeenLastCalledWith('1', { after: '10', limit: 100 }, expect.any(AbortSignal))
    expect(theRoom('1')?.messages.map(({ id }) => id)).toEqual(['10', '11', '12'])
    await wait(5_000)
    expect(messagesOf).toHaveBeenCalledTimes(2)
  })

  it('補抓超過一頁時繼續抓到沒有為止', async () => {
    await render()
    await run(() => context.openRoom('1'))
    rooms.mockResolvedValue([room('1', { last: '13' })])
    messagesOf
      .mockResolvedValueOnce({ messages: [message('11'), message('12')], hasMore: true })
      .mockResolvedValueOnce({ messages: [message('13')], hasMore: false })
    await wait(30_000)
    expect(messagesOf).toHaveBeenLastCalledWith('1', { after: '12', limit: 100 }, expect.any(AbortSignal))
    expect(theRoom('1')?.messages.map(({ id }) => id)).toEqual(['10', '11', '12', '13'])
  })

  it('聊天室從清單消失之後，先前的訊息讀取才回來：結果不採用，再出現時重新讀取', async () => {
    await render()
    const early = deferred<{ messages: Message[]; hasMore: boolean }>()
    messagesOf.mockReturnValueOnce(early.promise)
    await run(() => context.openRoom('1'))
    rooms.mockResolvedValueOnce([room('2')])
    await wait(30_000)
    expect(theRoom('1')).toBeUndefined()

    // 被移出之前送出的讀取現在才回來
    await run(() => early.resolve({ messages: [message('9'), message('10')], hasMore: false }))
    // 又被加回同一個聊天室，最後一則訊息的 id 沒有變
    messagesOf.mockResolvedValue({ messages: [message('10')], hasMore: false })
    await wait(30_000)
    expect(messagesOf).toHaveBeenCalledTimes(2)
    expect(theRoom('1')?.messages.map(({ id }) => id)).toEqual(['10'])
  })

  it('開著的聊天室從清單消失時一併清掉，之後再出現會重新讀取訊息', async () => {
    await render()
    await run(() => context.openRoom('1'))
    rooms.mockResolvedValueOnce([room('2')])
    await wait(30_000)
    expect(theRoom('1')).toBeUndefined()
    await wait(30_000)
    expect(messagesOf).toHaveBeenCalledTimes(2)
  })
})

describe('後端模式：傳訊息與加入好友', () => {
  // spectra-scenario: messages-api / 對方看得到我傳的訊息
  it('傳送成功後訊息加到最後、聊天室移到最上方，之後補抓到同一則不會重複', async () => {
    rooms.mockResolvedValue([room('2', { last: '20' }), room('1', { last: '10' })])
    await render()
    await run(() => context.openRoom('1'))
    send.mockResolvedValue({ ok: true, message: message('12', me.id, '午安') })
    const refreshed = deferred<Room[]>()
    rooms.mockReturnValueOnce(refreshed.promise)
    let sent = false
    await run(async () => void (sent = await context.sendMessage('1', '  午安  ')))
    expect(sent).toBe(true)
    expect(send).toHaveBeenCalledWith('1', '午安')
    expect(context.saving).toBe(false)
    expect(context.rooms.map(({ id }) => id)).toEqual(['1', '2'])
    expect(theRoom('1')?.lastMessage?.text).toBe('午安')
    expect(theRoom('1')?.messages.map(({ id }) => id)).toEqual(['10', '12'])

    // 別人在我之前傳的 11 也要補進來，而且 12 只出現一次
    messagesOf.mockResolvedValueOnce({ messages: [message('11'), message('12', me.id, '午安')], hasMore: false })
    await run(() => refreshed.resolve([room('1', { last: '12' }), room('2', { last: '20' })]))
    expect(messagesOf).toHaveBeenLastCalledWith('1', { after: '10', limit: 100 }, expect.any(AbortSignal))
    expect(theRoom('1')?.messages.map(({ id }) => id)).toEqual(['10', '11', '12'])
  })

  // spectra-scenario: messages-api / 傳送失敗時保留草稿
  it('傳送失敗的原因記在那個聊天室；無法確認是否送出時立即重新讀取', async () => {
    rooms.mockResolvedValue([room('1', { last: '10' }), room('2')])
    await render()
    await run(() => context.openRoom('1'))
    send.mockResolvedValueOnce({ ok: false, error: '無法傳送訊息，請稍後再試。', refresh: false, roomGone: false })
    let sent = true
    await run(async () => void (sent = await context.sendMessage('1', '午安')))
    expect(sent).toBe(false)
    expect(theRoom('1')?.sendError).toBe('無法傳送訊息，請稍後再試。')
    expect(theRoom('2')?.sendError).toBeUndefined()
    expect(context.writeError).toBe('')
    expect(context.saving).toBe(false)
    expect(rooms).toHaveBeenCalledTimes(1)

    send.mockResolvedValueOnce({ ok: false, error: '無法確認訊息是否送出，請確認聊天室後再試。', refresh: true, roomGone: false })
    await run(async () => void (await context.sendMessage('1', '午安')))
    expect(theRoom('1')?.sendError).toBe('無法確認訊息是否送出，請確認聊天室後再試。')
    expect(rooms).toHaveBeenCalledTimes(2)

    // 其他操作清掉頁面的提示、別的聊天室傳送成功，都不影響這個聊天室的原因
    await run(() => context.clearWriteError())
    send.mockResolvedValueOnce({ ok: true, message: message('21', me.id, '給別人的') })
    await run(() => context.sendMessage('2', '給別人的'))
    expect(theRoom('1')?.sendError).toBe('無法確認訊息是否送出，請確認聊天室後再試。')

    // 同一個聊天室再送一次成功後才消失
    send.mockResolvedValueOnce({ ok: true, message: message('11', me.id, '午安') })
    await run(() => context.sendMessage('1', '午安'))
    expect(theRoom('1')?.sendError).toBeUndefined()
  })

  it('傳送時聊天室已經不存在：原因顯示在頁面上方並標出聊天室名稱', async () => {
    await render()
    send.mockResolvedValueOnce({ ok: false, error: '這個聊天室已不存在，或你已不是成員。', refresh: true, roomGone: true })
    rooms.mockResolvedValue([room('2')])
    await run(() => context.sendMessage('1', '午安'))
    await wait()
    expect(theRoom('1')).toBeUndefined()
    expect(context.writeError).toBe('聊天室「聊天室 1」已不存在，或你已不是成員。')
  })

  it('傳送失敗過的聊天室之後從清單消失：它的提示一併清掉，不顯示在頁面上方', async () => {
    rooms.mockResolvedValue([room('1', { last: '10' }), room('2')])
    await render()
    send.mockResolvedValueOnce({ ok: false, error: '無法確認訊息是否送出，請確認聊天室後再試。', refresh: true, roomGone: false })
    await run(() => context.sendMessage('1', '午安'))
    await wait()
    expect(theRoom('1')?.sendError).toBe('無法確認訊息是否送出，請確認聊天室後再試。')

    rooms.mockResolvedValue([room('2')])
    await wait(30_000)
    expect(theRoom('1')).toBeUndefined()
    expect(context.writeError).toBe('')
    // 之後又回到清單時，舊的提示不會跟著回來
    rooms.mockResolvedValue([room('1', { last: '10' }), room('2')])
    await wait(30_000)
    expect(theRoom('1')?.sendError).toBeUndefined()
  })

  // spectra-scenario: messages-api / 加入好友後開啟聊天室
  // spectra-scenario: messages-api / 對方已經先加我
  it('加入好友成功後聊天室加入清單並回傳它的 id；已經存在時清單不重複', async () => {
    await render()
    direct.mockResolvedValue({ ok: true, room: { ...room('5', { last: '51' }), kind: 'direct', title: '王小明' } })
    // 加入後的重新讀取還沒回來之前，後端回傳的聊天室就已經在清單裡
    const refreshed = deferred<Room[]>()
    rooms.mockReturnValueOnce(refreshed.promise)
    let id: string | null = null
    await run(async () => void (id = await context.addFriend(other.id)))
    expect(id).toBe('5')
    expect(direct).toHaveBeenCalledWith(me.id, other.id)
    expect(context.rooms.map((entry) => entry.id)).toEqual(['5', '1'])

    rooms.mockResolvedValue([room('5', { last: '51' }), room('1', { last: '10' })])
    await run(() => refreshed.resolve([room('5', { last: '51' }), room('1', { last: '10' })]))
    await run(async () => void (id = await context.addFriend(other.id)))
    expect(id).toBe('5')
    expect(context.rooms.filter((entry) => entry.id === '5')).toHaveLength(1)
  })

  it('寫入之前送出的清單讀取比較晚才回來時丟棄，新的聊天室不會消失', async () => {
    await render()
    // 定時讀取還在路上
    const early = deferred<Room[]>()
    rooms.mockReturnValueOnce(early.promise)
    await wait(30_000)
    direct.mockResolvedValue({ ok: true, room: { ...room('5', { last: '51' }), kind: 'direct', title: '王小明' } })
    const afterWrite = deferred<Room[]>()
    rooms.mockReturnValueOnce(afterWrite.promise)
    await run(() => context.addFriend(other.id))
    expect(context.rooms.map((entry) => entry.id)).toEqual(['5', '1'])

    // 寫入之前送出的那一次回來了：裡面沒有新的聊天室，不採用
    await run(() => early.resolve([room('1', { last: '10' })]))
    expect(context.rooms.map((entry) => entry.id)).toEqual(['5', '1'])
    await run(() => afterWrite.resolve([room('5', { last: '51' }), room('1', { last: '10' })]))
    expect(context.rooms.map((entry) => entry.id)).toEqual(['5', '1'])
  })

  it('訊息還在讀取時傳送成功，讀取之後才失敗：送出的訊息留在畫面上，重新讀取後補回歷史', async () => {
    await render()
    const first = deferred<{ messages: Message[]; hasMore: boolean }>()
    messagesOf.mockReturnValueOnce(first.promise)
    await run(() => context.openRoom('1'))
    send.mockResolvedValue({ ok: true, message: message('11', me.id, '我傳的') })
    rooms.mockResolvedValue([room('1', { last: '11' })])
    await run(() => context.sendMessage('1', '我傳的'))
    expect(theRoom('1')?.messages.map(({ id }) => id)).toEqual(['11'])

    await run(() => first.reject(new ApiError(500, '伺服器錯誤')))
    expect(theRoom('1')?.messagesState).toBe('failed')
    expect(theRoom('1')?.messages.map(({ id }) => id)).toEqual(['11'])
    await wait(30_000)
    expect(theRoom('1')?.messages.map(({ id }) => id)).toEqual(['11'])

    messagesOf.mockResolvedValue({ messages: [message('10'), message('11', me.id, '我傳的')], hasMore: false })
    await run(() => context.reloadMessages('1'))
    expect(theRoom('1')?.messagesState).toBe('ready')
    expect(theRoom('1')?.messages.map(({ id }) => id)).toEqual(['10', '11'])
    expect(send).toHaveBeenCalledTimes(1)
  })

  it('訊息還在讀取時傳送成功，讀取之後回來的是較舊的一頁：兩則都在，補抓後不重複', async () => {
    await render()
    const first = deferred<{ messages: Message[]; hasMore: boolean }>()
    messagesOf.mockReturnValueOnce(first.promise)
    await run(() => context.openRoom('1'))
    send.mockResolvedValue({ ok: true, message: message('12', me.id, '我傳的') })
    rooms.mockResolvedValue([room('1', { last: '12' })])
    await run(() => context.sendMessage('1', '我傳的'))

    await run(() => first.resolve({ messages: [message('10')], hasMore: false }))
    expect(theRoom('1')?.messages.map(({ id }) => id)).toEqual(['10', '12'])

    // 同步位置停在後端連續讀到的 10：補抓時從 10 之後讀，別人在我之前傳的 11 不會漏
    messagesOf.mockClear()
    messagesOf.mockResolvedValue({ messages: [message('11'), message('12', me.id, '我傳的')], hasMore: false })
    await wait(30_000)
    expect(messagesOf).toHaveBeenCalledWith('1', { after: '10', limit: 100 }, expect.anything())
    expect(theRoom('1')?.messages.map(({ id }) => id)).toEqual(['10', '11', '12'])
    expect(send).toHaveBeenCalledTimes(1)
  })

  it('訊息讀取失敗的聊天室傳送成功後，把歷史訊息補回來', async () => {
    messagesOf.mockRejectedValueOnce(new ApiError(0, '連線失敗'))
    await render()
    await run(() => context.openRoom('1'))
    expect(theRoom('1')?.messagesState).toBe('failed')

    send.mockResolvedValue({ ok: true, message: message('11', me.id, '我傳的') })
    rooms.mockResolvedValue([room('1', { last: '11' })])
    messagesOf.mockResolvedValue({ messages: [message('10'), message('11', me.id, '我傳的')], hasMore: false })
    await run(() => context.sendMessage('1', '我傳的'))
    await wait()
    expect(theRoom('1')?.messagesState).toBe('ready')
    expect(theRoom('1')?.messages.map(({ id }) => id)).toEqual(['10', '11'])
  })

  it('加入好友失敗時顯示提示，對象無效時重新讀取通訊錄', async () => {
    await render()
    direct.mockResolvedValueOnce({ ok: false, error: '這位員工不存在或帳號已停用，無法加入好友。', refreshDirectory: true })
    let id: string | null = 'x'
    await run(async () => void (id = await context.addFriend(other.id)))
    expect(id).toBeNull()
    expect(context.writeError).toBe('這位員工不存在或帳號已停用，無法加入好友。')
    expect(directory).toHaveBeenCalledTimes(1)
  })

  // spectra-scenario: messages-api / 通訊錄讀取失敗
  it('通訊錄在第一次停在通訊管理時讀取，失敗時標示失敗，可以重新讀取', async () => {
    directory.mockRejectedValueOnce(new ApiError(0, '無法連線到伺服器'))
    await render()
    expect(directory).not.toHaveBeenCalled()
    await run(() => void context.watch())
    expect(context.directoryState).toBe('failed')
    const contact = { id: other.id, name: '王小明', employeeNumber: 'E1', department: '資訊部', email: '' }
    directory.mockResolvedValue([contact])
    await run(() => context.refreshDirectory())
    expect(context.directoryState).toBe('ready')
    expect(context.directory).toEqual([contact])
  })
})

describe('後端模式：已讀與靜音', () => {
  // spectra-scenario: messages-api / 開啟聊天室後未讀數歸零
  it('回報已讀取的最新一則並立即把未讀數歸零，同一則不重複回報', async () => {
    rooms.mockResolvedValue([room('1', { last: '10', unread: 2 }), room('2', { unread: 1 })])
    await render()
    await run(() => context.openRoom('1'))
    expect(pending).toBe(3)
    const saved = deferred<boolean>()
    read.mockReturnValueOnce(saved.promise)
    await run(() => context.markRead('1'))
    expect(read).toHaveBeenCalledWith('1', '10')
    expect(theRoom('1')?.unread).toBe(0)
    expect(pending).toBe(1)

    // 回報途中較早的清單回來，未讀數不會跳回去
    await wait(30_000)
    expect(theRoom('1')?.unread).toBe(0)
    await run(() => context.markRead('1'))
    expect(read).toHaveBeenCalledTimes(1)
    await run(() => saved.resolve(true))
    expect(context.writeError).toBe('')
  })

  // spectra-scenario: messages-api / 沒有捲到最底時不回報
  it('有新訊息時未讀數回到後端的數字，再回報時送新的訊息 id', async () => {
    rooms.mockResolvedValue([room('1', { last: '10', unread: 1 })])
    await render()
    await run(() => context.openRoom('1'))
    await run(() => context.markRead('1'))
    rooms.mockResolvedValue([room('1', { last: '11', unread: 1 })])
    messagesOf.mockResolvedValueOnce({ messages: [message('11')], hasMore: false })
    await wait(30_000)
    expect(theRoom('1')?.unread).toBe(1)
    expect(read).toHaveBeenCalledTimes(1)
    await run(() => context.markRead('1'))
    expect(read).toHaveBeenLastCalledWith('1', '11')
  })

  it('已讀沒有存成功時顯示提示並恢復未讀數，下一次存成功後提示消失', async () => {
    rooms.mockResolvedValue([room('1', { last: '10', unread: 2 })])
    await render()
    await run(() => context.openRoom('1'))
    read.mockResolvedValueOnce(false)
    await run(() => context.markRead('1'))
    expect(context.writeError).toBe('無法儲存已讀狀態，離開後未讀數可能會恢復。')
    expect(theRoom('1')?.unread).toBe(2)
    await run(() => context.markRead('1'))
    expect(read).toHaveBeenCalledTimes(1)

    await wait(30_000)
    await run(() => context.markRead('1'))
    expect(read).toHaveBeenCalledTimes(2)
    expect(context.writeError).toBe('')
    expect(theRoom('1')?.unread).toBe(0)
  })

  it('靜音存成功後更新聊天室的靜音狀態，失敗時顯示提示', async () => {
    rooms.mockResolvedValue([room('1', { unread: 3 })])
    await render()
    mute.mockResolvedValueOnce({ ok: true })
    rooms.mockResolvedValue([room('1', { unread: 3, muted: true })])
    let saved = false
    await run(async () => void (saved = await context.setRoomSettings('1', { muted: true })))
    expect(saved).toBe(true)
    expect(mute).toHaveBeenCalledWith('1', true)
    expect(theRoom('1')?.settings[me.id]?.muted).toBe(true)
    expect(theRoom('1')?.unread).toBe(3)
    expect(pending).toBe(0)
    // 存成功後立即重新讀取一次
    expect(rooms).toHaveBeenCalledTimes(2)

    mute.mockResolvedValueOnce({ ok: false, error: '無法儲存通知設定，請稍後再試。' })
    await run(async () => void (saved = await context.setRoomSettings('1', { muted: false })))
    expect(saved).toBe(false)
    expect(context.writeError).toBe('無法儲存通知設定，請稍後再試。')
    expect(theRoom('1')?.settings[me.id]?.muted).toBe(true)
  })

  it('還沒串接的寫入不支援', async () => {
    await render()
    expect(await context.addRoom(room('9'))).toBe(false)
    expect(await context.updateRoom('1', (entry) => entry)).toBe(false)
    expect(await context.leaveGroup('1')).toBe(false)
  })
})
