import { describe, expect, it } from 'vitest'
import type { Message } from './messagesData'
import {
  clearRoom,
  enqueue,
  markFailed,
  markSending,
  markUnknown,
  nextToSend,
  remove,
  requeue,
  requeueInPlace,
  visiblePending,
  type PendingMessage,
  type Outbox,
} from './outbox'

const ME = 8
const AT = '2026-12-31T01:00:00.000Z'

const queued = (outbox: Outbox, roomId: string, localId: string, text = localId) =>
  enqueue(outbox, roomId, { localId, text, createdAt: AT, key: `key-${localId}` })
const states = (outbox: Outbox, roomId: string) => (outbox[roomId] ?? []).map(({ localId, state }) => `${localId}:${state}`)

describe('待送清單：排隊與狀態', () => {
  it('同一個聊天室一次只送一則，前一則有結果才輪到下一則', () => {
    let outbox = queued(queued({}, '1', 'a'), '1', 'b')
    expect(nextToSend(outbox, '1')?.localId).toBe('a')
    outbox = markSending(outbox, '1', 'a', 1_000)
    expect(states(outbox, '1')).toEqual(['a:sending', 'b:queued'])
    expect(nextToSend(outbox, '1')).toBeUndefined()

    // 後端確認：a 移除，輪到 b
    outbox = remove(outbox, '1', 'a')
    expect(nextToSend(outbox, '1')?.localId).toBe('b')
  })

  it('不同聊天室互不等待', () => {
    const outbox = markSending(queued(queued({}, '1', 'a'), '2', 'b'), '1', 'a', 1_000)
    expect(nextToSend(outbox, '2')?.localId).toBe('b')
  })

  it('一則失敗或結果不明都不擋後面的訊息', () => {
    let outbox = queued(queued(queued({}, '1', 'a'), '1', 'b'), '1', 'c')
    outbox = markFailed(markSending(outbox, '1', 'a', 1_000), '1', 'a', '無法傳送訊息，請稍後再試。')
    expect(outbox['1']?.[0]).toMatchObject({ state: 'failed', error: '無法傳送訊息，請稍後再試。' })
    expect(nextToSend(outbox, '1')?.localId).toBe('b')

    outbox = markUnknown(markSending(outbox, '1', 'b', 2_000), '1', 'b')
    expect(states(outbox, '1')).toEqual(['a:failed', 'b:unknown', 'c:queued'])
    expect(nextToSend(outbox, '1')?.localId).toBe('c')
  })

  it('每次開始送出都記下次數與時間，識別碼不變', () => {
    let outbox = queued({}, '1', 'a')
    expect(outbox['1']?.[0]).toMatchObject({ key: 'key-a', attempts: 0, state: 'queued' })
    outbox = markSending(outbox, '1', 'a', 1_000)
    outbox = markSending(outbox, '1', 'a', 3_000)
    expect(outbox['1']?.[0]).toMatchObject({ key: 'key-a', attempts: 2, lastSentAt: 3_000, state: 'sending' })
  })

  // spectra-scenario: messages-api / 重新傳送沿用同一個識別碼
  it('重新傳送：移到最後重新排隊，原因清掉、次數歸零，識別碼不變', () => {
    let outbox = queued(queued({}, '1', 'a'), '1', 'b')
    outbox = markFailed(markSending(outbox, '1', 'a', 1_000, '100'), '1', 'a', '原因')
    outbox = requeue(outbox, '1', 'a')
    expect(states(outbox, '1')).toEqual(['b:queued', 'a:queued'])
    expect(outbox['1']?.[1]).toEqual({
      localId: 'a',
      text: 'a',
      createdAt: AT,
      key: 'key-a',
      state: 'queued',
      attempts: 0,
      lastSentAt: 1_000,
      sentAfter: '100',
    })
  })

  it('連線恢復後再送一次：無法確認的那一則留在原位排隊，次數不歸零；其他狀態不動', () => {
    let outbox = queued(queued({}, '1', 'a'), '1', 'b')
    outbox = markUnknown(markSending(outbox, '1', 'a', 1_000), '1', 'a')
    const again = requeueInPlace(outbox, '1', 'a')
    expect(states(again, '1')).toEqual(['a:queued', 'b:queued'])
    expect(again['1']?.[0]).toMatchObject({ key: 'key-a', attempts: 1 })
    expect(requeueInPlace(outbox, '1', 'b')).toEqual(outbox)
  })

  it('重新傳送只對未送出與無法確認的訊息有效', () => {
    const outbox = markSending(queued(queued({}, '1', 'a'), '1', 'b'), '1', 'a', 1_000)
    expect(requeue(outbox, '1', 'a')).toEqual(outbox)
    expect(requeue(outbox, '1', 'b')).toEqual(outbox)
    expect(requeue(outbox, '1', '不存在')).toEqual(outbox)
  })

  it('刪除最後一則、清除聊天室後，這個聊天室不留空陣列', () => {
    expect(remove(queued({}, '1', 'a'), '1', 'a')).toEqual({})
    const outbox = queued(queued(queued({}, '1', 'a'), '1', 'b'), '2', 'c')
    expect(clearRoom(outbox, '1')).toEqual({ '2': outbox['2'] })
  })
})

describe('待送清單：傳送中的訊息要不要先不顯示', () => {
  const message = (id: string, text: string, extra: Partial<Message> = {}): Message => ({ id, authorId: ME, text, sentAt: AT, ...extra })
  const pending = (localId: string, state: PendingMessage['state'], extra: Partial<PendingMessage> = {}): PendingMessage => ({
    localId,
    text: '好',
    createdAt: AT,
    key: `key-${localId}`,
    attempts: 1,
    state,
    sentAfter: '100',
    ...extra,
  })
  const shown = (items: PendingMessage[], messages: Message[]) => visiblePending(items, messages, ME).map(({ localId }) => localId)

  it.each([
    ['id 101，自己傳的「好」', message('101', '好'), false],
    ['id 99，比第一次送出時的最新訊息舊', message('99', '好'), true],
    ['id 100，就是第一次送出時的最新訊息', message('100', '好'), true],
    ['id 101，同事傳的', message('101', '好', { authorId: 9 }), true],
    ['id 101，文字不同', message('101', '好的'), true],
    ['id 101，多了附件 a.pdf', message('101', '好', { file: { name: 'a.pdf', mimeType: 'application/pdf', size: 1 } }), true],
    ['id 101，系統訊息', message('101', '好', { automated: true }), true],
  ])('傳送中的「好」遇到 %s', (_name, incoming, visible) => {
    expect(shown([pending('a', 'sending')], [incoming])).toEqual(visible ? ['a'] : [])
  })

  it('排隊中、未送出、無法確認的訊息一律顯示', () => {
    const items = [pending('a', 'queued'), pending('b', 'failed'), pending('c', 'unknown')]
    expect(shown(items, [message('101', '好'), message('102', '好'), message('103', '好')])).toEqual(['a', 'b', 'c'])
  })

  it('一則後端訊息只隱藏一則；沒有傳送中的訊息時原樣回傳', () => {
    const items = [pending('a', 'sending'), pending('b', 'sending')]
    expect(shown(items, [message('101', '好')])).toEqual(['b'])
    expect(shown(items, [message('101', '好'), message('102', '好')])).toEqual([])
    const idle = [pending('a', 'unknown')]
    expect(visiblePending(idle, [message('101', '好')], ME)).toBe(idle)
  })

  it('附件：檔名相同才算，後端只保留前 255 個字元', () => {
    const long = `${'長'.repeat(300)}.pdf`
    const item = pending('a', 'sending', { text: '', attachment: new File(['x'], long) })
    const file = (name: string) => ({ name, mimeType: 'application/pdf', size: 1 })
    expect(shown([item], [message('101', '', { file: file(long.slice(0, 255)) })])).toEqual([])
    expect(shown([item], [message('101', '', { file: file('其他.pdf') })])).toEqual(['a'])
    expect(shown([item], [message('101', '')])).toEqual(['a'])
  })

  it('沒有記下第一次送出的位置時（聊天室當時沒有訊息），自己傳的相同訊息都算', () => {
    expect(shown([pending('a', 'sending', { sentAfter: undefined })], [message('1', '好')])).toEqual([])
  })
})
