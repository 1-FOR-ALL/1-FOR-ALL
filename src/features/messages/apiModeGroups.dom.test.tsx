// @vitest-environment happy-dom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { createMemoryRouter, Outlet, RouterProvider } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { CurrentUserContext } from '../../auth/currentUserContext'
import { TopBarTabsContext } from '../../components/topBar/topBarTabsContext'
import { ApiError } from '../../lib/api/client'
import { mockUsers } from '../../mocks/users'
import {
  deleteMember,
  fetchDirectory,
  fetchMessages,
  fetchPinned,
  fetchRoom,
  fetchRooms,
  postGroup,
  postLeave,
  postMembers,
  putAvatar,
  putManager,
  putRead,
} from './api'
import { ApiMessagesProvider } from './ApiMessagesProvider'
import type { DirectoryContact, Room } from './messagesData'
import { MessagesPage } from './MessagesPage'

/** 後端模式下頁面與資料層接在一起的行為：只把 api.ts 換成假的 */

// 即時通知另有專門的測試；這裡不連線，清單照定時重新讀取
vi.mock('./realtime', () => ({ connectRealtime: () => () => undefined }))
vi.mock('./api', async (importActual) => ({
  ...(await importActual<typeof import('./api')>()),
  fetchRooms: vi.fn(),
  fetchRoom: vi.fn(),
  fetchMessages: vi.fn(),
  fetchDirectory: vi.fn(),
  fetchPinned: vi.fn(),
  postMessage: vi.fn(),
  postDirect: vi.fn(),
  postGroup: vi.fn(),
  postMembers: vi.fn(),
  postLeave: vi.fn(),
  deleteMember: vi.fn(),
  putManager: vi.fn(),
  putAvatar: vi.fn(),
  putRead: vi.fn(),
  putMute: vi.fn(),
}))

// 頭貼的裁切要用到 canvas，測試環境沒有：換成一個直接選好檔案的按鈕
vi.mock('./GroupAvatarField', () => ({
  GroupAvatarField: ({ onChange }: { onChange: (file: File) => void }) => (
    <button type="button" onClick={() => onChange(new File(['abc'], 'avatar.png', { type: 'image/png' }))}>
      選擇測試頭貼
    </button>
  ),
}))

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const rooms = vi.mocked(fetchRooms)
const messagesOf = vi.mocked(fetchMessages)
const read = vi.mocked(putRead)

const [me, other, third] = mockUsers

const directory = vi.mocked(fetchDirectory)
const oneRoom = vi.mocked(fetchRoom)
const group = vi.mocked(postGroup)
const invite = vi.mocked(postMembers)
const remove = vi.mocked(deleteMember)
const manager = vi.mocked(putManager)
const leave = vi.mocked(postLeave)
const avatar = vi.mocked(putAvatar)

type Person = (typeof mockUsers)[number]
const contact = (user: Person): DirectoryContact => ({
  id: user.id,
  name: user.name,
  employeeNumber: `E${String(user.id).padStart(4, '0')}`,
  department: '資訊部',
  email: `u${user.id}@example.com`,
})

/** 一個群組：people 是成員，inactive 是其中帳號已停用的人 */
function groupRoom(
  id: string,
  people: Person[],
  options: { managerId?: number; inactive?: number[]; title?: string; avatarUrl?: string } = {},
): Room {
  return {
    id,
    title: options.title ?? '專案群',
    kind: 'group',
    memberIds: people.map((user) => user.id),
    members: people.map((user) => ({ id: user.id, name: user.name, department: '資訊部', active: !options.inactive?.includes(user.id) })),
    managerId: options.managerId ?? me.id,
    avatarUrl: options.avatarUrl,
    messages: [],
    settings: { [me.id]: { muted: false } },
    unread: 0,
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

beforeEach(() => {
  vi.useFakeTimers()
  directory.mockResolvedValue([contact(other), contact(third)])
  messagesOf.mockResolvedValue({ messages: [], hasMore: false })
  vi.mocked(fetchPinned).mockResolvedValue([])
  read.mockResolvedValue(true)
  root = createRoot(document.body.appendChild(document.createElement('div')))
})

afterEach(async () => {
  await act(async () => root.unmount())
  document.body.replaceChildren()
  vi.useRealTimers()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  for (const mock of [rooms, messagesOf, read, directory, oneRoom, group, invite, remove, manager, leave, avatar]) mock.mockReset()
})

const button = (name: string, container: ParentNode = document) =>
  [...container.querySelectorAll('button')].find((entry) => (entry.getAttribute('aria-label') ?? entry.textContent?.trim()) === name)
const click = (name: string, container?: ParentNode) => act(async () => button(name, container)!.click())
const dialog = () => document.querySelector<HTMLElement>('[role="dialog"]')
const inDialog = (name: string) => click(name, dialog()!)
const header = () => document.querySelector('section header')?.textContent ?? ''
const listed = () => [...document.querySelectorAll('nav[aria-label="聊天室"] a')].map((entry) => entry.textContent ?? '')
const pick = (name: string) =>
  act(async () =>
    [...dialog()!.querySelectorAll('label')]
      .find((entry) => entry.textContent?.includes(name))!
      .querySelector('input')!
      .click(),
  )

async function type(label: string, value: string) {
  const input = [...dialog()!.querySelectorAll('label')].find((entry) => entry.textContent?.includes(label))!
  const field = (input.querySelector('input') ?? document.getElementById(input.getAttribute('for')!)) as HTMLInputElement
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(field, value)
    field.dispatchEvent(new Event('input', { bubbles: true }))
  })
}

const NOT_MANAGER = { ok: false as const, error: '只有群組管理者可以執行這個操作。', refresh: true, refreshDirectory: false }

/** 開著群組 1；fetchRoom 預設回傳和清單一樣的內容 */
async function open(current: Room, others: Room[] = []) {
  rooms.mockResolvedValue([current, ...others])
  oneRoom.mockResolvedValue(current)
  return mount(`/messages/chat/${current.id}`)
}

describe('後端模式：聊天室成員名單來自後端', () => {
  // spectra-scenario: messages-api / 列出帳號已停用的成員
  it('已停用的成員列在名單並標示「已停用」，不能成為交接對象', async () => {
    await open(groupRoom('1', [me, other, third], { inactive: [other.id] }))
    await click('查看群組資訊與成員')
    const row = [...dialog()!.querySelectorAll('li')].find((entry) => entry.textContent?.includes(other.name))
    expect(row?.textContent).toContain('已停用')
    expect([...dialog()!.querySelectorAll('li')].find((entry) => entry.textContent?.includes(third.name))?.textContent).not.toContain(
      '已停用',
    )
    await inDialog('關閉')

    await click('交接群組管理權限')
    expect(dialog()!.textContent).toContain(third.name)
    expect(dialog()!.textContent).not.toContain(other.name)
  })

  // spectra-scenario: messages-api / 開啟聊天室資訊時重新讀取
  it('開啟聊天室資訊時重新讀取這個聊天室一次，名單採用回應的內容', async () => {
    await open(groupRoom('1', [me, other]))
    oneRoom.mockResolvedValue(groupRoom('1', [me, other, third]))
    expect(oneRoom).not.toHaveBeenCalled()
    await click('查看群組資訊與成員')
    await wait()
    expect(oneRoom).toHaveBeenCalledTimes(1)
    expect(oneRoom.mock.calls[0].slice(0, 2)).toEqual([me.id, '1'])
    expect(dialog()!.textContent).toContain(third.name)
  })

  // spectra-scenario: messages-api / 聊天室已不存在
  it('重新讀取回應 404：視窗關閉，頁面上方提示是哪個聊天室，清單重新讀取', async () => {
    const router = await open(groupRoom('1', [me, other]), [groupRoom('2', [me, third], { title: '另一群' })])
    oneRoom.mockRejectedValue(new ApiError(404, 'Conversation not found'))
    rooms.mockResolvedValue([groupRoom('2', [me, third], { title: '另一群' })])
    await click('查看群組資訊與成員')
    await wait()
    expect(dialog()).toBeNull()
    expect(document.body.textContent).toContain('聊天室「專案群」已不存在，或你已不是成員。')
    expect(listed().some((entry) => entry.includes('專案群'))).toBe(false)
    expect(router.state.location.pathname).toBe('/messages')
  })
})

describe('後端模式：建立群組', () => {
  async function fillAndSubmit(withAvatar = false) {
    await click('建立群組')
    await type('群組名稱', '年終企劃')
    await pick(other.name)
    if (withAvatar) await inDialog('選擇測試頭貼')
    await inDialog('建立群組')
    await wait()
  }
  const created = () => groupRoom('9', [me, other], { title: '年終企劃' })

  // spectra-scenario: messages-api / 建立群組後成員都看得到
  it('送出名稱與成員；成功後開啟新群組，自己是管理者（對方靠定時重新讀取清單看到）', async () => {
    rooms.mockResolvedValue([groupRoom('1', [me, third])])
    const router = await mount('/messages')
    group.mockResolvedValue({ ok: true, value: created() })
    rooms.mockResolvedValue([created(), groupRoom('1', [me, third])])
    await fillAndSubmit()
    expect(group).toHaveBeenCalledWith(me.id, '年終企劃', [other.id])
    expect(avatar).not.toHaveBeenCalled()
    expect(dialog()).toBeNull()
    expect(router.state.location.pathname).toBe('/messages/chat/9')
    expect(header()).toContain('年終企劃')
    expect(header()).toContain('群組管理者')
  })

  // spectra-scenario: messages-api / 頭貼上傳失敗
  it('頭貼上傳失敗：群組保留並開啟，頁面上方顯示提示', async () => {
    rooms.mockResolvedValue([groupRoom('1', [me, third])])
    const router = await mount('/messages')
    group.mockResolvedValue({ ok: true, value: created() })
    avatar.mockResolvedValue({ ok: false, error: '無法儲存，請稍後再試。', refresh: false, refreshDirectory: false })
    rooms.mockResolvedValue([created(), groupRoom('1', [me, third])])
    await fillAndSubmit(true)
    expect(avatar.mock.calls[0].slice(0, 2)).toEqual([me.id, '9'])
    expect(router.state.location.pathname).toBe('/messages/chat/9')
    expect(header()).toContain('年終企劃')
    expect(document.body.textContent).toContain('群組已建立，但頭貼沒有上傳成功，可以到聊天室資訊重新上傳。')
  })

  // spectra-scenario: messages-api / 選到已停用的成員
  it('後端回應 INVALID_MEMBER：視窗保持開啟並顯示提示，通訊錄重新讀取', async () => {
    rooms.mockResolvedValue([groupRoom('1', [me, third])])
    const router = await mount('/messages')
    group.mockResolvedValue({ ok: false, error: '選擇的成員中有人不存在或帳號已停用，請重新選擇。', refresh: true, refreshDirectory: true })
    const before = directory.mock.calls.length
    await fillAndSubmit()
    expect(dialog()!.textContent).toContain('選擇的成員中有人不存在或帳號已停用，請重新選擇。')
    // 開啟視窗時讀一次，後端說成員無效後再讀一次
    expect(directory.mock.calls.length).toBe(before + 2)
    expect(router.state.location.pathname).toBe('/messages')
  })
})

describe('後端模式：通訊錄沒讀到時', () => {
  it('建立群組：開啟時重新讀取通訊錄，讀不到時說明讀取失敗而不是找不到員工', async () => {
    directory.mockRejectedValue(new ApiError(500, 'x'))
    rooms.mockResolvedValue([groupRoom('1', [me, third])])
    await mount('/messages')
    const before = directory.mock.calls.length
    await click('建立群組')
    await wait()
    expect(directory.mock.calls.length).toBe(before + 1)
    expect(dialog()!.textContent).toContain('無法載入通訊錄，請稍後再試。')
    expect(dialog()!.textContent).not.toContain('找不到符合的員工')
  })

  it('邀請成員：開啟時重新讀取通訊錄，讀不到時說明讀取失敗', async () => {
    directory.mockRejectedValue(new ApiError(500, 'x'))
    await open(groupRoom('1', [me, other]))
    await click('查看群組資訊與成員')
    const before = directory.mock.calls.length
    await inDialog('邀請成員')
    await wait()
    expect(directory.mock.calls.length).toBe(before + 1)
    expect(dialog()!.textContent).toContain('無法載入通訊錄，請稍後再試。')
  })
})

describe('後端模式：邀請與移除成員', () => {
  // spectra-scenario: messages-api / 邀請成員
  it('邀請：候選名單排除已經是成員的人；成功後成員名單立刻出現新成員', async () => {
    await open(groupRoom('1', [me, other]))
    await click('查看群組資訊與成員')
    await inDialog('邀請成員')
    const joined = [...dialog()!.querySelectorAll('label')].find((entry) => entry.textContent?.includes(other.name))
    expect(joined?.textContent).toContain('已加入')
    expect(joined?.querySelector('input')?.disabled).toBe(true)
    invite.mockResolvedValue({ ok: true, value: groupRoom('1', [me, other, third]) })
    rooms.mockResolvedValue([groupRoom('1', [me, other, third])])
    oneRoom.mockResolvedValue(groupRoom('1', [me, other, third]))
    await pick(third.name)
    await inDialog('邀請成員')
    await wait()
    expect(invite).toHaveBeenCalledWith(me.id, '1', [third.id])
    expect(dialog()!.textContent).toContain('已邀請 1 位成員')
    expect(dialog()!.textContent).toContain(third.name)
    expect(header()).toContain('3 位成員')
  })

  // spectra-scenario: messages-api / 移除成員
  it('移除：確認後成員名單不再有這個人', async () => {
    await open(groupRoom('1', [me, other, third]))
    await click('查看群組資訊與成員')
    remove.mockResolvedValue({ ok: true, value: undefined })
    rooms.mockResolvedValue([groupRoom('1', [me, third])])
    oneRoom.mockResolvedValue(groupRoom('1', [me, third]))
    await inDialog(`移除 ${other.name}`)
    await inDialog('移除成員')
    await wait()
    expect(remove).toHaveBeenCalledWith('1', other.id)
    expect(dialog()!.textContent).toContain(`已移除 ${other.name}`)
    expect(button(`移除 ${other.name}`, dialog()!)).toBeUndefined()
    expect(header()).toContain('2 位成員')
  })

  // spectra-scenario: messages-api / 一般成員沒有管理操作
  it('不是管理者：聊天室資訊沒有「邀請成員」「移除」「更換頭貼」', async () => {
    await open(groupRoom('1', [me, other, third], { managerId: other.id }))
    await click('查看群組資訊與成員')
    expect(dialog()!.textContent).toContain(third.name)
    for (const name of ['邀請成員', `移除 ${third.name}`, '更換頭貼']) expect(button(name, dialog()!), name).toBeUndefined()
  })

  // spectra-scenario: messages-api / 已經不是管理者
  it('移除時後端回應 NOT_MANAGER：顯示提示，清單重新讀取', async () => {
    await open(groupRoom('1', [me, other, third]))
    await click('查看群組資訊與成員')
    remove.mockResolvedValue(NOT_MANAGER)
    // 重新讀取後，管理者已經換成別人
    rooms.mockResolvedValue([groupRoom('1', [me, other, third], { managerId: third.id })])
    await inDialog(`移除 ${other.name}`)
    const before = rooms.mock.calls.length
    await inDialog('移除成員')
    await wait()
    expect(rooms.mock.calls.length).toBe(before + 1)
    // 視窗回到聊天室資訊，提示還在，管理操作消失
    expect(dialog()!.textContent).toContain('只有群組管理者可以執行這個操作。')
    expect(button(`移除 ${other.name}`, dialog()!)).toBeUndefined()
  })

  it('交接時後端回應 NOT_MANAGER 而且管理者已換人：視窗關閉，提示留在頁面上方', async () => {
    await open(groupRoom('1', [me, other, third]))
    await click('交接群組管理權限')
    await wait()
    manager.mockResolvedValue(NOT_MANAGER)
    rooms.mockResolvedValue([groupRoom('1', [me, other, third], { managerId: third.id })])
    await pick(other.name)
    await inDialog('交接權限')
    await wait()
    expect(dialog()).toBeNull()
    expect(document.body.textContent).toContain('只有群組管理者可以執行這個操作。')
  })

  it('移除的確認視窗用後端給的姓名', async () => {
    const renamed = groupRoom('1', [me, other])
    renamed.members = renamed.members!.map((member) => (member.id === other.id ? { ...member, name: '後端的姓名' } : member))
    await open(renamed)
    await click('查看群組資訊與成員')
    await inDialog('移除 後端的姓名')
    expect(dialog()!.textContent).toContain('移除 後端的姓名？')
  })
})

describe('後端模式：交接管理權限與離開群組', () => {
  // spectra-scenario: messages-api / 交接後原管理者變成一般成員
  it('交接後標題下方顯示「一般成員」，選單不再有「交接群組管理權限」', async () => {
    await open(groupRoom('1', [me, other]))
    expect(header()).toContain('群組管理者')
    const handed = groupRoom('1', [me, other], { managerId: other.id })
    manager.mockResolvedValue({ ok: true, value: handed })
    await click('交接群組管理權限')
    await wait()
    rooms.mockResolvedValue([handed])
    await pick(other.name)
    await inDialog('交接權限')
    await wait()
    expect(manager).toHaveBeenCalledWith(me.id, '1', other.id)
    expect(dialog()).toBeNull()
    expect(header()).toContain('一般成員')
    expect(button('交接群組管理權限')).toBeUndefined()
  })

  // spectra-scenario: messages-api / 離開群組
  it('一般成員離開：回到聊天室列表，列表不再有這個群組', async () => {
    const another = groupRoom('2', [me, third], { title: '另一群' })
    const router = await open(groupRoom('1', [me, other], { managerId: other.id }), [another])
    leave.mockResolvedValue({ ok: true, value: undefined })
    rooms.mockResolvedValue([another])
    await click('離開群組')
    await inDialog('離開群組')
    await wait()
    expect(leave).toHaveBeenCalledWith('1')
    expect(router.state.location.pathname).toBe('/messages')
    expect(listed().some((entry) => entry.includes('專案群'))).toBe(false)
    expect(listed().some((entry) => entry.includes('另一群'))).toBe(true)
  })

  // spectra-scenario: messages-api / 管理者還沒交接就離開
  it('後端回應 MANAGER_MUST_TRANSFER：顯示提示，群組仍在列表', async () => {
    // 畫面上的資料還是舊的（以為自己是一般成員），後端說其實是管理者
    const stale = groupRoom('1', [me, other], { managerId: other.id })
    const router = await open(stale)
    leave.mockResolvedValue({ ok: false, error: '請先把管理權限交接給其他成員，再離開群組。', refresh: true, refreshDirectory: false })
    await click('離開群組')
    await inDialog('離開群組')
    expect(dialog()!.textContent).toContain('請先把管理權限交接給其他成員，再離開群組。')
    expect(router.state.location.pathname).toBe('/messages/chat/1')
    expect(listed().some((entry) => entry.includes('專案群'))).toBe(true)
  })
})

describe('後端模式：更換群組頭貼', () => {
  const images = () =>
    [...document.querySelectorAll<HTMLImageElement>('nav[aria-label="聊天室"] img, section header img')].map((entry) =>
      entry.getAttribute('src'),
    )

  // spectra-scenario: messages-api / 更換頭貼
  it('管理者儲存新頭貼：聊天室列表與標題顯示後端回傳的頭貼', async () => {
    await open(groupRoom('1', [me, other]))
    expect(images()).toEqual([])
    const url = 'https://files.example.com/chat/avatars/new.png?sig=1'
    const updated = groupRoom('1', [me, other], { avatarUrl: url })
    avatar.mockResolvedValue({ ok: true, value: updated })
    rooms.mockResolvedValue([updated])
    oneRoom.mockResolvedValue(updated)
    await click('查看群組資訊與成員')
    await inDialog('更換頭貼')
    await inDialog('選擇測試頭貼')
    await inDialog('儲存頭貼')
    await wait()
    expect(avatar.mock.calls[0].slice(0, 2)).toEqual([me.id, '1'])
    expect((avatar.mock.calls[0][2] as File).name).toBe('avatar.png')
    expect(dialog()!.textContent).toContain('群組頭貼已更新')
    expect(dialog()!.querySelector('img')?.getAttribute('src')).toBe(url)
    expect(images()).toEqual([url, url])
  })

  // spectra-scenario: messages-api / 定時重新讀取不重新下載頭貼
  it('重新讀取回傳同一個檔案、不同簽章的網址：畫面上的網址不變', async () => {
    const first = 'https://files.example.com/chat/avatars/a.png?sig=1'
    await open(groupRoom('1', [me, other], { avatarUrl: first }))
    expect(images()).toEqual([first, first])
    rooms.mockResolvedValue([groupRoom('1', [me, other], { avatarUrl: 'https://files.example.com/chat/avatars/a.png?sig=2' })])
    await wait(5_000)
    expect(images()).toEqual([first, first])
  })
})
