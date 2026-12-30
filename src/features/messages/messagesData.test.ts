import { describe, expect, it } from 'vitest'
import { latestMessage, newRoom, roomActions, roomTitle, unreadCount, type Message, type Room } from './messagesData'

const message = (id: string, authorId: number, text: string): Message => ({ id, authorId, text, sentAt: `2026-12-30T0${id}:00:00+08:00` })

function room(options: Partial<Room> = {}): Room {
  return { ...newRoom({ id: 'r', title: '', kind: 'direct', memberIds: [8, 9] }), ...options }
}

describe('聊天室資料的兩種來源', () => {
  it('未讀數：後端有回傳就用它，否則由已讀位置計算', () => {
    const messages = [message('1', 8, 'a'), message('2', 9, 'b'), message('3', 8, 'c')]
    expect(unreadCount(room({ messages, settings: { 9: { readCount: 0 } } }), 9)).toBe(2)
    expect(unreadCount(room({ messages, settings: { 9: { readCount: 0 } }, unread: 5 }), 9)).toBe(5)
    expect(unreadCount(room({ messages, unread: 0 }), 9)).toBe(0)
  })

  // spectra-scenario: messages-api / 最後一則訊息只有附件
  it('最後一則訊息：後端有回傳就用它，否則用已讀取的最後一則', () => {
    expect(latestMessage(room())).toBeUndefined()
    expect(latestMessage(room({ messages: [message('1', 8, 'a'), message('2', 9, 'b')] }))).toEqual({
      text: 'b',
      sentAt: '2026-12-30T02:00:00+08:00',
    })
    const fromServer = { text: '報價單.pdf', sentAt: '2026-12-30T09:00:00+08:00' }
    expect(latestMessage(room({ messages: [message('1', 8, 'a')], lastMessage: fromServer }))).toBe(fromServer)
    expect(latestMessage(room({ messages: [{ ...message('1', 8, ''), attachmentName: '規格.pdf' }] }))?.text).toBe('規格.pdf')
  })

  it('一對一聊天室的名稱：有 title 用 title，否則查對方姓名', () => {
    expect(roomTitle(room({ title: '王小明' }), 9)).toBe('王小明')
    expect(roomTitle(room(), 9)).not.toBe('')
    expect(roomTitle(room({ kind: 'group', title: '專案' }), 9)).toBe('專案')
  })

  it('聊天室選單依功能旗標過濾', () => {
    const group = room({ kind: 'group', managerId: 9 })
    expect(roomActions(group, 9)).toEqual(['info', 'search', 'notifications', 'transfer', 'leave'])
    expect(roomActions(group, 9, { groups: false, attachments: false, pins: false, search: false })).toEqual(['info', 'notifications'])
    expect(roomActions(room({ kind: 'notes' }), 9, { groups: true, attachments: true, pins: true, search: false })).toEqual(['info'])
  })
})
