// @vitest-environment happy-dom
import { act, useEffect } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { createMemoryRouter, Outlet, RouterProvider } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { buildRootRoutes } from '../../app/appRoutes'
import { AUTH_STORAGE_KEY, AuthProvider } from '../../auth/AuthProvider'
import { useAuth, type AuthContextValue } from '../../auth/authContext'
import { TopBarTabsContext } from '../../components/topBar/topBarTabsContext'
import { navItems, publicPages } from '../../config/navItems'
import { messageStorage } from './messageStorage'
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

let root: Root | undefined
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
      <Outlet />
    </TopBarTabsContext.Provider>
  )
}

async function mount(path = '/messages') {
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
  root = createRoot(document.body.appendChild(document.createElement('div')))
  await act(async () => {
    root!.render(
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
  localStorage.setItem(AUTH_STORAGE_KEY, String(employeeId))
  saved = initialRooms()
  vi.spyOn(messageStorage, 'read').mockImplementation(async () => saved)
  vi.spyOn(messageStorage, 'update').mockImplementation(async (change) => {
    const next = change(saved)
    if (next) saved = next
    return { rooms: saved, applied: next !== null }
  })
})

afterEach(async () => {
  await act(async () => root?.unmount())
  root = undefined
  document.body.replaceChildren()
  vi.restoreAllMocks()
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
