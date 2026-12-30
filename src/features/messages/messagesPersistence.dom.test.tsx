// @vitest-environment happy-dom
import { act, useEffect } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { createMemoryRouter, Outlet, RouterProvider } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { buildRootRoutes } from '../../app/appRoutes'
import { getAccountStore, createAccountStore, setAccountStore } from '../account/data/accountStore'
import { AUTH_STORAGE_KEY, AuthProvider } from '../../auth/AuthProvider'
import { useAuth, type AuthContextValue } from '../../auth/authContext'
import { TopBarTabsContext } from '../../components/topBar/topBarTabsContext'
import { navItems, publicPages } from '../../config/navItems'
import { messageStorage, notifyMessageChanges } from './messageStorage'
import { useMessages, useMessagesPendingCount, type MessagesContextValue } from './messagesContext'
import { initialRooms, newRoom, notesRoomId, type Room } from './messagesData'
import { featureModule } from './module'
import { MessagesProvider } from './MessagesProvider'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const employeeId = 9
const supervisorId = 8
const unrelatedId = 2
const roomId = 'friend-8-9'
const chatPath = `/messages/chat/${roomId}`
const fixtureFile = new File(['attachment text'], 'report.txt', { type: 'text/plain' })
const fixtureAvatar = new File(['avatar data'], 'group.png', { type: 'image/png' })
const getRoom = (rooms: Room[], id: string) => rooms.find((room) => room.id === id)
const readMessages = messageStorage.read

const roots: Root[] = []
let auth: AuthContextValue
let messages: MessagesContextValue
let pendingCount: number
let saved: Room[]

function AuthProbe() {
  const value = useAuth()
  useEffect(() => {
    auth = value
  }, [value])
  return null
}

function SignedInLayout() {
  const value = useMessages()
  const pending = useMessagesPendingCount()['/messages']
  useEffect(() => {
    messages = value
    pendingCount = pending
  }, [value, pending])
  return (
    <TopBarTabsContext.Provider value={{ tabs: null, setTabs: () => {} }}>
      <output aria-label="通訊管理未讀數">{pending}</output>
      <Outlet />
    </TopBarTabsContext.Provider>
  )
}

async function mount(path = '/messages', container = document.body.appendChild(document.createElement('div'))) {
  const router = createMemoryRouter(
    buildRootRoutes({
      navItems: navItems.filter(({ path }) => path === '/messages'),
      standalonePages: [],
      moduleRoutes: featureModule.routes ?? {},
      publicPages,
      modulePublicRoutes: {},
      Providers: MessagesProvider,
      Layout: SignedInLayout,
    }),
    { initialEntries: [path] },
  )
  const root = createRoot(container)
  roots.push(root)
  await act(async () => {
    root.render(
      <AuthProvider>
        <AuthProbe />
        <RouterProvider router={router} />
      </AuthProvider>,
    )
  })
  return router
}

beforeEach(() => {
  localStorage.clear()
  setAccountStore(createAccountStore(localStorage))
  localStorage.setItem(AUTH_STORAGE_KEY, String(employeeId))
  vi.stubGlobal('BroadcastChannel', undefined)
  saved = initialRooms()
  vi.spyOn(messageStorage, 'read').mockImplementation(async () => saved)
  vi.spyOn(messageStorage, 'update').mockImplementation(async (change) => {
    const next = change(saved)
    const changed = next !== null && next !== saved
    if (next) saved = next
    return { rooms: saved, applied: next !== null, changed }
  })
})

afterEach(async () => {
  await act(async () => roots.splice(0).forEach((root) => root.unmount()))
  document.body.replaceChildren()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

function controlIndexedDbWrites() {
  vi.restoreAllMocks()
  const put = vi.fn()
  const beginWrite = vi.fn()
  let nextWrite: Promise<boolean> | undefined

  vi.stubGlobal('indexedDB', {
    open() {
      const open: { result: unknown; onsuccess?: () => void } = {
        result: {
          close() {},
          transaction(_store: string, mode: IDBTransactionMode) {
            if (mode === 'readwrite') beginWrite()
            let pendingSnapshot: Room[] | undefined
            const read: { result?: Room[]; onsuccess?: () => void } = {}
            const transaction = {
              oncomplete: () => {},
              onabort: () => {},
              error: new DOMException('儲存空間不足', 'QuotaExceededError'),
              objectStore: () => ({
                get() {
                  return read
                },
                put(rooms: Room[], key: string) {
                  put(rooms, key)
                  pendingSnapshot = rooms
                },
              }),
            }
            queueMicrotask(async () => {
              read.result = saved
              read.onsuccess?.()
              if (pendingSnapshot && nextWrite) {
                const completion = nextWrite
                nextWrite = undefined
                if (!(await completion)) {
                  transaction.onabort()
                  return
                }
              }
              if (pendingSnapshot) saved = pendingSnapshot
              transaction.oncomplete()
            })
            return transaction
          },
        },
      }
      queueMicrotask(() => open.onsuccess?.())
      return open
    },
  })

  return {
    put,
    beginWrite,
    pauseNextWrite() {
      let finish!: (committed: boolean) => void
      nextWrite = new Promise<boolean>((resolve) => {
        finish = resolve
      })
      return finish
    },
  }
}

function controlTabNotifications() {
  const channels = new Set<TestChannel>()
  const pending: (() => void)[] = []
  const post = vi.fn()
  class TestChannel {
    readonly name: string
    onmessage?: (event: MessageEvent) => void

    constructor(name: string) {
      this.name = name
      channels.add(this)
    }

    postMessage(data: unknown) {
      post(data)
      for (const channel of channels) {
        if (channel !== this && channel.name === this.name) {
          pending.push(() => {
            if (channels.has(channel)) channel.onmessage?.(new MessageEvent('message', { data }))
          })
        }
      }
    }

    close() {
      channels.delete(this)
    }
  }

  vi.stubGlobal('BroadcastChannel', TestChannel)
  return {
    post,
    async publish() {
      notifyMessageChanges()
      await this.deliver()
    },
    async deliver() {
      await act(async () => pending.splice(0).forEach((deliver) => deliver()))
    },
  }
}

function seedDirectRoom(pinnedIds: string[] = []) {
  const direct = newRoom({ id: roomId, title: '', kind: 'direct', memberIds: [employeeId, supervisorId] })
  const messages = ['第一則', '第二則', '第三則'].map((text, index) => ({
    id: String(index + 1),
    text,
    authorId: employeeId,
    sentAt: '2026-12-15T00:00:00Z',
  }))
  saved = [...saved, { ...direct, messages, pinnedIds, settings: { [employeeId]: { readCount: messages.length } } }]
}

const composer = (container: ParentNode = document) => container.querySelector<HTMLTextAreaElement>('textarea')!
const submitButton = (container: ParentNode = document) => container.querySelector<HTMLButtonElement>('button[type="submit"]')!

async function typeDraft(text: string, container: ParentNode = document) {
  await act(async () => {
    const input = composer(container)
    Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!.call(input, text)
    input.dispatchEvent(new Event('input', { bubbles: true }))
  })
}

function buttonNamed(name: string, container: ParentNode = document) {
  const button = Array.from(container.querySelectorAll('button')).find(
    (entry) => (entry.getAttribute('aria-label') ?? entry.textContent?.trim()) === name,
  )
  if (!button) throw new Error(`找不到按鈕：${name}`)
  return button
}

async function selectAttachment(file: File) {
  await act(async () => buttonNamed('加入附件').click())
  const input = document.querySelector<HTMLInputElement>('input[type="file"]')!
  Object.defineProperty(input, 'files', { value: [file] })
  await act(async () => input.dispatchEvent(new Event('change', { bubbles: true })))
}

async function openUnreadTimeline(container?: HTMLDivElement) {
  const db = controlIndexedDbWrites()
  const notifications = controlTabNotifications()
  seedDirectRoom()
  await mount(chatPath, container)
  const log = document.querySelector<HTMLElement>('[role="log"]')!
  let viewportHeight = 300
  Object.defineProperties(log, {
    scrollHeight: { value: 1000 },
    clientHeight: { get: () => viewportHeight },
  })
  log.scrollTop = 200
  log.dispatchEvent(new Event('scroll'))
  const direct = getRoom(saved, roomId)!
  saved = saved.map((room) =>
    room === direct
      ? { ...direct, messages: [...direct.messages, { ...direct.messages[0], id: 'unread', authorId: supervisorId, text: '新的未讀訊息' }] }
      : room,
  )
  await notifications.publish()
  expect(getRoom(saved, roomId)?.settings[employeeId]?.readCount).toBe(3)
  return {
    db,
    log,
    notifications,
    setViewportHeight(height: number) {
      viewportHeight = height
    },
  }
}

describe('通訊管理問題回歸', () => {
  it.each([chatPath, `/messages/chat/${notesRoomId(employeeId)}`])('訊息超過 5000 字時禁止送出，修正後可傳送：%s', async (path) => {
    seedDirectRoom()
    await mount(path)
    const activeId = path === chatPath ? roomId : notesRoomId(employeeId)
    const originalCount = getRoom(saved, activeId)!.messages.length
    const boundary = '字'.repeat(4999) + '🙂'
    await typeDraft(boundary + '字')
    expect(composer().value).toBe(boundary + '字')
    expect(composer().getAttribute('aria-invalid')).toBe('true')
    expect(document.body.textContent).toContain('訊息最多 5000 字')
    expect(document.body.textContent).toContain('5001 / 5000')
    expect(submitButton().disabled).toBe(true)
    await act(async () => {
      submitButton().click()
      composer().dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }))
      composer().form?.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }))
    })
    expect(getRoom(saved, activeId)?.messages).toHaveLength(originalCount)
    await typeDraft(` ${boundary}\n`)
    expect(document.body.textContent).toContain('5000 / 5000')
    expect(submitButton().disabled).toBe(false)
    expect(composer().getAttribute('aria-invalid')).toBeNull()
    await act(async () => submitButton().click())
    expect(getRoom(saved, activeId)?.messages.at(-1)?.text).toBe(boundary)
    expect(composer().value).toBe('')
  })

  it('附件視窗也禁止傳送超長文字，保留草稿並允許修正後重試', async () => {
    seedDirectRoom()
    await mount(chatPath)
    await typeDraft('字'.repeat(5001))
    await selectAttachment(fixtureFile)
    expect(document.querySelector('[role="dialog"]')?.textContent).toContain('訊息最多 5000 字')
    expect(buttonNamed('傳送附件').disabled).toBe(true)
    await act(async () => buttonNamed('傳送附件').click())
    expect(getRoom(saved, roomId)?.messages).toHaveLength(3)
    await act(async () => buttonNamed('取消').click())
    expect(composer().value).toHaveLength(5001)
    await typeDraft(` ${'字'.repeat(5000)}\n`)
    await act(async () => submitButton().click())
    await act(async () => {
      buttonNamed('傳送附件').click()
      await vi.waitFor(() => expect(getRoom(saved, roomId)?.messages.at(-1)?.attachment).toBe(fixtureFile))
    })
    expect(getRoom(saved, roomId)?.messages.at(-1)?.text).toHaveLength(5000)
  })

  it('群組名稱超過 20 字時禁止建立，修正為 20 字後可以建立', async () => {
    await mount()
    await act(async () => buttonNamed('建立群組').click())
    const dialog = document.querySelector('[role="dialog"]')!
    const input = dialog.querySelector<HTMLInputElement>('input[placeholder="輸入群組名稱"]')!
    const createButton = buttonNamed('建立群組', dialog)
    const originalCount = saved.length
    const boundary = '群'.repeat(19) + '🙂'
    async function typeName(value: string) {
      await act(async () => {
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, value)
        input.dispatchEvent(new Event('input', { bubbles: true }))
      })
    }
    await act(async () => buttonNamed('全選目前結果', dialog).click())
    await typeName(boundary + '組')
    expect(input.getAttribute('aria-invalid')).toBe('true')
    expect(dialog.textContent).toContain('群組名稱最多 20 字')
    expect(dialog.textContent).toContain('21 / 20')
    expect(createButton.disabled).toBe(true)
    await act(async () => {
      createButton.click()
      input.form?.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }))
    })
    expect(saved).toHaveLength(originalCount)
    await typeName(` ${boundary} `)
    expect(dialog.textContent).toContain('20 / 20')
    expect(input.getAttribute('aria-invalid')).toBeNull()
    expect(createButton.disabled).toBe(false)
    await act(async () => createButton.click())
    expect(saved).toHaveLength(originalCount + 1)
    expect(saved.at(-1)?.title).toBe(boundary)
  })

  it('選取搜尋結果會定位並聚焦訊息，按 Escape 關閉搜尋則還原焦點', async () => {
    seedDirectRoom()
    saved = saved.map((room) =>
      room.id === roomId
        ? { ...room, messages: room.messages.map((message) => (message.id === '2' ? { ...message, id: 'second' } : message)) }
        : room,
    )
    await mount(chatPath)
    const menu = document.querySelector('summary')!
    const log = document.querySelector<HTMLElement>('[role="log"]')!
    const target = document.getElementById('message-second')!
    vi.spyOn(log, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 100, 300, 200))
    vi.spyOn(target, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 400, 300, 60))

    async function openSearch() {
      await act(async () => menu.click())
      await act(async () => buttonNamed('搜尋聊天訊息').click())
      return document.querySelector('[role="dialog"]')!
    }

    const dialog = await openSearch()
    const search = dialog.querySelector<HTMLInputElement>('input[type="search"]')!
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(search, '第二則')
      search.dispatchEvent(new Event('input', { bubbles: true }))
    })
    const result = Array.from(dialog.querySelectorAll('button')).find((button) => button.textContent?.includes('第二則'))!
    log.scrollTop = 50
    await act(async () => {
      result.focus()
      result.click()
    })
    expect(document.querySelector('[role="dialog"]')).toBeNull()
    expect(log.scrollTop).toBe(280)
    expect(document.activeElement).toBe(target)

    await openSearch()
    await act(async () =>
      document.activeElement?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })),
    )
    expect(document.querySelector('[role="dialog"]')).toBeNull()
    expect(document.activeElement).toBe(menu)
  })

  it('從我的記事回到聊天室列表會關閉附件視窗並保留草稿', async () => {
    const router = await mount()
    await act(async () => router.navigate(`/messages/chat/${notesRoomId(employeeId)}`))
    await selectAttachment(fixtureFile)
    expect(document.querySelector('[role="dialog"]')?.textContent).toContain('report.txt')

    await act(async () => router.navigate(-1))
    expect(router.state.location.pathname).toBe('/messages')
    expect(document.querySelector('[role="dialog"]')).toBeNull()
    expect(document.querySelector('[aria-label="聊天室列表"]')?.closest('[inert]')).toBeNull()

    await act(async () => router.navigate(1))
    expect(document.querySelector('[role="dialog"]')).toBeNull()
    expect(buttonNamed('繼續傳送附件：report.txt')).toBeDefined()
  })

  it('聊天區放大露出底部時，不用捲動也會更新已讀', async () => {
    let onResize: (() => void) | undefined
    const observe = vi.fn()
    vi.stubGlobal(
      'ResizeObserver',
      class {
        constructor(callback: () => void) {
          onResize = callback
        }
        observe = observe
        disconnect() {}
      },
    )
    const { log, setViewportHeight } = await openUnreadTimeline()
    expect(observe).toHaveBeenCalledWith(log)
    const previousUnread = pendingCount
    const previousTop = log.scrollTop
    setViewportHeight(log.scrollHeight - previousTop)
    await act(async () => onResize?.())
    expect(log.scrollTop).toBe(previousTop)
    expect(getRoom(saved, roomId)?.settings[employeeId]?.readCount).toBe(4)
    expect(pendingCount).toBe(previousUnread - 1)
  })

  it('同一個已讀進度寫入途中連續捲動，只開一筆讀寫交易', async () => {
    const { db, log } = await openUnreadTimeline()
    const finish = db.pauseNextWrite()
    log.scrollTop = log.scrollHeight - log.clientHeight
    await act(async () => {
      for (let event = 0; event < 8; event += 1) log.dispatchEvent(new Event('scroll'))
    })
    expect(db.put).toHaveBeenCalledOnce()
    expect(getRoom(saved, roomId)?.settings[employeeId]?.readCount).toBe(3)

    await act(async () => finish(true))
    expect(getRoom(saved, roomId)?.settings[employeeId]?.readCount).toBe(4)
    expect(db.beginWrite).toHaveBeenCalledOnce()
  })

  it('已讀寫入失敗後，再捲到底部可重試並清除警告', async () => {
    const { db, log } = await openUnreadTimeline()
    const finish = db.pauseNextWrite()
    log.scrollTop = log.scrollHeight - log.clientHeight
    await act(async () => log.dispatchEvent(new Event('scroll')))
    await act(async () => finish(false))
    expect(document.body.textContent).toContain('無法儲存已讀狀態')
    expect(getRoom(saved, roomId)?.settings[employeeId]?.readCount).toBe(3)

    await act(async () => log.dispatchEvent(new Event('scroll')))
    expect(getRoom(saved, roomId)?.settings[employeeId]?.readCount).toBe(4)
    expect(document.body.textContent).not.toContain('無法儲存已讀狀態')
    expect(db.beginWrite).toHaveBeenCalledTimes(2)
  })

  it('另一個同帳號分頁存好已讀進度後，原分頁同步時清除警告', async () => {
    const firstTab = document.body.appendChild(document.createElement('div'))
    const secondTab = document.body.appendChild(document.createElement('div'))
    const { db, log, notifications } = await openUnreadTimeline(firstTab)
    const otherRouter = await mount('/messages', secondTab)
    const abort = db.pauseNextWrite()
    log.scrollTop = log.scrollHeight - log.clientHeight
    await act(async () => log.dispatchEvent(new Event('scroll')))
    await act(async () => abort(false))
    expect(firstTab.textContent).toContain('無法儲存已讀狀態')

    await notifications.publish()
    expect(getRoom(saved, roomId)?.settings[employeeId]?.readCount).toBe(3)
    expect(firstTab.textContent).toContain('無法儲存已讀狀態')

    await act(async () => otherRouter.navigate(chatPath))
    expect(getRoom(saved, roomId)?.settings[employeeId]?.readCount).toBe(4)
    expect(firstTab.textContent).toContain('無法儲存已讀狀態')
    await notifications.deliver()
    expect(firstTab.textContent).not.toContain('無法儲存已讀狀態')
    expect(db.beginWrite).toHaveBeenCalledTimes(2)
  })

  it('交接失敗後因權限變更自動關閉對話框，舊錯誤不會留到主畫面', async () => {
    const notifications = controlTabNotifications()
    const group = newRoom({
      id: 'group-transfer-error',
      title: '交接錯誤測試',
      kind: 'group',
      managerId: employeeId,
      memberIds: [employeeId, supervisorId],
    })
    saved = [...saved, group]
    await mount(`/messages/chat/${group.id}`)
    await act(async () => document.querySelector('summary')!.click())
    await act(async () => buttonNamed('交接群組管理權限').click())
    const dialog = document.querySelector('[role="dialog"]')!
    await act(async () => dialog.querySelector<HTMLInputElement>('input[type="radio"]')!.click())
    vi.mocked(messageStorage.update).mockRejectedValueOnce(new Error('暫時無法寫入'))
    await act(async () => buttonNamed('交接權限', dialog).click())
    expect(dialog.textContent).toContain('無法儲存通訊資料')

    saved = saved.map((room) => (room.id === group.id ? { ...room, managerId: supervisorId } : room))
    await notifications.publish()
    expect(document.querySelector('[role="dialog"]')).toBeNull()
    expect(document.body.textContent).not.toContain('無法儲存通訊資料')
  })

  it('翻閱歷史時自己送出訊息，寫入成功後才會顯示在底部', async () => {
    const { db, log } = await openUnreadTimeline()
    await typeDraft('從歷史位置送出')
    const finish = db.pauseNextWrite()
    const previousTop = log.scrollTop
    await act(async () => submitButton().click())
    expect(log.scrollTop).toBe(previousTop)

    await act(async () => finish(true))
    expect(log.textContent).toContain('從歷史位置送出')
    expect(log.scrollTop).toBeGreaterThanOrEqual(log.scrollHeight - log.clientHeight)
  })

  it.each(['送出按鈕', 'Enter'])('返回聊天室後，用%s送出會確認附件並保留文字直到一起儲存', async (method) => {
    const db = controlIndexedDbWrites()
    seedDirectRoom()
    const router = await mount(chatPath)
    await typeDraft('這段文字和檔案一起傳送')
    await selectAttachment(fixtureFile)
    await act(async () => router.navigate(`/messages/chat/${notesRoomId(employeeId)}`))
    await act(async () => router.navigate(-1))

    await act(async () => {
      if (method === 'Enter') {
        composer().dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }))
      } else {
        submitButton().click()
      }
    })
    expect(document.querySelector('[role="dialog"]')?.textContent).toContain('目前的文字草稿會和附件一起傳送')
    expect(composer().value).toBe('這段文字和檔案一起傳送')
    expect(db.put).not.toHaveBeenCalled()

    await act(async () => buttonNamed('取消').click())
    expect(buttonNamed('繼續傳送附件：report.txt')).toBeDefined()
    await act(async () => submitButton().click())
    await act(async () => {
      buttonNamed('傳送附件').click()
      await vi.waitFor(() =>
        expect(getRoom(saved, roomId)?.messages.at(-1)).toMatchObject({ text: '這段文字和檔案一起傳送', attachment: fixtureFile }),
      )
    })
    expect(getRoom(saved, roomId)?.messages.filter(({ attachment }) => attachment === fixtureFile)).toHaveLength(1)
    expect(composer().value).toBe('')
    expect(buttonNamed('加入附件')).toBeDefined()
  })

  it('瀏覽器上一頁切換聊天室時關閉舊房間的通知設定', async () => {
    seedDirectRoom()
    const notesPath = `/messages/chat/${notesRoomId(employeeId)}`
    const router = await mount(notesPath)
    await act(async () => router.navigate(chatPath))
    await act(async () => document.querySelector('summary')!.click())
    await act(async () => buttonNamed('設定聊天室通知').click())
    const dialog = document.querySelector('[role="dialog"]')!
    await act(async () => dialog.querySelector<HTMLInputElement>('input[type="checkbox"]')!.click())
    expect(dialog.textContent).toContain('通知設定')

    await act(async () => router.navigate(-1))
    expect(router.state.location.pathname).toBe(notesPath)
    expect(document.querySelector('[role="dialog"]')).toBeNull()
    expect(document.querySelector('[aria-label="聊天室列表"]')?.closest('[inert]')).toBeNull()
    expect(getRoom(saved, roomId)?.settings[employeeId]?.muted).toBeUndefined()

    await act(async () => router.navigate(1))
    expect(document.querySelector('[role="dialog"]')).toBeNull()
    await act(async () => document.querySelector('summary')!.click())
    await act(async () => buttonNamed('設定聊天室通知').click())
    expect(document.querySelector<HTMLInputElement>('[role="dialog"] input[type="checkbox"]')?.checked).toBe(false)
  })

  it('失去再取回管理權後，舊的移除成員確認不會重開', async () => {
    const notifications = controlTabNotifications()
    const group = newRoom({
      id: 'group-remove-permission',
      title: '成員管理測試',
      kind: 'group',
      managerId: employeeId,
      memberIds: [employeeId, supervisorId],
    })
    saved = [...saved, group]
    await mount(`/messages/chat/${group.id}`)
    await act(async () => document.querySelector('summary')!.click())
    await act(async () => buttonNamed('查看群組資訊與成員').click())
    await act(async () => buttonNamed('移除 陳志豪').click())
    expect(document.querySelector('[role="dialog"]')?.textContent).toContain('移除 陳志豪？')

    for (const managerId of [supervisorId, employeeId]) {
      saved = saved.map((entry) => (entry.id === group.id ? { ...entry, managerId } : entry))
      await notifications.publish()
      const dialog = document.querySelector('[role="dialog"]')!
      expect(dialog.textContent).toContain('查看群組資訊與成員')
      expect(dialog.textContent).not.toContain('移除 陳志豪？')
    }
    await act(async () => buttonNamed('移除 陳志豪').click())
    expect(document.querySelector('[role="dialog"]')?.textContent).toContain('移除 陳志豪？')
  })

  it.each([
    { action: '查看群組資訊與成員', removed: true },
    { action: '交接群組管理權限', removed: false },
  ])('開啟「$action」期間失去權限會關閉視窗並解鎖工作區', async ({ action, removed }) => {
    const notifications = controlTabNotifications()
    const group = newRoom({
      id: 'group-permission',
      title: '測試群組',
      kind: 'group',
      managerId: employeeId,
      memberIds: [employeeId, supervisorId],
    })
    saved = [...saved, group]
    const router = await mount(`/messages/chat/${group.id}`)
    await act(async () => document.querySelector('summary')!.click())
    await act(async () => buttonNamed(action).click())
    const list = document.querySelector('[aria-label="聊天室列表"]')!
    expect(list.closest('[inert]')).not.toBeNull()
    expect(document.querySelector('[role="dialog"]')).not.toBeNull()

    saved = saved.map((entry) =>
      entry === group ? { ...group, managerId: supervisorId, memberIds: removed ? [supervisorId] : group.memberIds } : entry,
    )
    await notifications.publish()
    expect(document.querySelector('[role="dialog"]')).toBeNull()
    expect(list.closest('[inert]')).toBeNull()
    expect(router.state.location.pathname).toBe(removed ? '/messages' : `/messages/chat/${group.id}`)
    expect(composer().readOnly).toBe(false)
    await act(async () => buttonNamed('加入好友').click())
    expect(document.querySelector('[role="dialog"]')).not.toBeNull()
  })

  it('IndexedDB 被阻擋時可在原聊天室網址重新讀取', async () => {
    vi.stubGlobal('indexedDB', {
      open() {
        const request: { onblocked?: () => void } = {}
        queueMicrotask(() => request.onblocked?.())
        return request
      },
    })
    vi.mocked(messageStorage.read).mockImplementationOnce(readMessages)
    const path = `/messages/chat/${notesRoomId(employeeId)}`
    const router = await mount(path)
    expect(document.body.textContent).toContain('被其他分頁占用')
    await act(async () => buttonNamed('重新讀取').click())
    expect(router.state.location.pathname).toBe(path)
    expect(document.querySelector('[aria-label="我的記事"]')).not.toBeNull()
  })

  it('跨分頁通知讀取失敗後，切回前景會補讀並更新未讀數', async () => {
    const notifications = controlTabNotifications()
    seedDirectRoom()
    await mount()
    const previousUnread = pendingCount
    const direct = getRoom(saved, roomId)!
    saved = saved.map((room) =>
      room === direct
        ? { ...direct, messages: [...direct.messages, { ...direct.messages[0], id: 'new', authorId: supervisorId, text: '應補讀的訊息' }] }
        : room,
    )
    vi.mocked(messageStorage.read).mockRejectedValueOnce(new Error('暫時無法存取'))
    await notifications.publish()
    expect(document.body.textContent).toContain('無法同步聊天室')
    expect(document.body.textContent).not.toContain('應補讀的訊息')
    expect(pendingCount).toBe(previousUnread)
    expect(buttonNamed('重新讀取').disabled).toBe(false)

    vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('visible')
    await act(async () => document.dispatchEvent(new Event('visibilitychange')))
    expect(document.body.textContent).toContain('應補讀的訊息')
    expect(document.body.textContent).not.toContain('無法同步聊天室')
    expect(pendingCount).toBe(previousUnread + 1)
  })

  it('讀取失敗後，下一次成功寫入會套用最新快照並清除同步警告', async () => {
    const notifications = controlTabNotifications()
    seedDirectRoom()
    await mount(chatPath)
    const direct = getRoom(saved, roomId)!
    saved = saved.map((entry) =>
      entry === direct
        ? {
            ...direct,
            messages: [...direct.messages, { ...direct.messages[0], id: 'missed', authorId: supervisorId, text: '錯過的同步訊息' }],
          }
        : entry,
    )
    vi.mocked(messageStorage.read).mockRejectedValueOnce(new Error('暫時無法存取'))
    await notifications.publish()
    const log = document.querySelector('[role="log"]')!
    expect(document.body.textContent).toContain('無法同步聊天室')
    expect(log.textContent).not.toContain('錯過的同步訊息')

    await typeDraft('寫入時重新取得快照')
    await act(async () => submitButton().click())
    expect(log.textContent).toContain('錯過的同步訊息')
    expect(log.textContent).toContain('寫入時重新取得快照')
    expect(document.body.textContent).not.toContain('無法同步聊天室')
  })

  it('通訊錄可用帳號頁的員工編號、預設 Email 和更新後的 Email 查詢', async () => {
    localStorage.setItem(AUTH_STORAGE_KEY, String(supervisorId))
    await mount()
    await act(async () => buttonNamed('加入好友').click())
    const dialog = document.querySelector('[role="dialog"]')!
    const search = dialog.querySelector<HTMLInputElement>('input[type="search"]')!
    const profile = getAccountStore().get(employeeId)

    async function searchFor(value: string) {
      await act(async () => {
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(search, value)
        search.dispatchEvent(new Event('input', { bubbles: true }))
      })
    }

    await searchFor(profile.employeeNo)
    expect(dialog.textContent).toContain('王小明')
    await searchFor(profile.email)
    expect(dialog.textContent).toContain('王小明')
    await act(async () => getAccountStore().update(employeeId, { email: 'updated@company.com' }))
    expect(dialog.textContent).not.toContain('王小明')
    await searchFor('updated@company.com')
    expect(dialog.textContent).toContain('王小明')
  })

  it('附件寫入中途離開後，回來可用原檔重試並成功送出一次', async () => {
    const db = controlIndexedDbWrites()
    seedDirectRoom()
    const router = await mount(chatPath)
    await typeDraft('保留附件與文字')
    await selectAttachment(fixtureFile)
    const abort = db.pauseNextWrite()
    await act(async () => {
      buttonNamed('傳送附件').click()
      await vi.waitFor(() => expect(db.put).toHaveBeenCalledOnce())
    })
    await act(async () => router.navigate(`/messages/chat/${notesRoomId(employeeId)}`))
    await act(async () => abort(false))
    expect(buttonNamed('加入附件')).toBeDefined()

    await act(async () => router.navigate(-1))
    expect(composer().value).toBe('保留附件與文字')
    await act(async () => buttonNamed('繼續傳送附件：report.txt').click())
    const commit = db.pauseNextWrite()
    await act(async () => {
      buttonNamed('傳送附件').click()
      await vi.waitFor(() => expect(db.put).toHaveBeenCalledTimes(2))
      commit(true)
    })
    expect(getRoom(saved, roomId)?.messages.filter(({ attachment }) => attachment === fixtureFile)).toHaveLength(1)
    expect(composer().value).toBe('')
    expect(buttonNamed('加入附件')).toBeDefined()
  })

  it('翻閱歷史時保留捲動位置與未讀數，回到底部才更新已讀', async () => {
    const notifications = controlTabNotifications()
    seedDirectRoom()
    await mount(chatPath)
    const log = document.querySelector<HTMLElement>('[role="log"]')!
    const previousUnread = pendingCount
    let height = 1000
    Object.defineProperties(log, {
      scrollHeight: { get: () => height },
      clientHeight: { value: 300 },
    })
    async function receive(id: string) {
      height += 100
      const room = getRoom(saved, roomId)!
      saved = saved.map((entry) =>
        entry === room ? { ...room, messages: [...room.messages, { ...room.messages[0], id, text: id, authorId: supervisorId }] } : entry,
      )
      await notifications.publish()
      expect(log.textContent).toContain(id)
    }

    log.scrollTop = 250
    log.dispatchEvent(new Event('scroll'))
    await receive('閱讀歷史時收到的新訊息')
    expect(log.scrollTop).toBe(250)
    expect(getRoom(saved, roomId)?.settings[employeeId]?.readCount).toBe(3)
    expect(pendingCount).toBe(previousUnread + 1)

    log.scrollTop = height - log.clientHeight
    await act(async () => log.dispatchEvent(new Event('scroll')))
    expect(getRoom(saved, roomId)?.settings[employeeId]?.readCount).toBe(4)
    expect(pendingCount).toBe(previousUnread)

    log.scrollTop = height - log.clientHeight - 10
    log.dispatchEvent(new Event('scroll'))
    await receive('接近底部時收到的新訊息')
    expect(log.scrollTop).toBe(height)
    expect(getRoom(saved, roomId)?.settings[employeeId]?.readCount).toBe(5)
    expect(pendingCount).toBe(previousUnread)
  })
})

describe('通訊資料跨登入工作階段保留', () => {
  it('員工寫入訊息、附件與個人記事，登出後主管能讀取共同聊天室', async () => {
    const router = await mount()
    const direct = newRoom({ id: roomId, title: '', kind: 'direct', memberIds: [employeeId, supervisorId] })
    const group = newRoom({
      id: 'test-group',
      title: '測試群組',
      kind: 'group',
      managerId: employeeId,
      memberIds: [employeeId, supervisorId],
      avatar: fixtureAvatar,
    })
    const note = { id: 'private', authorId: employeeId, text: '個人記事', sentAt: '2026-12-15T00:00:00Z' }
    const message = { ...note, id: 'shared', text: '交接資料', attachment: fixtureFile }

    await act(async () => {
      expect(await messages.addRoom(direct)).toBe(true)
      expect(await messages.addRoom(group)).toBe(true)
      expect(await messages.updateRoom(roomId, (room) => ({ ...room, messages: [message], pinnedIds: [message.id] }))).toBe(true)
      expect(await messages.updateRoom(notesRoomId(employeeId), (room) => ({ ...room, messages: [note] }))).toBe(true)
      expect(await messages.setRoomSettings(roomId, { muted: true })).toBe(true)
    })

    await act(async () => auth.signOut())
    expect(router.state.location.pathname).toBe('/login')
    expect(document.body.textContent).not.toContain('交接資料')

    await act(async () => auth.signIn(supervisorId))
    await act(async () => router.navigate('/messages'))
    expect(messageStorage.read).toHaveBeenCalledTimes(2)
    expect(getRoom(messages.rooms, notesRoomId(employeeId))).toBeUndefined()
    expect(getRoom(messages.rooms, roomId)?.pinnedIds).toEqual(['shared'])
    expect(getRoom(messages.rooms, roomId)?.settings[supervisorId]?.muted).toBeUndefined()
    expect(getRoom(messages.rooms, 'test-group')?.avatar?.name).toBe('group.png')
    expect(await getRoom(messages.rooms, roomId)?.messages[0].attachment?.text()).toBe('attachment text')
    const previous = pendingCount
    await act(async () => router.navigate(chatPath))
    expect(document.querySelector('[role="log"]')?.textContent).toContain('交接資料')
    expect(document.querySelector('[role="log"]')?.textContent).toContain('report.txt')
    expect(getRoom(saved, roomId)?.settings[supervisorId]?.readCount).toBe(1)
    expect(getRoom(saved, roomId)?.settings[employeeId]?.muted).toBe(true)
    expect(pendingCount).toBe(previous - 1)

    await act(async () => auth.signOut())
    await act(async () => auth.signIn(unrelatedId))
    await act(async () => router.navigate(chatPath))
    expect(router.state.location.pathname).toBe('/messages')
    expect(document.body.textContent).not.toContain('交接資料')
  })

  it('載入期間保留深層網址，並可從讀取失敗重試', async () => {
    vi.mocked(messageStorage.read).mockRejectedValueOnce(new Error('blocked'))
    const path = `/messages/chat/${notesRoomId(employeeId)}`
    const router = await mount(path)
    expect(router.state.location.pathname).toBe(path)
    expect(document.body.textContent).toContain('無法載入聊天室')
    const retry = Array.from(document.querySelectorAll('button')).find((button) => button.textContent === '重新讀取')
    await act(async () => retry?.click())
    expect(router.state.location.pathname).toBe(path)
    expect(document.querySelector('[aria-label="我的記事"]')).not.toBeNull()
  })

  it('儲存失敗時保留畫面中的訊息草稿，重試成功後才清空', async () => {
    await mount(`/messages/chat/${notesRoomId(employeeId)}`)
    vi.mocked(messageStorage.update).mockRejectedValueOnce(new Error('QuotaExceededError'))
    const input = document.querySelector<HTMLTextAreaElement>('textarea[aria-label="記事內容"]')!
    const submit = document.querySelector<HTMLButtonElement>('button[type="submit"]')!
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!.call(input, '要保留的草稿')
      input.dispatchEvent(new Event('input', { bubbles: true }))
    })
    await act(async () => submit.click())
    expect(input.value).toBe('要保留的草稿')
    expect(document.querySelector('[role="alert"]')?.textContent).toContain('無法儲存通訊資料')
    expect(getRoom(saved, notesRoomId(employeeId))?.messages).toEqual([])
    await act(async () => submit.click())
    expect(input.value).toBe('')
    expect(getRoom(saved, notesRoomId(employeeId))?.messages[0].text).toBe('要保留的草稿')
  })
})

describe('聊天室草稿與釘選寫入', () => {
  it('同一間聊天室的草稿依登入帳號分開', async () => {
    seedDirectRoom()
    const router = await mount(chatPath)
    await typeDraft('員工的草稿')
    await act(async () => auth.signIn(supervisorId))
    await act(async () => router.navigate(chatPath))
    expect(composer().value).toBe('')
    await typeDraft('主管的草稿')
    await act(async () => auth.signIn(employeeId))
    await act(async () => router.navigate(chatPath))
    expect(composer().value).toBe('員工的草稿')
  })

  it('切換聊天室後仍保留失敗的草稿，重試成功只送出一次並保留另一間的草稿', async () => {
    const db = controlIndexedDbWrites()
    seedDirectRoom()
    const notesPath = `/messages/chat/${notesRoomId(employeeId)}`
    const router = await mount(notesPath)
    await typeDraft('保留原文  ')
    await act(async () => router.navigate(chatPath))
    await typeDraft('另一間的草稿')
    await act(async () => router.navigate(notesPath))

    const finish = db.pauseNextWrite()
    await act(async () => submitButton().click())
    expect(submitButton().disabled).toBe(true)
    await act(async () => router.navigate(chatPath))
    expect(composer().value).toBe('另一間的草稿')
    await act(async () => finish(false))
    expect(document.querySelector('[role="alert"]')?.textContent).toContain('無法儲存通訊資料')

    await act(async () => router.navigate(notesPath))
    expect(composer().value).toBe('保留原文  ')
    expect(getRoom(saved, notesRoomId(employeeId))?.messages).toEqual([])
    const finishRetry = db.pauseNextWrite()
    await act(async () => submitButton().click())
    await act(async () => router.navigate(chatPath))
    await act(async () => finishRetry(true))
    expect(composer().value).toBe('另一間的草稿')
    await act(async () => router.navigate(notesPath))
    expect(composer().value).toBe('')
    expect(getRoom(saved, notesRoomId(employeeId))?.messages.map(({ text }) => text)).toEqual(['保留原文'])
  })

  it('傳送進行中停用訊息選單和釘選列的釘選操作，完成後恢復', async () => {
    const db = controlIndexedDbWrites()
    seedDirectRoom(['2', '1'])
    await mount(chatPath)
    await typeDraft('延遲儲存的訊息')
    const finish = db.pauseNextWrite()
    await act(async () => submitButton().click())
    await act(async () => buttonNamed('訊息操作：第三則').click())
    const pin = buttonNamed('釘選這則訊息')
    expect(pin.disabled).toBe(true)
    await act(async () => pin.click())
    await act(async () => buttonNamed('訊息操作：第二則').click())
    const unpin = buttonNamed('取消釘選')
    expect(unpin.disabled).toBe(true)
    await act(async () => unpin.click())
    await act(async () => buttonNamed('展開過往釘選').click())
    for (const text of ['第二則', '第一則']) {
      const button = buttonNamed(`取消釘選：${text}`)
      expect(button.disabled).toBe(true)
      await act(async () => button.click())
    }
    expect(db.put).toHaveBeenCalledOnce()
    expect(getRoom(saved, roomId)?.pinnedIds).toEqual(['2', '1'])

    await act(async () => finish(true))
    expect(unpin.disabled).toBe(false)
    expect(buttonNamed('取消釘選：第二則').disabled).toBe(false)
    const older = buttonNamed('取消釘選：第一則')
    expect(older.disabled).toBe(false)
    await act(async () => older.click())
    expect(getRoom(saved, roomId)?.pinnedIds).toEqual(['2'])
    await act(async () => unpin.click())
    expect(getRoom(saved, roomId)?.pinnedIds).toEqual([])
    await act(async () => buttonNamed('訊息操作：第三則').click())
    expect(buttonNamed('釘選這則訊息').disabled).toBe(false)
    await act(async () => buttonNamed('釘選這則訊息').click())
    expect(getRoom(saved, roomId)?.pinnedIds).toEqual(['3'])
    await act(async () => buttonNamed('取消釘選：第三則').click())
    expect(getRoom(saved, roomId)?.pinnedIds).toEqual([])
  })

  it('兩個分頁用舊畫面重複取消或釘選時，只在狀態改變時寫入', async () => {
    const db = controlIndexedDbWrites()
    const notifications = controlTabNotifications()
    seedDirectRoom(['1'])
    const firstTab = document.body.appendChild(document.createElement('div'))
    const secondTab = document.body.appendChild(document.createElement('div'))
    await mount(chatPath, firstTab)
    await mount(chatPath, secondTab)

    await act(async () => buttonNamed('取消釘選：第一則', firstTab).click())
    expect(getRoom(saved, roomId)?.pinnedIds).toEqual([])
    await act(async () => buttonNamed('取消釘選：第一則', secondTab).click())
    expect(getRoom(saved, roomId)?.pinnedIds).toEqual([])
    expect(secondTab.querySelector('[aria-label="釘選訊息"]')).toBeNull()
    expect(db.put).toHaveBeenCalledOnce()
    expect(notifications.post).toHaveBeenCalledOnce()

    for (const tab of [firstTab, secondTab]) {
      await act(async () => buttonNamed('訊息操作：第一則', tab).click())
      await act(async () => buttonNamed('釘選這則訊息', tab).click())
      expect(getRoom(saved, roomId)?.pinnedIds).toEqual(['1'])
    }
    expect(buttonNamed('取消釘選：第一則', secondTab)).toBeDefined()
    expect(db.put).toHaveBeenCalledTimes(2)
    expect(notifications.post).toHaveBeenCalledTimes(2)
    expect(document.querySelector('[role="alert"]')).toBeNull()
  })
})

describe('跨分頁同步通訊資料', () => {
  it('寫入中止時不通知，成功後同步同帳號聊天室和收件人的未讀數', async () => {
    const db = controlIndexedDbWrites()
    const notifications = controlTabNotifications()
    seedDirectRoom()
    const sender = document.body.appendChild(document.createElement('div'))
    const secondTab = document.body.appendChild(document.createElement('div'))
    const recipient = document.body.appendChild(document.createElement('div'))
    await mount(chatPath, sender)
    await mount(chatPath, secondTab)
    localStorage.setItem(AUTH_STORAGE_KEY, String(supervisorId))
    const recipientRouter = await mount('/messages', recipient)
    const log = secondTab.querySelector('[role="log"]')!
    const unread = recipient.querySelector('[aria-label="通訊管理未讀數"]')!
    const previousUnread = Number(unread.textContent)
    await typeDraft('另一個分頁的草稿', secondTab)
    await typeDraft('跨分頁的新訊息', sender)

    const abort = db.pauseNextWrite()
    await act(async () => submitButton(sender).click())
    expect(submitButton(sender).disabled).toBe(true)
    expect(notifications.post).not.toHaveBeenCalled()
    await act(async () => abort(false))
    expect(notifications.post).not.toHaveBeenCalled()
    expect(log.textContent).not.toContain('跨分頁的新訊息')
    expect(Number(unread.textContent)).toBe(previousUnread)

    const commit = db.pauseNextWrite()
    await act(async () => submitButton(sender).click())
    expect(notifications.post).not.toHaveBeenCalled()
    await act(async () => commit(true))
    expect(notifications.post).toHaveBeenCalledWith(null)
    await notifications.deliver()
    expect(log.textContent).toContain('跨分頁的新訊息')
    expect(composer(secondTab).value).toBe('另一個分頁的草稿')
    expect(Number(unread.textContent)).toBe(previousUnread + 1)
    expect(recipient.textContent).toContain('跨分頁的新訊息')

    const visibility = vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden')
    await act(async () => recipientRouter.navigate(chatPath))
    expect(recipient.querySelector('[role="log"]')?.textContent).toContain('跨分頁的新訊息')
    expect(Number(unread.textContent)).toBe(previousUnread + 1)
    expect(getRoom(saved, roomId)?.settings[supervisorId]?.readCount).toBeUndefined()
    visibility.mockReturnValue('visible')
    await act(async () => document.dispatchEvent(new Event('visibilitychange')))
    expect(getRoom(saved, roomId)?.settings[supervisorId]?.readCount).toBe(4)
    expect(Number(unread.textContent)).toBe(previousUnread - 3)
  })
})
