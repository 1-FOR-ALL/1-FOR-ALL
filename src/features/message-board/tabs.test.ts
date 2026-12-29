import { describe, expect, it } from 'vitest'
import {
  EMPTY_MANAGE_TABS,
  EMPTY_TABS,
  MAX_POST_TABS,
  closeGoneTabs,
  closeTab,
  openTab,
  ownedTabs,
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

describe('頁籤是誰開的、已經看不到的頁籤', () => {
  const saved = { ...EMPTY_TABS, postIds: ['a'], titles: { a: 'A' }, owner: 'api:1' }

  it('同一位登入者採用存檔；換了人就不採用', () => {
    expect(ownedTabs(saved, 'api:1', EMPTY_TABS)).toEqual(saved)
    expect(ownedTabs(saved, 'api:9', EMPTY_TABS)).toEqual({ ...EMPTY_TABS, owner: 'api:9' })
  })

  it('沒有記錄是誰開的舊存檔：只有示範模式採用', () => {
    const legacy = { ...EMPTY_TABS, postIds: ['a'] }
    expect(ownedTabs(legacy, 'local', EMPTY_TABS).postIds).toEqual(['a'])
    expect(ownedTabs(legacy, 'api:1', EMPTY_TABS).postIds).toEqual([])
  })

  it('存檔讀回來時保留 owner', () => {
    expect(parseTabsState(JSON.stringify(saved)).owner).toBe('api:1')
    expect(parseManageTabsState(JSON.stringify({ postIds: [], lastList: '/message-board/manage', owner: 'api:1' })).owner).toBe('api:1')
  })

  it('關掉確定已經看不到的頁籤，標題一併移除；沒有要關的時回傳同一個物件', () => {
    const state = { ...EMPTY_TABS, postIds: ['a', 'b'], titles: { a: 'A', b: 'B' } }
    expect(closeGoneTabs(state, (id) => id === 'a')).toMatchObject({ postIds: ['b'], titles: { b: 'B' } })
    expect(closeGoneTabs(state, () => false)).toBe(state)
  })
})
