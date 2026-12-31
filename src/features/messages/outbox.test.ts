import { describe, expect, it } from 'vitest'
import type { Message } from './messagesData'
import {
  clearRoom,
  enqueue,
  markFailed,
  markSending,
  markUnknown,
  nextToSend,
  reconcile,
  remove,
  requeue,
  visiblePending,
  type Outbox,
  type PendingMessage,
} from './outbox'

const ME = 8
const AT = '2026-12-31T01:00:00.000Z'

const queued = (outbox: Outbox, roomId: string, localId: string, text = localId) =>
  enqueue(outbox, roomId, { localId, text, createdAt: AT })
const states = (outbox: Outbox, roomId: string) => (outbox[roomId] ?? []).map(({ localId, state }) => `${localId}:${state}`)
const message = (id: string, text: string, extra: Partial<Message> = {}): Message => ({ id, authorId: ME, text, sentAt: AT, ...extra })

describe('待送清單：排隊與狀態', () => {
  it('同一個聊天室一次只送一則，前一則有結果才輪到下一則', () => {
    let outbox = queued(queued({}, '1', 'a'), '1', 'b')
    expect(nextToSend(outbox, '1')?.localId).toBe('a')
    outbox = markSending(outbox, '1', 'a', '100')
    expect(states(outbox, '1')).toEqual(['a:sending', 'b:queued'])
    expect(nextToSend(outbox, '1')).toBeUndefined()

    // 後端確認：a 移除，輪到 b
    outbox = remove(outbox, '1', 'a')
    expect(nextToSend(outbox, '1')?.localId).toBe('b')
  })

  it('不同聊天室互不等待', () => {
    const outbox = markSending(queued(queued({}, '1', 'a'), '2', 'b'), '1', 'a', undefined)
    expect(nextToSend(outbox, '2')?.localId).toBe('b')
  })

  it('一則失敗或結果不明都不擋後面的訊息', () => {
    let outbox = queued(queued(queued({}, '1', 'a'), '1', 'b'), '1', 'c')
    outbox = markFailed(markSending(outbox, '1', 'a', '100'), '1', 'a', '無法傳送訊息，請稍後再試。')
    expect(outbox['1']?.[0]).toMatchObject({ state: 'failed', error: '無法傳送訊息，請稍後再試。' })
    expect(nextToSend(outbox, '1')?.localId).toBe('b')

    outbox = markUnknown(markSending(outbox, '1', 'b', '100'), '1', 'b')
    expect(states(outbox, '1')).toEqual(['a:failed', 'b:unknown', 'c:queued'])
    expect(nextToSend(outbox, '1')?.localId).toBe('c')
  })

  it('重新傳送：移到最後重新排隊，原因與對照位置清掉', () => {
    let outbox = queued(queued({}, '1', 'a'), '1', 'b')
    outbox = markFailed(markSending(outbox, '1', 'a', '100'), '1', 'a', '原因')
    outbox = requeue(outbox, '1', 'a')
    expect(states(outbox, '1')).toEqual(['b:queued', 'a:queued'])
    expect(outbox['1']?.[1]).toEqual({ localId: 'a', text: 'a', attachment: undefined, createdAt: AT, state: 'queued' })
  })

  it('重新傳送只對未送出與無法確認的訊息有效', () => {
    const outbox = markSending(queued(queued({}, '1', 'a'), '1', 'b'), '1', 'a', '100')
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

describe('待送清單：依後端訊息對照', () => {
  const unknownGood: PendingMessage = { localId: 'a', text: '好', createdAt: AT, state: 'unknown', sentAfter: '100' }

  // spectra-scenario: messages-api / 逾時而且後端沒有收到 / 哪些後端訊息算是同一則
  it.each([
    ['id 101，自己傳的「好」', message('101', '好'), new Set<string>(), true],
    ['id 99，比送出當時的最新訊息舊', message('99', '好'), new Set<string>(), false],
    ['id 101，同事傳的', message('101', '好', { authorId: 9 }), new Set<string>(), false],
    ['id 101，文字不同', message('101', '好的'), new Set<string>(), false],
    [
      'id 101，多了附件 a.pdf',
      message('101', '好', { file: { name: 'a.pdf', mimeType: 'application/pdf', size: 1 } }),
      new Set<string>(),
      false,
    ],
    ['id 101，已經是另一次傳送的結果', message('101', '好'), new Set(['101']), false],
  ])('%s', (_name, incoming, claimed, same) => {
    const result = reconcile([unknownGood], [message('100', '早安'), incoming], ME, claimed)
    expect(result.items).toEqual(same ? [] : [unknownGood])
    expect(result.claimed).toEqual(same ? ['101'] : [])
  })

  it('系統訊息不拿來對照', () => {
    expect(reconcile([unknownGood], [message('101', '好', { automated: true })], ME, new Set()).items).toEqual([unknownGood])
  })

  it('附件：檔名相同才算同一則，後端只保留前 255 個字元', () => {
    const longName = `${'長'.repeat(300)}.pdf`
    const item: PendingMessage = { ...unknownGood, text: '', attachment: new File(['x'], longName) }
    expect(
      reconcile(
        [item],
        [message('101', '', { file: { name: longName.slice(0, 255), mimeType: 'application/pdf', size: 1 } })],
        ME,
        new Set(),
      ).items,
    ).toEqual([])
    expect(reconcile([item], [message('101', '')], ME, new Set()).items).toEqual([item])
  })

  it('排隊中與未送出的訊息不對照', () => {
    const items: PendingMessage[] = [
      { localId: 'a', text: '好', createdAt: AT, state: 'queued' },
      { localId: 'b', text: '好', createdAt: AT, state: 'failed', error: '', sentAfter: '100' },
    ]
    expect(reconcile(items, [message('101', '好')], ME, new Set())).toEqual({ items, claimed: [] })
  })

  it('傳送中的訊息對到時先記下來、不移除，畫面不再顯示這一則', () => {
    const sending: PendingMessage = { localId: 'a', text: '好', createdAt: AT, state: 'sending', sentAfter: '100' }
    const result = reconcile([sending], [message('101', '好')], ME, new Set())
    expect(result).toEqual({ items: [{ ...sending, matchedId: '101' }], claimed: ['101'] })
    expect(visiblePending({ '1': result.items }, '1')).toEqual([])
    // 已經對到的不再對第二次
    expect(reconcile(result.items, [message('101', '好'), message('102', '好')], ME, new Set(['101'])).claimed).toEqual([])
  })

  it('兩則相同文字：一則後端訊息只對到一則，傳送中的先對', () => {
    const first: PendingMessage = { localId: 'a', text: '好', createdAt: AT, state: 'unknown', sentAfter: '100' }
    const second: PendingMessage = { localId: 'b', text: '好', createdAt: AT, state: 'sending', sentAfter: '100' }
    const result = reconcile([first, second], [message('101', '好')], ME, new Set())
    expect(result.items).toEqual([first, { ...second, matchedId: '101' }])

    // 之後再讀到第二則：輪到無法確認的那一則
    const later = reconcile(result.items, [message('101', '好'), message('102', '好')], ME, new Set(['101']))
    expect(later.items).toEqual([{ ...second, matchedId: '101' }])
    expect(later.claimed).toEqual(['102'])
  })

  it('沒有記下送出位置時（聊天室當時沒有訊息），任何自己傳的相同訊息都算', () => {
    const item: PendingMessage = { localId: 'a', text: '好', createdAt: AT, state: 'unknown' }
    expect(reconcile([item], [message('1', '好')], ME, new Set()).items).toEqual([])
  })
})
