// @vitest-environment happy-dom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { createMemoryRouter, Outlet, RouterProvider } from 'react-router'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { CurrentUserContext } from '../../auth/currentUserContext'
import { TopBarTabsContext } from '../../components/topBar/topBarTabsContext'
import { mockUsers } from '../../mocks/users'
import type { User } from '../../types'
import { MessagesContext, type MessagesContextValue } from './messagesContext'
import { allFeatures, type DirectoryContact, type Message, type MessagesFeatures, type Room } from './messagesData'
import { MessagesPage } from './MessagesPage'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

/** 頁面在兩種資料層下的畫面：用假的 useMessages() 內容直接掛頁面，不經過任何資料層 */

const [me, manager, colleague] = mockUsers
const AT = '2026-12-30T01:00:00.000Z'
const noFeatures: MessagesFeatures = { groups: false, attachments: false, pins: false, search: false }

const contact = (user: User, overrides: Partial<DirectoryContact> = {}): DirectoryContact => ({
  id: user.id,
  name: user.name,
  employeeNumber: `E${user.id}`,
  department: '資訊部',
  email: `${user.id}@example.com`,
  ...overrides,
})

const message = (id: string, overrides: Partial<Message> = {}): Message => ({
  id,
  authorId: manager.id,
  authorName: '後端給的姓名',
  text: `訊息 ${id}`,
  sentAt: AT,
  ...overrides,
})

/** 登入者是管理者的群組，有一則釘選訊息與一則只有檔名的附件 */
function group(overrides: Partial<Room> = {}): Room {
  return {
    id: '1',
    title: '入口網站專案',
    kind: 'group',
    memberIds: [me.id, manager.id],
    managerId: me.id,
    messages: [message('10'), message('11', { text: '', attachmentName: '規格.pdf' })],
    settings: {},
    pinnedIds: ['10'],
    unread: 0,
    messagesState: 'ready',
    ...overrides,
  }
}

function contextValue(overrides: Partial<MessagesContextValue> = {}): MessagesContextValue {
  return {
    rooms: [group()],
    loadState: 'ready',
    loadError: '',
    syncFailed: false,
    reload: vi.fn(),
    saving: false,
    writeError: '',
    clearWriteError: vi.fn(),
    drafts: {},
    updateDraft: vi.fn(),
    directory: [contact(me), contact(manager), contact(colleague)],
    directoryState: 'ready',
    refreshDirectory: vi.fn(),
    features: noFeatures,
    homeRoomId: undefined,
    watch: vi.fn(() => () => {}),
    openRoom: vi.fn(),
    loadEarlier: vi.fn(async () => {}),
    reloadMessages: vi.fn(),
    sendMessage: vi.fn(async () => true),
    addFriend: vi.fn(async () => null),
    addRoom: vi.fn(async () => false),
    updateRoom: vi.fn(async () => false),
    leaveGroup: vi.fn(async () => false),
    setRoomSettings: vi.fn(async () => true),
    markRead: vi.fn(),
    ...overrides,
  }
}

let root: Root | undefined

async function mount(value: MessagesContextValue, path = '/messages/chat/1', user = me) {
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
  const render = (currentUser: User, context: MessagesContextValue) =>
    act(async () => {
      root!.render(
        <CurrentUserContext.Provider value={{ currentUser, setCurrentUserId: () => {} }}>
          <TopBarTabsContext.Provider value={{ tabs: null, setTabs: () => {} }}>
            <MessagesContext.Provider value={context}>
              <RouterProvider router={router} />
            </MessagesContext.Provider>
          </TopBarTabsContext.Provider>
        </CurrentUserContext.Provider>,
      )
    })
  root = createRoot(document.body.appendChild(document.createElement('div')))
  await render(user, value)
  return { router, render }
}

const buttons = () => [...document.querySelectorAll<HTMLButtonElement>('button')]
const label = (button: HTMLButtonElement) => button.getAttribute('aria-label') ?? button.textContent?.trim() ?? ''
const button = (name: string) => buttons().find((entry) => label(entry) === name || label(entry).startsWith(name))
const click = (name: string) => act(async () => button(name)!.click())
const text = () => document.body.textContent ?? ''

afterEach(async () => {
  await act(async () => root?.unmount())
  root = undefined
  document.body.replaceChildren()
})

describe('還沒串接後端的功能', () => {
  // spectra-scenario: messages-api / 後端模式沒有建立群組與附件的入口
  it('功能關閉時不顯示入口，加入好友、傳送訊息與成員名單照常', async () => {
    await mount(contextValue())
    for (const name of ['建立群組', '加入附件', '訊息操作', '搜尋聊天訊息', '交接群組管理權限', '離開群組']) {
      expect(button(name), name).toBeUndefined()
    }
    expect(document.querySelector('section[aria-label="釘選訊息"]')).toBeNull()
    expect(button('加入好友')).toBeDefined()
    expect(button('傳送訊息')).toBeDefined()
    expect(button('設定聊天室通知')).toBeDefined()

    await click('查看群組資訊與成員')
    expect(text()).toContain(manager.name)
    for (const name of ['邀請成員', '更換頭貼', `移除 ${manager.name}`]) expect(button(name), name).toBeUndefined()
  })

  // spectra-scenario: messages-api / 別人傳來的附件只顯示檔名
  it('只有檔名的附件以純文字顯示，發送者姓名用後端給的', async () => {
    await mount(contextValue())
    expect(text()).toContain('規格.pdf')
    expect(buttons().some((entry) => entry.textContent?.includes('規格.pdf'))).toBe(false)
    expect(text()).toContain('後端給的姓名')
  })

  // spectra-scenario: messages-api / 示範模式功能不變
  it('功能開啟時入口都在', async () => {
    await mount(contextValue({ features: allFeatures }))
    for (const name of ['建立群組', '加入附件', '訊息操作', '搜尋聊天訊息', '交接群組管理權限', '離開群組']) {
      expect(button(name), name).toBeDefined()
    }
    expect(document.querySelector('section[aria-label="釘選訊息"]')).not.toBeNull()
    await click('查看群組資訊與成員')
    for (const name of ['邀請成員', '更換頭貼', `移除 ${manager.name}`]) expect(button(name), name).toBeDefined()
  })
})

describe('訊息分頁的畫面', () => {
  it('頁面告訴資料層目前停在通訊管理，以及畫面上是哪個聊天室', async () => {
    const value = contextValue()
    await mount(value)
    expect(value.watch).toHaveBeenCalled()
    expect(value.openRoom).toHaveBeenLastCalledWith('1')
  })

  it('訊息讀取中顯示載入中', async () => {
    await mount(contextValue({ rooms: [group({ messages: [], messagesState: 'loading' })] }))
    expect(text()).toContain('正在載入訊息…')
    expect(text()).not.toContain('還沒有訊息')
  })

  // spectra-scenario: messages-api / 訊息讀取失敗
  it('訊息讀取失敗時可以重新讀取，聊天室列表仍在', async () => {
    const value = contextValue({ rooms: [group({ messages: [], messagesState: 'failed' })] })
    await mount(value)
    expect(text()).toContain('無法載入訊息')
    expect(document.querySelector('nav[aria-label="聊天室"] a')).not.toBeNull()
    await click('重新讀取')
    expect(value.reloadMessages).toHaveBeenCalledWith('1')
  })

  it('已經有訊息在畫面上時讀取失敗，訊息保留並提供重新讀取', async () => {
    const value = contextValue({ rooms: [group({ messagesState: 'failed' })] })
    await mount(value)
    expect(text()).toContain('訊息 10')
    expect(text()).toContain('無法載入先前的訊息')
    await click('重新讀取')
    expect(value.reloadMessages).toHaveBeenCalledWith('1')
  })

  // spectra-scenario: messages-api / 載入更早的訊息
  // spectra-scenario: messages-api / 沒有更早的訊息
  it('還有更早的訊息時才顯示「載入更早的訊息」，按下後向資料層要上一頁', async () => {
    const value = contextValue({ rooms: [group({ hasEarlier: true })] })
    const { render } = await mount(value)
    await click('載入更早的訊息')
    expect(value.loadEarlier).toHaveBeenCalledWith('1')
    await render(me, contextValue({ rooms: [group({ hasEarlier: false })] }))
    expect(button('載入更早的訊息')).toBeUndefined()
  })

  it('等待更早的訊息時繼續捲動，接上去之後畫面停在當時看到的訊息上', async () => {
    let finish!: () => void
    const value = contextValue({
      rooms: [group({ hasEarlier: true })],
      loadEarlier: vi.fn(() => new Promise<void>((resolve) => void (finish = resolve))),
    })
    const { render } = await mount(value)
    const log = document.querySelector<HTMLDivElement>('[role="log"]')!
    let height = 1000
    Object.defineProperties(log, { scrollHeight: { get: () => height }, clientHeight: { value: 300 } })
    log.scrollTop = 0
    await click('載入更早的訊息')
    // 回應還沒回來，使用者往下捲了一段
    log.scrollTop = 120
    await act(async () => void log.dispatchEvent(new Event('scroll')))

    height = 1600
    await render(me, contextValue({ rooms: [group({ messages: [message('9'), ...group().messages], hasEarlier: false })] }))
    await act(async () => finish())
    expect(log.scrollTop).toBe(720)
  })

  it('自動產生的問候訊息標示「自動問候」', async () => {
    const greetings = [message('10', { automated: true }), message('11', { authorId: me.id, automated: true })]
    await mount(contextValue({ rooms: [group({ kind: 'direct', managerId: undefined, pinnedIds: [], messages: greetings })] }))
    expect(text().match(/自動問候/g)).toHaveLength(2)
  })

  // spectra-scenario: messages-api / 列表顯示未讀數與預覽
  it('聊天室列表用後端的未讀數與最後一則訊息', async () => {
    const other = group({ id: '2', title: '另一個群組', messages: [], unread: 3, lastMessage: { text: '明天開會', sentAt: AT } })
    await mount(contextValue({ rooms: [group(), other] }))
    const row = [...document.querySelectorAll('nav[aria-label="聊天室"] a')].find((entry) => entry.textContent?.includes('另一個群組'))
    expect(row?.textContent).toContain('明天開會')
    expect(row?.textContent).toContain('3 則未讀訊息')
  })
})

describe('加入好友的畫面', () => {
  // spectra-scenario: messages-api / 加入好友的名單不含自己
  it('開啟時重新讀取通訊錄，名單不含自己', async () => {
    const value = contextValue({ directory: [contact(me), contact(colleague)] })
    await mount(value)
    await click('加入好友')
    expect(value.refreshDirectory).toHaveBeenCalledTimes(1)
    const names = [...document.querySelectorAll('fieldset li')].map((entry) => entry.textContent ?? '')
    expect(names).toHaveLength(1)
    expect(names[0]).toContain(colleague.name)
  })

  it('通訊錄還在讀取時顯示載入中，而不是找不到員工', async () => {
    await mount(contextValue({ directory: [], directoryState: 'loading' }))
    await click('加入好友')
    expect(text()).toContain('正在載入通訊錄…')
    expect(text()).not.toContain('找不到符合的員工')
  })

  // spectra-scenario: messages-api / 通訊錄讀取失敗
  it('通訊錄沒有讀到時顯示讀取失敗，而不是找不到員工', async () => {
    await mount(contextValue({ directory: [], directoryState: 'failed' }))
    await click('加入好友')
    expect(text()).toContain('無法載入通訊錄，請稍後再試。')
    expect(text()).not.toContain('找不到符合的員工')
  })

  async function chooseColleague() {
    await click('加入好友')
    await act(async () => document.querySelector<HTMLInputElement>('fieldset input[type="checkbox"]')!.click())
    await act(async () => document.querySelector<HTMLFormElement>('form[id]')!.requestSubmit())
  }

  // spectra-scenario: messages-api / 加入好友後開啟聊天室
  it('加入成功後關閉視窗並開啟回傳的聊天室', async () => {
    // 資料層在回傳聊天室 id 之前就已經把它放進清單
    const value = contextValue({
      rooms: [group(), group({ id: '5', title: '新的聊天室', messages: [] })],
      directory: [contact(me), contact(colleague)],
      addFriend: vi.fn(async () => '5'),
    })
    const { router } = await mount(value)
    await chooseColleague()
    expect(value.addFriend).toHaveBeenCalledWith(colleague.id)
    expect(router.state.location.pathname).toBe('/messages/chat/5')
    expect(text()).not.toContain('搜尋企業通訊錄')
  })

  it('加入失敗時視窗保持開啟並顯示提示', async () => {
    const value = contextValue({
      directory: [contact(me), contact(colleague)],
      writeError: '無法加入好友，請稍後再試。',
      addFriend: vi.fn(async () => null),
    })
    const { router } = await mount(value)
    await chooseColleague()
    expect(value.addFriend).toHaveBeenCalledWith(colleague.id)
    expect(router.state.location.pathname).toBe('/messages/chat/1')
    expect(text()).toContain('搜尋企業通訊錄')
    expect(text()).toContain('無法加入好友，請稍後再試。')
  })
})

describe('登入者換人', () => {
  // spectra-scenario: messages-api / 換人後看不到前一位的聊天室
  it('後端模式下換人時離開前一位的聊天室，回到列表', async () => {
    const { router, render } = await mount(contextValue())
    await render(manager, contextValue({ rooms: [] }))
    expect(router.state.location.pathname).toBe('/messages')
    expect(text()).not.toContain('入口網站專案')
  })
})
