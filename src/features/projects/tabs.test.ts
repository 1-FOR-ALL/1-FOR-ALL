import { expect, test } from 'vitest'
import { closeTab, currentProjectId, keepTabs, openTab, parseTabs, tabLabel, tabsStorageKey } from './tabs.ts'

// spectra-scenario: project-management / 打開再關閉專案頁籤 / 頁籤標籤和數量上限
test('頁籤文字取前 6 個字，數量最多 6 個', () => {
  expect(tabLabel('Q4 行銷活動')).toBe('Q4 行銷活…')
  expect(tabLabel('官網改版')).toBe('官網改版')
  const open = ['A', 'B', 'C', 'D', 'E', 'F']
  expect(openTab(open, 'G')).toEqual(['B', 'C', 'D', 'E', 'F', 'G'])
  expect(openTab(open, 'C'), '已經開著就不變').toBe(open)
})

// spectra-scenario: project-management / 打開再關閉專案頁籤
test('關閉頁籤、清掉看不到的專案', () => {
  expect(closeTab(['A', 'B'], 'A')).toEqual(['B'])
  const ids = ['A', 'B']
  expect(closeTab(ids, 'X')).toBe(ids)
  expect(keepTabs(ids, new Set(['A', 'B', 'C']))).toBe(ids)
  expect(keepTabs(ids, new Set(['B']))).toEqual(['B'])
})

test('存檔格式不符時當成沒有頁籤', () => {
  expect(parseTabs(null)).toEqual([])
  expect(parseTabs('not json')).toEqual([])
  expect(parseTabs('{"projectIds":[1]}')).toEqual([])
  expect(parseTabs('{"projectIds":["a","a","b"]}')).toEqual(['a', 'b'])
})

// spectra-scenario: project-management / 看不到的專案
test('從網址判斷目前的專案；工作台和歷史專案不算', () => {
  expect(currentProjectId('/projects')).toBe(null)
  expect(currentProjectId('/projects/history')).toBe(null)
  expect(currentProjectId('/projects/website-refresh/members')).toBe('website-refresh')
  expect(currentProjectId('/tasks/abc')).toBe(null)
})

test('示範模式（沒有設定後端網址）的頁籤存檔鍵不分使用者，仍是 eip.projectTabs', () => {
  expect(tabsStorageKey(8)).toBe('eip.projectTabs')
  expect(tabsStorageKey(9)).toBe('eip.projectTabs')
})
