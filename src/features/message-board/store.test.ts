import { describe, expect, it } from 'vitest'
import { createSeed } from './seed'
import { BODY_MAX, REPLY_MAX, TITLE_MAX, charCount, setPinned, setStatus, validatePostForm, validateReply } from './store'

const text = (length: number, char = '字') => char.repeat(length)

describe('標題、內文與回覆的字數上限', () => {
  // spectra-scenario: message-board / 超過上限時不送出 / 字數邊界
  it.each([
    ['標題 100 個字', { title: text(TITLE_MAX), body: '內文' }, {}],
    ['標題 101 個字', { title: text(TITLE_MAX + 1), body: '內文' }, { title: '標題最多 100 個字' }],
    ['內文 5000 個字', { title: '標題', body: text(BODY_MAX) }, {}],
    ['內文 5001 個字', { title: '標題', body: text(BODY_MAX + 1) }, { body: '內文最多 5000 個字' }],
    ['標題 100 個字，前後另有空白', { title: `  ${text(TITLE_MAX)}\n `, body: '內文' }, {}],
    ['標題 100 個表情符號', { title: text(TITLE_MAX, '😀'), body: '內文' }, {}],
    ['標題 101 個表情符號', { title: text(TITLE_MAX + 1, '😀'), body: '內文' }, { title: '標題最多 100 個字' }],
  ])('%s', (_name, values, errors) => {
    expect(validatePostForm(values)).toEqual(errors)
  })

  // spectra-scenario: message-board / 超過上限時不送出 / 字數邊界
  it('回覆 2000 個字可以送出，2001 個字不行', () => {
    expect(validateReply(text(REPLY_MAX))).toBeUndefined()
    expect(validateReply(` ${text(REPLY_MAX)} `)).toBeUndefined()
    expect(validateReply(text(REPLY_MAX + 1))).toBe('回覆最多 2000 個字')
  })

  it('必填的提示優先於字數', () => {
    expect(validatePostForm({ title: '   ', body: '' })).toEqual({ title: '請輸入標題', body: '請輸入內文' })
  })

  it('字數以 Unicode 字元計算', () => {
    expect(charCount(' 👨‍👩‍👧 ')).toBe([...'👨‍👩‍👧'].length)
    expect(charCount('😀😀')).toBe(2)
  })
})

describe('置頂與取消置頂', () => {
  const posts = createSeed(new Date('2026-12-29T00:00:00Z'))
  const normal = posts.find((post) => post.status === 'normal' && !post.is_pinned)!
  const archived = posts.find((post) => post.status === 'archived')!
  const deleted = posts.find((post) => post.status === 'deleted')!

  it('一般狀態的留言可以置頂與取消置頂', () => {
    const pinned = setPinned(posts, normal.id, true)
    expect(pinned.find((post) => post.id === normal.id)?.is_pinned).toBe(true)
    expect(setPinned(pinned, normal.id, false).find((post) => post.id === normal.id)?.is_pinned).toBe(false)
  })

  // spectra-scenario: message-board-management / 封存的留言不能改置頂
  it('封存或已刪除的留言不變更', () => {
    expect(setPinned(posts, archived.id, !archived.is_pinned)).toBe(posts)
    expect(setPinned(posts, deleted.id, !deleted.is_pinned)).toBe(posts)
  })

  // spectra-scenario: message-board-management / 封存的留言不能改置頂
  it('封存、取消封存後原本的置頂還在', () => {
    const pinned = setPinned(posts, normal.id, true)
    const archivedList = setStatus(pinned, normal.id, 'archived')
    expect(setPinned(archivedList, normal.id, false)).toBe(archivedList)
    const restored = setStatus(archivedList, normal.id, 'normal')
    expect(restored.find((post) => post.id === normal.id)).toMatchObject({ status: 'normal', is_pinned: true })
  })
})
