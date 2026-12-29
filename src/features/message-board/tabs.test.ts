import { describe, expect, it } from 'vitest'
import {
  EMPTY_MANAGE_TABS,
  EMPTY_TABS,
  MAX_POST_TABS,
  closeTab,
  openTab,
  parseManageTabsState,
  parseTabsState,
  rememberTitles,
} from './tabs'

describe('留言頁籤的存檔', () => {
  it('含標題的存檔：只留下還開著的頁籤的標題', () => {
    const raw = JSON.stringify({
      postIds: ['42', '43'],
      lastList: '/message-board/dept',
      titles: { '42': '尾牙報名', '99': '已關閉', '43': 7 },
    })
    expect(parseTabsState(raw)).toEqual({ postIds: ['42', '43'], lastList: '/message-board/dept', titles: { '42': '尾牙報名' } })
  })

  it('不含標題的舊存檔照常讀取', () => {
    const state = parseTabsState(JSON.stringify({ postIds: ['seed-company-seating'], lastList: '/message-board' }))
    expect(state.postIds).toEqual(['seed-company-seating'])
    expect(state.lastList).toBe('/message-board')
    expect(state.titles ?? {}).toEqual({})
  })

  it('管理頁籤的存檔同樣保留標題；壞掉的存檔回到空的狀態', () => {
    const raw = JSON.stringify({ postIds: ['42'], lastList: '/message-board/manage/archived', titles: { '42': '封存的留言' } })
    expect(parseManageTabsState(raw)).toEqual({
      postIds: ['42'],
      lastList: '/message-board/manage/archived',
      titles: { '42': '封存的留言' },
    })
    expect(parseManageTabsState('{壞掉')).toEqual(EMPTY_MANAGE_TABS)
    expect(parseTabsState(null)).toEqual(EMPTY_TABS)
  })
})

describe('開關頁籤與標題', () => {
  it('最多 6 個留言頁籤，打開第 7 則時關閉最早的，標題跟著移除', () => {
    let state = { ...EMPTY_TABS }
    for (let index = 1; index <= MAX_POST_TABS; index += 1) {
      state = rememberTitles(openTab(state, `p${index}`).state, (id) => `標題 ${id}`)
    }
    const result = openTab(state, 'p7')
    expect(result.added).toBe(true)
    expect(result.state.postIds).toEqual(['p2', 'p3', 'p4', 'p5', 'p6', 'p7'])
    expect(result.state.titles).not.toHaveProperty('p1')
    expect(result.state.titles).toHaveProperty('p2', '標題 p2')
  })

  it('已開啟的留言不重複新增；確定不存在的頁籤不佔名額', () => {
    const state = { ...EMPTY_TABS, postIds: ['a', 'b'] }
    expect(openTab(state, 'a')).toEqual({ state, added: false })
    expect(openTab(state, 'c', (id) => id !== 'a').state.postIds).toEqual(['b', 'c'])
  })

  it('記下讀到的標題：沒有改變時回傳同一個物件，還沒讀到的保留原本記下的', () => {
    const state = { ...EMPTY_TABS, postIds: ['a', 'b'], titles: { a: '舊標題', b: 'B' } }
    const renamed = rememberTitles(state, (id) => (id === 'a' ? '新標題' : undefined))
    expect(renamed.titles).toEqual({ a: '新標題', b: 'B' })
    expect(rememberTitles(renamed, (id) => (id === 'a' ? '新標題' : undefined))).toBe(renamed)
  })

  it('關閉頁籤時一併移除標題', () => {
    const state = { ...EMPTY_TABS, postIds: ['a', 'b'], titles: { a: 'A', b: 'B' } }
    expect(closeTab(state, 'a')).toMatchObject({ postIds: ['b'], titles: { b: 'B' } })
  })
})
