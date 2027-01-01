// @vitest-environment happy-dom
import { act, StrictMode, useEffect } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { CurrentUserContext } from '../../auth/currentUserContext'
import { ApiError } from '../../lib/api/client'
import { mockUsers } from '../../mocks/users'
import {
  deleteMember,
  fetchDirectory,
  fetchMessages,
  fetchPinned,
  fetchRoom,
  fetchRooms,
  postDirect,
  postGroup,
  postLeave,
  postMembers,
  postMessage,
  putAvatar,
  putManager,
  putMute,
  putPin,
  putRead,
} from './api'
import { ApiMessagesProvider } from './ApiMessagesProvider'
import { useMessages, useMessagesPendingCount, type MessagesContextValue } from './messagesContext'
import type { Message, Room } from './messagesData'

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
  putPin: vi.fn(),
  deleteMember: vi.fn(),
  fetchRoom: vi.fn(),
  postGroup: vi.fn(),
  postLeave: vi.fn(),
  postMembers: vi.fn(),
  putAvatar: vi.fn(),
  putManager: vi.fn(),
  fetchPinned: vi.fn(),
}))

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const rooms = vi.mocked(fetchRooms)
const messagesOf = vi.mocked(fetchMessages)
const directory = vi.mocked(fetchDirectory)
const send = vi.mocked(postMessage)
const direct = vi.mocked(postDirect)
const read = vi.mocked(putRead)
const mute = vi.mocked(putMute)
const pin = vi.mocked(putPin)
const pinnedOf = vi.mocked(fetchPinned)
const group = vi.mocked(postGroup)
const invite = vi.mocked(postMembers)
const remove = vi.mocked(deleteMember)
const manager = vi.mocked(putManager)
const leave = vi.mocked(postLeave)
const avatar = vi.mocked(putAvatar)
const oneRoom = vi.mocked(fetchRoom)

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
/** 這個聊天室還沒由後端確認的訊息，寫成「文字:狀態」 */
const pendingOf = (id: string) => (theRoom(id)?.pending ?? []).map(({ text, state }) => `${text}:${state}`)
type Sent = Awaited<ReturnType<typeof postMessage>>
const FAILED: Sent = { ok: false, error: '無法傳送訊息，請稍後再試。', unknown: false, roomGone: false }
const UNKNOWN: Sent = { ok: false, error: '無法確認訊息是否送出，請確認聊天室後再試。', unknown: true, roomGone: false }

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
  for (const mock of [
    rooms,
    messagesOf,
    directory,
    send,
    direct,
    read,
    mute,
    pin,
    pinnedOf,
    group,
    invite,
    remove,
    manager,
    leave,
    avatar,
    oneRoom,
  ])
    mock.mockReset()
})

describe('後端模式：讀取聊天室清單', () => {
  it('讀到之前是載入中，讀到後列出後端的聊天室，沒有為了列表讀取訊息', async () => {
    const first = deferred<Room[]>()
    rooms.mockReturnValueOnce(first.promise)
    await render()
    expect(context.loadState).toBe('loading')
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

describe('後端模式：訊息先顯示再依序送出', () => {
  beforeEach(() => {
    rooms.mockResolvedValue([room('2', { last: '20' }), room('1', { last: '10' })])
  })

  // spectra-scenario: messages-api / 等待回應時可以連續傳送
  it('排進待送清單就回傳成功，不佔用 saving；同一個聊天室一次只送一則', async () => {
    await render()
    await run(() => context.openRoom('1'))
    const first = deferred<Sent>()
    send.mockReturnValueOnce(first.promise)
    let sent = false
    await run(async () => void (sent = await context.sendMessage('1', '  第一則  ')))
    expect(sent).toBe(true)
    expect(context.saving).toBe(false)
    await run(() => context.sendMessage('1', '第二則'))
    expect(pendingOf('1')).toEqual(['第一則:sending', '第二則:queued'])
    expect(send).toHaveBeenCalledTimes(1)
    expect(send).toHaveBeenLastCalledWith('1', '第一則', undefined, expect.any(String))

    send.mockResolvedValueOnce({ ok: true, message: message('12', me.id, '第二則') })
    await run(() => first.resolve({ ok: true, message: message('11', me.id, '第一則') }))
    expect(send).toHaveBeenCalledTimes(2)
    expect(send).toHaveBeenLastCalledWith('1', '第二則', undefined, expect.any(String))
    expect(pendingOf('1')).toEqual([])
    expect(theRoom('1')?.messages.map(({ id }) => id)).toEqual(['10', '11', '12'])
  })

  it('內容只有空白時不排入', async () => {
    await render()
    let sent = true
    await run(async () => void (sent = await context.sendMessage('1', '   ')))
    expect(sent).toBe(false)
    expect(pendingOf('1')).toEqual([])
    expect(send).not.toHaveBeenCalled()
  })

  it('有訊息正在傳送的聊天室排到最上方，預覽是那一則；不同聊天室互不等待', async () => {
    await render()
    expect(context.rooms.map(({ id }) => id)).toEqual(['2', '1'])
    send.mockReturnValue(new Promise(() => {}))
    await run(() => context.sendMessage('1', '給一的'))
    expect(context.rooms.map(({ id }) => id)).toEqual(['1', '2'])
    expect(theRoom('1')?.lastMessage?.text).toBe('給一的')
    await run(() => context.sendMessage('2', '給二的'))
    expect(send).toHaveBeenCalledTimes(2)
    expect(pendingOf('2')).toEqual(['給二的:sending'])
  })

  // spectra-scenario: messages-api / 一則失敗不影響後面的訊息
  // spectra-scenario: messages-api / 傳送失敗的訊息留在聊天室並可以重新傳送
  it('一則失敗不擋後面的訊息；未送出的可以重新傳送或刪除', async () => {
    await render()
    await run(() => context.openRoom('1'))
    send.mockResolvedValueOnce(FAILED).mockResolvedValueOnce({ ok: true, message: message('11', me.id, '乙') })
    await run(async () => {
      void context.sendMessage('1', '甲')
      void context.sendMessage('1', '乙')
    })
    expect(theRoom('1')?.pending).toMatchObject([{ text: '甲', state: 'failed', error: '無法傳送訊息，請稍後再試。' }])
    expect(theRoom('1')?.messages.map(({ text }) => text)).toEqual(['訊息 10', '乙'])
    // 未送出的那一則不當作列表預覽
    expect(theRoom('1')?.lastMessage?.text).not.toBe('甲')
    expect(context.writeError).toBe('')

    // 重新傳送：以相同內容再送一次
    send.mockResolvedValueOnce({ ok: true, message: message('12', me.id, '甲') })
    await run(() => context.retrySend('1', theRoom('1')!.pending![0].localId))
    expect(send).toHaveBeenLastCalledWith('1', '甲', undefined, expect.any(String))
    expect(pendingOf('1')).toEqual([])
    expect(theRoom('1')?.messages.map(({ text }) => text)).toEqual(['訊息 10', '乙', '甲'])

    // 刪除：從畫面消失，不再送
    send.mockResolvedValueOnce(FAILED)
    await run(() => context.sendMessage('1', '丙'))
    await run(() => context.discardPending('1', theRoom('1')!.pending![0].localId))
    expect(pendingOf('1')).toEqual([])
    expect(send).toHaveBeenCalledTimes(4)
  })

  it('傳送中的訊息不能刪除', async () => {
    await render()
    send.mockReturnValue(new Promise(() => {}))
    await run(() => context.sendMessage('1', '午安'))
    await run(() => context.discardPending('1', theRoom('1')!.pending![0].localId))
    expect(pendingOf('1')).toEqual(['午安:sending'])
  })

  // spectra-scenario: messages-api / 回應比定時重新讀取晚回來時不重複
  it('定時重新讀取比回應早讀到這則訊息：畫面只有一則，沒有傳送中的標示', async () => {
    await render()
    await run(() => context.openRoom('1'))
    const response = deferred<Sent>()
    send.mockReturnValueOnce(response.promise)
    await run(() => context.sendMessage('1', '午安'))
    expect(pendingOf('1')).toEqual(['午安:sending'])

    rooms.mockResolvedValue([room('1', { last: '11' }), room('2', { last: '20' })])
    messagesOf.mockResolvedValueOnce({ messages: [message('11', me.id, '午安')], hasMore: false })
    await wait(30_000)
    expect(pendingOf('1')).toEqual([])
    expect(theRoom('1')?.messages.map(({ id }) => id)).toEqual(['10', '11'])

    await run(() => response.resolve({ ok: true, message: message('11', me.id, '午安') }))
    expect(pendingOf('1')).toEqual([])
    expect(theRoom('1')?.messages.map(({ id }) => id)).toEqual(['10', '11'])
  })

  it('傳送中先被隱藏的其實是別的分頁傳的相同文字：回應回來後兩則都在，沒有殘留', async () => {
    await render()
    await run(() => context.openRoom('1'))
    const response = deferred<Sent>()
    send.mockReturnValueOnce(response.promise)
    await run(() => context.sendMessage('1', '好'))
    rooms.mockResolvedValue([room('1', { last: '11' }), room('2', { last: '20' })])
    messagesOf.mockResolvedValueOnce({ messages: [message('11', me.id, '好')], hasMore: false })
    await wait(30_000)
    expect(pendingOf('1')).toEqual([])
    await run(() => response.resolve({ ok: true, message: message('12', me.id, '好') }))
    expect(pendingOf('1')).toEqual([])
    expect(theRoom('1')?.messages.map(({ id }) => id)).toEqual(['10', '11', '12'])
  })

  // spectra-scenario: messages-api / 被隱藏的訊息其實沒有送出
  it('傳送中先被隱藏，結果這次傳送其實失敗：這一則重新顯示為未送出', async () => {
    await render()
    await run(() => context.openRoom('1'))
    const response = deferred<Sent>()
    send.mockReturnValueOnce(response.promise)
    await run(() => context.sendMessage('1', '好'))
    rooms.mockResolvedValue([room('1', { last: '11' }), room('2', { last: '20' })])
    messagesOf.mockResolvedValueOnce({ messages: [message('11', me.id, '好')], hasMore: false })
    await wait(30_000)
    expect(pendingOf('1')).toEqual([])
    await run(() => response.resolve(FAILED))
    expect(pendingOf('1')).toEqual(['好:failed'])
    expect(theRoom('1')?.messages.map(({ id }) => id)).toEqual(['10', '11'])
  })
})

describe('後端模式：識別碼與自動重送', () => {
  const keys = () => send.mock.calls.map((call) => call[3])
  const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/

  // spectra-scenario: messages-api / 內容相同的兩則訊息識別碼不同
  it('每則訊息有自己的識別碼（UUID），內容相同也不同', async () => {
    await render()
    send.mockResolvedValueOnce({ ok: true, message: message('11', me.id, '好') })
    send.mockResolvedValueOnce({ ok: true, message: message('12', me.id, '好') })
    await run(async () => {
      void context.sendMessage('1', '好')
      void context.sendMessage('1', '好')
    })
    await wait()
    expect(keys()).toHaveLength(2)
    expect(keys()[0]).toMatch(UUID)
    expect(keys()[1]).toMatch(UUID)
    expect(keys()[0]).not.toBe(keys()[1])
  })

  // spectra-scenario: messages-api / 重新傳送沿用同一個識別碼
  it('後端拒絕後按重新傳送：用同一個識別碼', async () => {
    await render()
    send.mockResolvedValueOnce(FAILED)
    await run(() => context.sendMessage('1', '午安'))
    expect(pendingOf('1')).toEqual(['午安:failed'])
    send.mockResolvedValueOnce({ ok: true, message: message('11', me.id, '午安') })
    await run(() => context.retrySend('1', theRoom('1')!.pending![0].localId))
    expect(keys()).toHaveLength(2)
    expect(keys()[1]).toBe(keys()[0])
  })

  // spectra-scenario: messages-api / 後端明確拒絕時不自動重送
  it('後端明確拒絕：標示未送出，不自動重送', async () => {
    await render()
    send.mockResolvedValue(FAILED)
    await run(() => context.sendMessage('1', '午安'))
    await wait(60_000)
    expect(send).toHaveBeenCalledTimes(1)
    expect(pendingOf('1')).toEqual(['午安:failed'])
  })

  // spectra-scenario: messages-api / 第一次逾時、自動重送成功
  it('第一次連不上：維持傳送中，2 秒後用同一個識別碼自動重送，成功後只有一則', async () => {
    await render()
    await run(() => context.openRoom('1'))
    send.mockResolvedValueOnce(UNKNOWN).mockResolvedValueOnce({ ok: true, message: message('11', me.id, '收到了嗎') })
    await run(() => context.sendMessage('1', '收到了嗎'))
    expect(pendingOf('1')).toEqual(['收到了嗎:sending'])
    await wait(1_999)
    expect(send).toHaveBeenCalledTimes(1)
    expect(pendingOf('1')).toEqual(['收到了嗎:sending'])
    await wait(1)
    expect(send).toHaveBeenCalledTimes(2)
    expect(keys()[1]).toBe(keys()[0])
    expect(pendingOf('1')).toEqual([])
    expect(theRoom('1')?.messages.map(({ text }) => text)).toEqual(['訊息 10', '收到了嗎'])
  })

  // spectra-scenario: messages-api / 一直連不上
  it('一直連不上：依 2、5、10 秒自動重送 3 次，總共送 4 次後才標示無法確認', async () => {
    rooms.mockRejectedValue(new ApiError(0, '無法連線到伺服器'))
    rooms.mockResolvedValueOnce([room('1', { last: '10' }), room('2', { last: '20' })])
    await render()
    send.mockResolvedValue(UNKNOWN)
    await run(() => context.sendMessage('1', '午安'))
    const sentAt = [0, 2_000, 5_000, 10_000]
    for (const [index, delay] of sentAt.entries()) {
      await wait(delay)
      expect(send).toHaveBeenCalledTimes(index + 1)
      expect(pendingOf('1')).toEqual([index < 3 ? '午安:sending' : '午安:unknown'])
    }
    expect(new Set(keys()).size).toBe(1)
    // 清單一直讀不到：不再自動送
    await wait(120_000)
    expect(send).toHaveBeenCalledTimes(4)
  })

  it('自動重送期間，同一個聊天室後面的訊息排隊等待；別的聊天室不受影響', async () => {
    await render()
    send.mockImplementation(async (id, text) =>
      text === '第一則' && send.mock.calls.filter((call) => call[1] === '第一則').length < 2
        ? UNKNOWN
        : { ok: true, message: message(id === '1' ? (text === '第一則' ? '11' : '12') : '21', me.id, text) },
    )
    await run(async () => {
      void context.sendMessage('1', '第一則')
      void context.sendMessage('1', '第二則')
      void context.sendMessage('2', '另一間')
    })
    expect(pendingOf('1')).toEqual(['第一則:sending', '第二則:queued'])
    expect(pendingOf('2')).toEqual([])
    await wait(2_000)
    expect(send.mock.calls.map((call) => call[1])).toEqual(['第一則', '另一間', '第一則', '第二則'])
    expect(pendingOf('1')).toEqual([])
  })

  // spectra-scenario: messages-api / 連線恢復後再送一次
  it('無法確認超過 30 秒後清單讀取成功：用同一個識別碼再送一次', async () => {
    await render()
    await run(() => context.openRoom('1'))
    send.mockResolvedValue(UNKNOWN)
    await run(() => context.sendMessage('1', '午安'))
    // 2 + 5 + 10 秒後第 4 次送出；這期間清單讀取成功也不會多送
    await wait(17_000)
    expect(send).toHaveBeenCalledTimes(4)
    expect(pendingOf('1')).toEqual(['午安:unknown'])
    // 第 30 秒的清單讀取：距離上一次送出（第 17 秒）還不到 30 秒，不送
    await wait(25_000)
    expect(send).toHaveBeenCalledTimes(4)

    // 第 60 秒的清單讀取：已超過 30 秒，再送一次
    send.mockResolvedValue({ ok: true, message: message('11', me.id, '午安') })
    await wait(20_000)
    expect(send).toHaveBeenCalledTimes(5)
    expect(new Set(keys()).size).toBe(1)
    expect(pendingOf('1')).toEqual([])
    expect(theRoom('1')?.messages.map(({ id }) => id)).toEqual(['10', '11'])
  })

  it('連線恢復後再送的那一次仍然沒有結果：回到無法確認，不再接著自動重送', async () => {
    await render()
    send.mockResolvedValue(UNKNOWN)
    await run(() => context.sendMessage('1', '午安'))
    await wait(17_000)
    expect(send).toHaveBeenCalledTimes(4)
    await wait(45_000)
    expect(send).toHaveBeenCalledTimes(5)
    expect(pendingOf('1')).toEqual(['午安:unknown'])
    await wait(20_000)
    expect(send).toHaveBeenCalledTimes(5)
  })

  // spectra-scenario: messages-api / 排在前面的訊息還沒等夠久
  it('兩則都無法確認：排在前面的還沒等夠久時，後面已經等夠久的照樣重送；一直沒有結果時兩則輪流', async () => {
    await render()
    send.mockResolvedValue(UNKNOWN)
    await run(async () => {
      void context.sendMessage('1', 'A')
      void context.sendMessage('1', 'B')
    })
    // A 在第 0、2、7、17 秒送出，B 接著在第 17、19、24、34 秒送出
    await wait(34_000)
    expect(send).toHaveBeenCalledTimes(8)
    expect(pendingOf('1')).toEqual(['A:unknown', 'B:unknown'])
    const resent = () => send.mock.calls.slice(8).map((call) => call[1])
    // 第 60 秒的清單讀取：A 已過 43 秒，B 才 26 秒，只送 A
    await wait(26_000)
    expect(resent()).toEqual(['A'])
    // 第 90 秒：A 剛送過（30 秒，還沒超過），B 已過 56 秒：送 B，不因為 A 排在前面而整間跳過
    await wait(30_000)
    expect(resent()).toEqual(['A', 'B'])
    // 之後一直沒有結果：每次讀取送上一次送出最早的那一則
    await wait(120_000)
    expect(resent()).toEqual(['A', 'B', 'A', 'B', 'A', 'B'])
    expect(pendingOf('1')).toEqual(['A:unknown', 'B:unknown'])
    // 每一則從頭到尾都用自己的識別碼
    const keysOf = (text: string) => new Set(send.mock.calls.filter((call) => call[1] === text).map((call) => call[3]))
    expect(keysOf('A').size).toBe(1)
    expect(keysOf('B').size).toBe(1)
    expect([...keysOf('A')][0]).not.toBe([...keysOf('B')][0])
  })

  // spectra-scenario: messages-api / 其中一則一直沒有結果
  it('兩則都等夠久：先送上一次送出最早的；它又沒有結果時下一輪換另一則，同一個聊天室不會同時送兩則', async () => {
    await render()
    send.mockResolvedValue(UNKNOWN)
    await run(async () => {
      void context.sendMessage('1', 'A')
      void context.sendMessage('1', 'B')
    })
    await wait(34_000)
    expect(pendingOf('1')).toEqual(['A:unknown', 'B:unknown'])
    const resent = () => send.mock.calls.slice(8).map((call) => call[1])
    // 分頁在背景時不讀取清單；第 94 秒回到前景時兩則都超過 30 秒（A 77 秒、B 60 秒）：送 A，它又沒有結果
    await setVisibility('hidden')
    await wait(60_000)
    expect(resent()).toEqual([])
    await setVisibility('visible')
    await wait()
    expect(resent()).toEqual(['A'])
    expect(pendingOf('1')).toEqual(['A:unknown', 'B:unknown'])
    // 第 125 秒再回到前景，兩則又都超過 30 秒（A 31 秒、B 91 秒）：這次輪到 B
    await setVisibility('hidden')
    await wait(31_000)
    const slow = deferred<Sent>()
    send.mockReturnValueOnce(slow.promise)
    await setVisibility('visible')
    await wait()
    expect(resent()).toEqual(['A', 'B'])
    expect(pendingOf('1')).toEqual(['A:unknown', 'B:sending'])
    // B 還在等回應：這期間清單讀取成功也不會再送 A
    await wait(60_000)
    expect(resent()).toEqual(['A', 'B'])
    await run(() => slow.resolve({ ok: true, message: message('11', me.id, 'B') }))
    expect(theRoom('1')?.pending?.some(({ text }) => text === 'B')).toBe(false)
    const keysOf = (text: string) => new Set(send.mock.calls.filter((call) => call[1] === text).map((call) => call[3]))
    expect(keysOf('B').size).toBe(1)
  })

  it('無法確認的訊息按重新傳送：用同一個識別碼，重新開始自動重送', async () => {
    rooms.mockRejectedValue(new ApiError(0, '無法連線到伺服器'))
    rooms.mockResolvedValueOnce([room('1', { last: '10' }), room('2', { last: '20' })])
    await render()
    send.mockResolvedValue(UNKNOWN)
    await run(() => context.sendMessage('1', '午安'))
    await wait(17_000)
    expect(pendingOf('1')).toEqual(['午安:unknown'])
    send.mockResolvedValueOnce(UNKNOWN).mockResolvedValueOnce({ ok: true, message: message('11', me.id, '午安') })
    await run(() => context.retrySend('1', theRoom('1')!.pending![0].localId))
    expect(pendingOf('1')).toEqual(['午安:sending'])
    await wait(2_000)
    expect(send).toHaveBeenCalledTimes(6)
    expect(new Set(keys()).size).toBe(1)
    expect(pendingOf('1')).toEqual([])
  })

  // spectra-scenario: messages-api / 自動重送期間後端的那一則先讀回來
  // spectra-scenario: messages-api / 後端回應之前已經建立
  it('後端其實已收到、回應遺失：重新讀取先讀到那一則時不會出現兩次，重送的回應（同一則）回來後仍只有一則', async () => {
    await render()
    await run(() => context.openRoom('1'))
    const again = deferred<Sent>()
    send.mockResolvedValueOnce(UNKNOWN).mockReturnValueOnce(again.promise)
    rooms.mockResolvedValue([room('1', { last: '11' }), room('2', { last: '20' })])
    messagesOf.mockResolvedValueOnce({ messages: [message('11', me.id, '午安')], hasMore: false })
    await run(() => context.sendMessage('1', '午安'))
    await wait(5_000)
    expect(send).toHaveBeenCalledTimes(2)
    await run(() => context.reload())
    expect(theRoom('1')?.messages.map(({ id }) => id)).toEqual(['10', '11'])
    expect(pendingOf('1')).toEqual([])

    await run(() => again.resolve({ ok: true, message: message('11', me.id, '午安') }))
    expect(pendingOf('1')).toEqual([])
    expect(theRoom('1')?.messages.map(({ id }) => id)).toEqual(['10', '11'])
  })

  // spectra-scenario: messages-api / 另一個分頁傳了相同文字
  it('無法確認的「好」不會因為讀到另一個分頁傳的「好」而消失', async () => {
    rooms.mockResolvedValue([room('1', { last: '10' }), room('2', { last: '20' })])
    await render()
    await run(() => context.openRoom('1'))
    send.mockResolvedValue(UNKNOWN)
    await run(() => context.sendMessage('1', '好'))
    await wait(17_000)
    expect(pendingOf('1')).toEqual(['好:unknown'])
    rooms.mockResolvedValue([room('1', { last: '11' }), room('2', { last: '20' })])
    messagesOf.mockResolvedValueOnce({ messages: [message('11', me.id, '好')], hasMore: false })
    await run(() => context.reload())
    expect(theRoom('1')?.messages.map(({ id }) => id)).toEqual(['10', '11'])
    expect(pendingOf('1')).toEqual(['好:unknown'])
  })

  it('自動重送的等待期間聊天室從清單消失：待送訊息清除，不再送', async () => {
    await render()
    send.mockResolvedValue(UNKNOWN)
    await run(() => context.sendMessage('1', '午安'))
    rooms.mockResolvedValue([room('2', { last: '20' })])
    await run(() => context.reload())
    await wait(60_000)
    expect(send).toHaveBeenCalledTimes(1)
    expect(theRoom('1')).toBeUndefined()
  })

  it('登入者換人後，前一位等待中的自動重送不會再送', async () => {
    await render()
    send.mockResolvedValue(UNKNOWN)
    await run(() => context.sendMessage('1', '甲的訊息'))
    rooms.mockResolvedValue([room('1', { last: '10', userId: other.id })])
    await render(other)
    await wait(60_000)
    expect(send).toHaveBeenCalledTimes(1)
    expect(context.rooms.flatMap((entry) => entry.pending ?? [])).toEqual([])
  })
})

describe('後端模式：聊天室已不存在與換人登入時的待送訊息', () => {
  // spectra-scenario: messages-api / 聊天室已不存在時清除還沒送出的訊息
  it('後端回 404：這個聊天室還沒送出的訊息全部清除，排在後面的不再送', async () => {
    await render()
    send.mockResolvedValueOnce({ ok: false, error: '這個聊天室已不存在，或你已不是成員。', unknown: false, roomGone: true })
    rooms.mockResolvedValue([room('2', { last: '20' })])
    await run(async () => {
      void context.sendMessage('1', '甲')
      void context.sendMessage('1', '乙')
    })
    await wait()
    expect(send).toHaveBeenCalledTimes(1)
    expect(theRoom('1')).toBeUndefined()
    expect(pendingOf('2')).toEqual([])
    expect(context.writeError).toBe('聊天室「聊天室 1」已不存在，或你已不是成員。')
  })

  // spectra-scenario: messages-api / 換人登入後看不到前一位還沒送出的訊息
  it('登入者換人：前一位還沒送出的訊息不會出現', async () => {
    await render()
    send.mockResolvedValueOnce(FAILED)
    await run(() => context.sendMessage('1', '甲的訊息'))
    expect(pendingOf('1')).toEqual(['甲的訊息:failed'])

    rooms.mockResolvedValue([room('1', { last: '10', userId: other.id })])
    await render(other)
    await wait()
    expect(context.rooms.flatMap((entry) => entry.pending ?? [])).toEqual([])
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
    expect(send).toHaveBeenCalledWith('1', '午安', undefined, expect.any(String))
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

  it('傳送時聊天室已經不存在：原因顯示在頁面上方並標出聊天室名稱', async () => {
    await render()
    send.mockResolvedValueOnce({ ok: false, error: '這個聊天室已不存在，或你已不是成員。', unknown: false, roomGone: true })
    rooms.mockResolvedValue([room('2')])
    await run(() => context.sendMessage('1', '午安'))
    await wait()
    expect(theRoom('1')).toBeUndefined()
    expect(context.writeError).toBe('聊天室「聊天室 1」已不存在，或你已不是成員。')
  })

  it('傳送沒有成功過的聊天室之後從清單消失：還沒送出的訊息一併清掉，之後回到清單也不會跟著回來', async () => {
    rooms.mockResolvedValue([room('1', { last: '10' }), room('2')])
    await render()
    send.mockResolvedValueOnce(FAILED)
    await run(() => context.sendMessage('1', '午安'))
    await wait()
    expect(pendingOf('1')).toEqual(['午安:failed'])

    rooms.mockResolvedValue([room('2')])
    await wait(30_000)
    expect(theRoom('1')).toBeUndefined()
    expect(context.writeError).toBe('')
    rooms.mockResolvedValue([room('1', { last: '10' }), room('2')])
    await wait(30_000)
    expect(pendingOf('1')).toEqual([])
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
})

describe('後端模式：釘選', () => {
  const pinnedRoom = (ids: string[]): Room => ({ ...room('1', { last: '10' }), pinnedIds: ids })

  // spectra-scenario: messages-api / 釘選的訊息不在已讀取的訊息裡
  it('開著的聊天室有釘選時讀取釘選訊息的內容，名單沒變就不重讀', async () => {
    rooms.mockResolvedValue([pinnedRoom(['3'])])
    pinnedOf.mockResolvedValue([message('3', other.id, '週五交報告')])
    await render()
    await run(() => context.openRoom('1'))
    await wait()
    expect(pinnedOf).toHaveBeenCalledTimes(1)
    expect(theRoom('1')?.pinnedIds).toEqual(['3'])
    expect(theRoom('1')?.pinnedMessages?.map(({ text }) => text)).toEqual(['週五交報告'])
    expect(theRoom('1')?.messages.map(({ id }) => id)).toEqual(['10'])

    await wait(30_000)
    expect(pinnedOf).toHaveBeenCalledTimes(1)
  })

  // spectra-scenario: messages-api / 釘選後所有成員都看得到
  it('別人釘選後，下一次重新讀取就讀到新的釘選訊息', async () => {
    rooms.mockResolvedValue([pinnedRoom([])])
    await render()
    await run(() => context.openRoom('1'))
    await wait()
    expect(pinnedOf).not.toHaveBeenCalled()
    expect(theRoom('1')?.pinnedMessages).toEqual([])

    rooms.mockResolvedValue([pinnedRoom(['10'])])
    pinnedOf.mockResolvedValue([message('10')])
    await wait(30_000)
    expect(theRoom('1')?.pinnedMessages?.map(({ id }) => id)).toEqual(['10'])
  })

  // spectra-scenario: messages-api / 取消釘選
  it('釘選與取消釘選：成功後名單立刻更新並重新讀取清單', async () => {
    rooms.mockResolvedValue([pinnedRoom([])])
    await render()
    await run(() => context.openRoom('1'))
    pin.mockResolvedValue({ ok: true, value: undefined })
    rooms.mockResolvedValue([pinnedRoom(['10'])])
    pinnedOf.mockResolvedValue([message('10')])
    const before = rooms.mock.calls.length
    let saved = false
    await run(async () => void (saved = await context.setPinned('1', '10', true)))
    expect(saved).toBe(true)
    expect(pin).toHaveBeenCalledWith('1', '10', true)
    expect(theRoom('1')?.pinnedIds).toEqual(['10'])
    expect(rooms.mock.calls.length).toBe(before + 1)

    rooms.mockResolvedValue([pinnedRoom([])])
    await run(() => context.setPinned('1', '10', false))
    expect(pin).toHaveBeenLastCalledWith('1', '10', false)
    expect(theRoom('1')?.pinnedIds).toEqual([])
    expect(theRoom('1')?.pinnedMessages).toEqual([])
  })

  it('釘選失敗時顯示提示，名單不變', async () => {
    rooms.mockResolvedValue([pinnedRoom([])])
    await render()
    pin.mockResolvedValue({ ok: false, error: '聊天室、成員或訊息已不存在。', refresh: true, refreshDirectory: false })
    let saved = true
    await run(async () => void (saved = await context.setPinned('1', '10', true)))
    expect(saved).toBe(false)
    expect(context.writeError).toBe('聊天室、成員或訊息已不存在。')
    expect(theRoom('1')?.pinnedIds).toEqual([])
    expect(context.saving).toBe(false)
  })

  it('失敗的提示只在那一次重新讀取期間不被清掉，之後開啟別的視窗時照常清除', async () => {
    rooms.mockResolvedValue([pinnedRoom([])])
    await render()
    pin.mockResolvedValue({ ok: false, error: '無法確認是否儲存成功，請確認後再試。', refresh: true, refreshDirectory: false })
    const list = deferred<Room[]>()
    rooms.mockReturnValueOnce(list.promise)
    await run(() => context.setPinned('1', '10', true))
    // 重新讀取還沒回來：視窗若在這次更新裡被關閉，提示要留著
    await run(() => context.clearWriteError())
    expect(context.writeError).toBe('無法確認是否儲存成功，請確認後再試。')

    pin.mockResolvedValue({ ok: false, error: '無法確認是否儲存成功，請確認後再試。', refresh: true, refreshDirectory: false })
    await run(() => list.resolve([pinnedRoom([])]))
    await run(() => context.setPinned('1', '10', true))
    await wait()
    // 重新讀取結束之後，使用者開啟別的視窗：提示清掉，不會出現在不相關的視窗裡
    await run(() => context.clearWriteError())
    expect(context.writeError).toBe('')
  })
})

describe('後端模式：跳到還沒讀進來的訊息', () => {
  async function openWithEarlier() {
    rooms.mockResolvedValue([room('1', { last: '300' })])
    messagesOf.mockResolvedValueOnce({ messages: [message('300')], hasMore: true })
    await render()
    await run(() => context.openRoom('1'))
    await wait()
    messagesOf.mockClear()
  }
  const reveal = async (messageId: string) => {
    let result: Awaited<ReturnType<typeof context.revealMessage>> | undefined
    await run(async () => void (result = await context.revealMessage('1', messageId)))
    return result
  }

  it('已經在畫面上：直接成功，不讀取', async () => {
    await openWithEarlier()
    expect(await reveal('300')).toBe('found')
    expect(messagesOf).not.toHaveBeenCalled()
  })

  it('聊天室正在補抓新訊息時：等它結束再往前讀，不當成失敗', async () => {
    await openWithEarlier()
    // 清單說有更新的訊息 → 背景補抓，還沒回來
    const newer = deferred<{ messages: Message[]; hasMore: boolean }>()
    messagesOf.mockReturnValueOnce(newer.promise)
    rooms.mockResolvedValue([room('1', { last: '301' })])
    await wait(30_000)
    expect(messagesOf).toHaveBeenCalledTimes(1)

    messagesOf.mockResolvedValueOnce({ messages: [message('180'), message('299')], hasMore: true })
    let result: string | undefined
    await run(() => void context.revealMessage('1', '180').then((value) => (result = value)))
    expect(result).toBeUndefined()
    expect(messagesOf).toHaveBeenCalledTimes(1)

    await run(() => newer.resolve({ messages: [message('301')], hasMore: false }))
    await wait()
    expect(result).toBe('found')
    expect(theRoom('1')?.messages.map(({ id }) => id)).toEqual(['180', '299', '300', '301'])
  })

  describe('空的聊天室收到第一則訊息', () => {
    async function openEmpty() {
      rooms.mockResolvedValue([{ ...room('1'), lastMessage: undefined }])
      messagesOf.mockReset()
      messagesOf.mockResolvedValueOnce({ messages: [], hasMore: false })
      await render()
      await run(() => context.openRoom('1'))
      await wait()
      expect(theRoom('1')?.messagesState).toBe('ready')
      messagesOf.mockClear()
    }

    it('不等下一次定時讀取：補讀一次最新一頁就找到，訊息只出現一次', async () => {
      await openEmpty()
      messagesOf.mockResolvedValueOnce({ messages: [message('11')], hasMore: false })
      expect(await reveal('11')).toBe('found')
      expect(messagesOf).toHaveBeenCalledTimes(1)
      expect(messagesOf.mock.calls[0][1]).toEqual({})
      expect(theRoom('1')?.messages.map(({ id }) => id)).toEqual(['11'])
    })

    it('補讀失敗：回傳 failed，不是 tooEarly', async () => {
      await openEmpty()
      messagesOf.mockRejectedValueOnce(new ApiError(500, 'x'))
      expect(await reveal('11')).toBe('failed')
    })

    it('補讀後還是沒有那一則：回傳 tooEarly', async () => {
      await openEmpty()
      messagesOf.mockResolvedValueOnce({ messages: [], hasMore: false })
      expect(await reveal('11')).toBe('tooEarly')
      expect(messagesOf).toHaveBeenCalledTimes(1)
    })
  })

  it('要找的訊息比已讀取的還新：往後補抓，不往前讀', async () => {
    await openWithEarlier()
    messagesOf.mockResolvedValueOnce({ messages: [message('301', other.id, '會議改 3 點')], hasMore: false })
    expect(await reveal('301')).toBe('found')
    expect(messagesOf).toHaveBeenCalledTimes(1)
    expect(messagesOf.mock.calls[0][1]).toMatchObject({ after: '300' })
    expect(theRoom('1')?.messages.map(({ id }) => id)).toEqual(['300', '301'])
  })

  it('往前讀 2 次後找到：每次 100 則，讀到的訊息都留在畫面上', async () => {
    await openWithEarlier()
    messagesOf.mockResolvedValueOnce({ messages: [message('200'), message('299')], hasMore: true })
    messagesOf.mockResolvedValueOnce({ messages: [message('180'), message('199')], hasMore: true })
    expect(await reveal('180')).toBe('found')
    expect(messagesOf.mock.calls.map(([id, options]) => [id, options])).toEqual([
      ['1', { before: '300', limit: 100 }],
      ['1', { before: '200', limit: 100 }],
    ])
    expect(theRoom('1')?.messages.map(({ id }) => id)).toEqual(['180', '199', '200', '299', '300'])
  })

  it('讀了 20 次仍找不到：回傳 tooEarly，不再讀', async () => {
    await openWithEarlier()
    messagesOf.mockImplementation(async (_id, options) => ({ messages: [message(String(Number(options?.before) - 1))], hasMore: true }))
    expect(await reveal('5')).toBe('tooEarly')
    expect(messagesOf).toHaveBeenCalledTimes(20)
  })

  it('已經沒有更早的訊息：回傳 tooEarly', async () => {
    await openWithEarlier()
    messagesOf.mockResolvedValueOnce({ messages: [message('299')], hasMore: false })
    expect(await reveal('5')).toBe('tooEarly')
    expect(messagesOf).toHaveBeenCalledTimes(1)
  })

  it('讀取失敗：回傳 failed，之後還能再試', async () => {
    await openWithEarlier()
    messagesOf.mockRejectedValueOnce(new ApiError(500, 'x'))
    expect(await reveal('180')).toBe('failed')
    messagesOf.mockResolvedValueOnce({ messages: [message('180')], hasMore: true })
    expect(await reveal('180')).toBe('found')
  })
})

describe('後端模式：群組與成員', () => {
  const groupRoom = (id: string, memberIds: number[], managerId = me.id): Room => ({
    ...room(id),
    kind: 'group',
    title: '專案群',
    memberIds,
    managerId,
    members: memberIds.map((memberId) => ({ id: memberId, name: `員工 ${memberId}`, department: 'it', active: true })),
  })
  const NOT_MANAGER = { ok: false as const, error: '只有群組管理者可以執行這個操作。', refresh: true, refreshDirectory: false }
  const INVALID_MEMBER = {
    ok: false as const,
    error: '選擇的成員中有人不存在或帳號已停用，請重新選擇。',
    refresh: true,
    refreshDirectory: true,
  }
  const photo = new File(['abc'], 'avatar.png', { type: 'image/png' })

  async function start(list: Room[] = [groupRoom('1', [me.id, other.id])]) {
    rooms.mockResolvedValue(list)
    await render()
  }
  const calls = () => rooms.mock.calls.length

  it('建立群組：成功後放到清單最上方、回傳 id 並重新讀取清單', async () => {
    await start([room('2')])
    group.mockResolvedValue({ ok: true, value: groupRoom('9', [me.id, other.id]) })
    rooms.mockResolvedValue([groupRoom('9', [me.id, other.id]), room('2')])
    const before = calls()
    let id: string | null = null
    await run(async () => void (id = await context.createGroup('專案群', [other.id])))
    expect(group).toHaveBeenCalledWith(me.id, '專案群', [other.id])
    expect(id).toBe('9')
    expect(avatar).not.toHaveBeenCalled()
    expect(context.rooms.map((entry) => entry.id)).toEqual(['9', '2'])
    expect(calls()).toBe(before + 1)
    expect(context.writeError).toBe('')
  })

  it('建立群組有頭貼：建立成功後接著上傳；頭貼失敗時群組保留並顯示提示', async () => {
    await start([room('2')])
    group.mockResolvedValue({ ok: true, value: groupRoom('9', [me.id, other.id]) })
    avatar.mockResolvedValue({ ok: false, error: '頭貼只接受 JPEG 或 PNG 圖片。', refresh: false, refreshDirectory: false })
    rooms.mockResolvedValue([groupRoom('9', [me.id, other.id]), room('2')])
    let id: string | null = null
    await run(async () => void (id = await context.createGroup('專案群', [other.id], photo)))
    expect(avatar).toHaveBeenCalledWith(me.id, '9', photo)
    expect(id).toBe('9')
    expect(theRoom('9')).toBeDefined()
    expect(context.writeError).toBe('群組已建立，但頭貼沒有上傳成功，可以到聊天室資訊重新上傳。')
    expect(context.saving).toBe(false)
  })

  it('建立群組失敗（成員已停用）：回傳 null、顯示提示並重新讀取通訊錄', async () => {
    await start([room('2')])
    group.mockResolvedValue(INVALID_MEMBER)
    const before = directory.mock.calls.length
    let id: string | null = 'x'
    await run(async () => void (id = await context.createGroup('專案群', [other.id], photo)))
    expect(id).toBeNull()
    expect(avatar).not.toHaveBeenCalled()
    expect(context.writeError).toBe(INVALID_MEMBER.error)
    expect(directory.mock.calls.length).toBe(before + 1)
  })

  it.each([
    ['邀請成員', () => context.inviteMembers('1', [3]), () => invite, [me.id, '1', [3]]],
    ['交接管理權限', () => context.transferManager('1', other.id), () => manager, [me.id, '1', other.id]],
    ['更換頭貼', () => context.setGroupAvatar('1', photo), () => avatar, [me.id, '1', photo]],
  ] as const)('%s：成功時採用後端回傳的聊天室並重新讀取清單；失敗時顯示提示並重新讀取', async (_name, action, mockOf, args) => {
    await start()
    const updated = groupRoom('1', [me.id, other.id, 3], other.id)
    mockOf().mockResolvedValueOnce({ ok: true, value: updated })
    rooms.mockResolvedValue([updated])
    let before = calls()
    let saved = false
    await run(async () => void (saved = await action()))
    expect(mockOf()).toHaveBeenCalledWith(...args)
    expect(saved).toBe(true)
    expect(theRoom('1')?.memberIds).toEqual([me.id, other.id, 3])
    expect(theRoom('1')?.managerId).toBe(other.id)
    expect(calls()).toBe(before + 1)

    mockOf().mockResolvedValueOnce(NOT_MANAGER)
    before = calls()
    await run(async () => void (saved = await action()))
    expect(saved).toBe(false)
    expect(context.writeError).toBe(NOT_MANAGER.error)
    expect(context.saving).toBe(false)
    expect(calls()).toBe(before + 1)
  })

  it('移除成員：成功時名單立刻少一人；失敗時名單不變並顯示提示', async () => {
    await start()
    remove.mockResolvedValueOnce({ ok: true, value: undefined })
    rooms.mockResolvedValue([groupRoom('1', [me.id])])
    let saved = false
    await run(async () => void (saved = await context.removeMember('1', other.id)))
    expect(remove).toHaveBeenCalledWith('1', other.id)
    expect(saved).toBe(true)
    expect(theRoom('1')?.memberIds).toEqual([me.id])
    expect(theRoom('1')?.members?.map(({ id }) => id)).toEqual([me.id])

    remove.mockResolvedValueOnce(NOT_MANAGER)
    await run(async () => void (saved = await context.removeMember('1', 3)))
    expect(saved).toBe(false)
    expect(context.writeError).toBe(NOT_MANAGER.error)
  })

  it('離開群組：成功時聊天室從清單消失；管理者還沒交接時顯示提示、聊天室還在', async () => {
    await start([groupRoom('1', [me.id, other.id]), room('2')])
    const mustTransfer = { ok: false as const, error: '請先把管理權限交接給其他成員，再離開群組。', refresh: true, refreshDirectory: false }
    leave.mockResolvedValueOnce(mustTransfer)
    let saved = true
    await run(async () => void (saved = await context.leaveGroup('1')))
    expect(saved).toBe(false)
    expect(context.writeError).toBe(mustTransfer.error)
    expect(theRoom('1')).toBeDefined()

    leave.mockResolvedValueOnce({ ok: true, value: undefined })
    rooms.mockResolvedValue([room('2')])
    await run(async () => void (saved = await context.leaveGroup('1')))
    expect(leave).toHaveBeenLastCalledWith('1')
    expect(saved).toBe(true)
    expect(context.rooms.map((entry) => entry.id)).toEqual(['2'])
  })

  it('重新讀取單一聊天室：採用新的成員名單，不重新讀取整個清單', async () => {
    await start()
    oneRoom.mockResolvedValue(groupRoom('1', [me.id, other.id, 3]))
    const before = calls()
    await run(() => context.refreshRoom('1'))
    expect(oneRoom.mock.calls[0].slice(0, 2)).toEqual([me.id, '1'])
    expect(theRoom('1')?.memberIds).toEqual([me.id, other.id, 3])
    expect(calls()).toBe(before)
  })

  it('重新讀取單一聊天室時已不存在（404）：聊天室從清單消失，頁面上方提示是哪個聊天室', async () => {
    await start([groupRoom('1', [me.id, other.id]), room('2')])
    oneRoom.mockRejectedValue(new ApiError(404, 'Conversation not found'))
    rooms.mockResolvedValue([room('2')])
    await run(() => context.refreshRoom('1'))
    await wait()
    expect(context.rooms.map((entry) => entry.id)).toEqual(['2'])
    expect(context.writeError).toBe('聊天室「專案群」已不存在，或你已不是成員。')
  })

  it('較早送出的單一聊天室查詢比移除成員晚回來：不覆蓋新的名單', async () => {
    await start()
    const stale = deferred<Room>()
    oneRoom.mockReturnValueOnce(stale.promise)
    await run(() => void context.refreshRoom('1'))
    remove.mockResolvedValueOnce({ ok: true, value: undefined })
    rooms.mockResolvedValue([groupRoom('1', [me.id])])
    await run(() => context.removeMember('1', other.id))
    expect(theRoom('1')?.memberIds).toEqual([me.id])

    await run(() => stale.resolve(groupRoom('1', [me.id, other.id])))
    await wait()
    expect(theRoom('1')?.memberIds).toEqual([me.id])
    expect(theRoom('1')?.members?.map(({ id }) => id)).toEqual([me.id])
  })

  // 連續開啟聊天室資訊、邀請成員會各查一次；第二次查到另一位管理者剛邀請的人
  it.each([
    ['先發出的先回來', ['first', 'second']],
    ['後發出的先回來', ['second', 'first']],
  ] as const)('連續查詢同一個聊天室兩次（%s）：採用後發出的那一次', async (_name, order) => {
    await start()
    const answers = { first: deferred<Room>(), second: deferred<Room>() }
    oneRoom.mockReturnValueOnce(answers.first.promise).mockReturnValueOnce(answers.second.promise)
    await run(() => void context.refreshRoom('1'))
    await run(() => void context.refreshRoom('1'))
    const data = { first: groupRoom('1', [me.id, other.id]), second: groupRoom('1', [me.id, other.id, 3]) }
    for (const which of order) await run(() => answers[which].resolve(data[which]))
    await wait()
    expect(theRoom('1')?.memberIds).toEqual([me.id, other.id, 3])
    expect(theRoom('1')?.members?.map(({ id }) => id)).toEqual([me.id, other.id, 3])
  })

  it('連續查詢兩次，先發出的那一次後來才回 404：不顯示提示', async () => {
    await start()
    const first = deferred<Room>()
    oneRoom.mockReturnValueOnce(first.promise).mockResolvedValueOnce(groupRoom('1', [me.id, other.id, 3]))
    await run(() => void context.refreshRoom('1'))
    await run(() => context.refreshRoom('1'))
    await run(() => first.reject(new ApiError(404, 'Conversation not found')))
    await wait()
    expect(context.writeError).toBe('')
    expect(theRoom('1')?.memberIds).toEqual([me.id, other.id, 3])
  })

  it('較早送出的單一聊天室查詢在清單更新後才回 404：不顯示提示', async () => {
    await start()
    const stale = deferred<Room>()
    oneRoom.mockReturnValueOnce(stale.promise)
    await run(() => void context.refreshRoom('1'))
    await wait(30_000)
    await run(() => stale.reject(new ApiError(404, 'Conversation not found')))
    await wait()
    expect(context.writeError).toBe('')
    expect(theRoom('1')).toBeDefined()
  })

  it('重新讀取單一聊天室的其他失敗不顯示提示', async () => {
    await start()
    oneRoom.mockRejectedValue(new ApiError(500, 'x'))
    await run(() => context.refreshRoom('1'))
    await wait()
    expect(context.writeError).toBe('')
    expect(theRoom('1')).toBeDefined()
  })
})

describe('後端模式：群組頭貼的網址', () => {
  const A1 = 'https://files.example.com/chat/avatars/a.png?sig=1'
  const A2 = 'https://files.example.com/chat/avatars/a.png?sig=2'
  const B1 = 'https://files.example.com/chat/avatars/b.png?sig=1'
  const withAvatar = (avatarUrl?: string): Room => ({ ...room('1'), avatarUrl })

  // spectra-scenario: messages-api / 定時重新讀取不重新下載頭貼 / 什麼時候改用新網址
  it.each([
    ['同一個檔案、已採用 1 分鐘', A2, 60_000, A1],
    ['同一個檔案、已採用 4 分鐘', A2, 4 * 60_000, A2],
    ['不同檔案、已採用 1 分鐘', B1, 60_000, B1],
  ])('%s', async (_name, next, elapsed, expected) => {
    rooms.mockResolvedValue([withAvatar(A1)])
    await render()
    expect(theRoom('1')?.avatarUrl).toBe(A1)
    // 這段期間的定時讀取都回傳原本的網址，不算重新採用
    await wait(elapsed - 30_000)
    rooms.mockResolvedValue([withAvatar(next)])
    await wait(30_000)
    expect(theRoom('1')?.avatarUrl).toBe(expected)
  })

  it('頭貼被移除後不再顯示', async () => {
    rooms.mockResolvedValue([withAvatar(A1)])
    await render()
    rooms.mockResolvedValue([withAvatar(undefined)])
    await wait(30_000)
    expect(theRoom('1')?.avatarUrl).toBeUndefined()
  })
})
