// @vitest-environment happy-dom
import { act, useEffect } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { CurrentUserContext } from '../../auth/currentUserContext'
import { mockUsers } from '../../mocks/users'
import { messageStorage } from './messageStorage'
import { useMessages, type MessagesContextValue } from './messagesContext'
import { initialRooms } from './messagesData'
import { MessagesProvider } from './MessagesProvider'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

let root: Root
let messages: MessagesContextValue

function Probe() {
  const value = useMessages()
  useEffect(() => {
    messages = value
  }, [value])
  return null
}

async function mount() {
  root = createRoot(document.body.appendChild(document.createElement('div')))
  await act(async () => {
    root.render(
      <CurrentUserContext.Provider value={{ currentUser: mockUsers[0], setCurrentUserId: () => {} }}>
        <MessagesProvider>
          <Probe />
        </MessagesProvider>
      </CurrentUserContext.Provider>,
    )
  })
}

beforeEach(() => {
  vi.spyOn(messageStorage, 'read').mockImplementation(async () => initialRooms())
})

afterEach(async () => {
  await act(async () => root.unmount())
  document.body.replaceChildren()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
})

describe('通訊管理依後端網址選擇資料層', () => {
  it('沒有設定後端網址時讀取瀏覽器裡的示範聊天室', async () => {
    vi.stubEnv('VITE_API_BASE_URL', '')
    const channel = vi.fn(function BroadcastChannel() {
      return { close() {}, postMessage() {} }
    })
    vi.stubGlobal('BroadcastChannel', channel)
    await mount()
    expect(messageStorage.read).toHaveBeenCalled()
    expect(channel).toHaveBeenCalledWith('eip-messages')
    expect(messages.loadState).toBe('ready')
    expect(messages.rooms.length).toBeGreaterThan(0)
  })

  // spectra-scenario: messages-api / 沒有設定後端網址時不發出請求
  it('沒有設定後端網址時傳送訊息只寫入瀏覽器，不發出任何請求', async () => {
    vi.stubEnv('VITE_API_BASE_URL', '')
    vi.stubGlobal(
      'BroadcastChannel',
      vi.fn(function BroadcastChannel() {
        return { close() {}, postMessage() {} }
      }),
    )
    const request = vi.fn(() => new Promise(() => {}))
    vi.stubGlobal('fetch', request)
    let saved = initialRooms()
    const write = vi.spyOn(messageStorage, 'update').mockImplementation(async (change) => {
      const next = change(saved)
      const changed = next !== null && next !== saved
      if (next) saved = next
      return { rooms: saved, applied: next !== null, changed }
    })
    await mount()
    const { id } = messages.rooms[0]
    let sent = false
    await act(async () => void (sent = await messages.sendMessage(id, '示範模式的訊息')))
    expect(sent).toBe(true)
    expect(messages.rooms.find((room) => room.id === id)?.messages.at(-1)?.text).toBe('示範模式的訊息')
    expect(write).toHaveBeenCalled()
    expect(request).not.toHaveBeenCalled()
  })

  // spectra-scenario: messages-api / 不使用瀏覽器裡的示範資料
  it('設定後端網址時不開啟 eip-messages 資料庫，也不建立跨分頁頻道', async () => {
    vi.stubEnv('VITE_API_BASE_URL', 'https://api.example.test')
    const open = vi.fn()
    vi.stubGlobal('indexedDB', { open })
    const channel = vi.fn()
    vi.stubGlobal('BroadcastChannel', channel)
    vi.stubGlobal(
      'fetch',
      vi.fn(() => new Promise(() => {})),
    )
    await mount()
    expect(messageStorage.read).not.toHaveBeenCalled()
    expect(open).not.toHaveBeenCalled()
    expect(channel).not.toHaveBeenCalled()
    expect(messages.rooms).toEqual([])
  })
})
