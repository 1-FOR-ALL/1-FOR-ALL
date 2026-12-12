import assert from 'node:assert/strict'
import test from 'node:test'
import { closeTab, currentProjectId, keepTabs, openTab, parseTabs, tabLabel } from './tabs.ts'

// spectra-scenario: project-management / 打開再關閉專案頁籤 / 頁籤標籤和數量上限
test('頁籤文字取前 6 個字，數量最多 6 個', () => {
  assert.equal(tabLabel('Q4 行銷活動'), 'Q4 行銷活…')
  assert.equal(tabLabel('官網改版'), '官網改版')
  const open = ['A', 'B', 'C', 'D', 'E', 'F']
  assert.deepEqual(openTab(open, 'G'), ['B', 'C', 'D', 'E', 'F', 'G'])
  assert.equal(openTab(open, 'C'), open, '已經開著就不變')
})

// spectra-scenario: project-management / 打開再關閉專案頁籤
test('關閉頁籤、清掉看不到的專案', () => {
  assert.deepEqual(closeTab(['A', 'B'], 'A'), ['B'])
  const ids = ['A', 'B']
  assert.equal(closeTab(ids, 'X'), ids)
  assert.equal(keepTabs(ids, new Set(['A', 'B', 'C'])), ids)
  assert.deepEqual(keepTabs(ids, new Set(['B'])), ['B'])
})

test('存檔格式不符時當成沒有頁籤', () => {
  assert.deepEqual(parseTabs(null), [])
  assert.deepEqual(parseTabs('not json'), [])
  assert.deepEqual(parseTabs('{"projectIds":[1]}'), [])
  assert.deepEqual(parseTabs('{"projectIds":["a","a","b"]}'), ['a', 'b'])
})

// spectra-scenario: project-management / 看不到的專案
test('從網址判斷目前的專案；工作台和歷史專案不算', () => {
  assert.equal(currentProjectId('/projects'), null)
  assert.equal(currentProjectId('/projects/history'), null)
  assert.equal(currentProjectId('/projects/website-refresh/members'), 'website-refresh')
  assert.equal(currentProjectId('/tasks/abc'), null)
})
