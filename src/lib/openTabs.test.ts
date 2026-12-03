import { describe, expect, it } from 'vitest'
import { closeTab, parseOpenTabs, tabKeyOf, visitTab, type OpenTabsState } from './openTabs'

const M = '/approvals'
const visitAll = (paths: string[], start: OpenTabsState = {}) =>
  paths.reduce((state, path) => visitTab(state, M, path), start)
const titles = (state: OpenTabsState) => (state[M] ?? []).map((tab) => tab.path)

describe('Open sub-page tabs per module', () => {
  it('opened sub-page tabs stay: 待簽核 → 文件簽核 → 我的申請 keeps both', () => {
    expect(titles(visitAll(['/approvals/pending', '/approvals', '/approvals/mine']))).toEqual([
      '/approvals/pending',
      '/approvals/mine',
    ])
  })

  it('the module home itself is not stored as a tab', () => {
    expect(visitAll(['/approvals', '/approvals/'])).toEqual({})
  })

  it('reopening an open page does not duplicate its tab', () => {
    const state = visitAll(['/approvals/pending', '/approvals', '/approvals/pending'])
    expect(titles(state)).toEqual(['/approvals/pending'])
    expect(visitTab(state, M, '/approvals/pending')).toBe(state)
  })

  it('each request gets its own tab', () => {
    const state = visitAll(['/approvals/mine', '/approvals/requests/demo-03', '/approvals/mine', '/approvals/requests/demo-04'])
    expect(titles(state)).toEqual(['/approvals/mine', '/approvals/requests/demo-03', '/approvals/requests/demo-04'])
  })

  it('detail and edit share a tab, which remembers the last visited path', () => {
    expect(tabKeyOf('/approvals/requests/demo-03/edit')).toBe('/approvals/requests/demo-03')
    expect(tabKeyOf('/approvals/review/demo-03')).toBe('/approvals/review/demo-03')
    const state = visitAll(['/approvals/requests/demo-03', '/approvals/requests/demo-03/edit'])
    expect(state[M]).toEqual([{ key: '/approvals/requests/demo-03', path: '/approvals/requests/demo-03/edit' }])
  })

  it('review and request detail of the same id are separate tabs', () => {
    expect(titles(visitAll(['/approvals/review/demo-10', '/approvals/requests/demo-10']))).toHaveLength(2)
  })

  it('closing the active tab goes to the tab on its left', () => {
    const state = visitAll(['/approvals/pending', '/approvals/mine'])
    const result = closeTab(state, M, '/approvals/mine', '/approvals/mine')
    expect(titles(result.state)).toEqual(['/approvals/pending'])
    expect(result.navigateTo).toBe('/approvals/pending')
  })

  it('a tab being closed is not re-added while the page is still on its path (before navigation completes)', () => {
    const state = visitAll(['/approvals/pending', '/approvals/mine'])
    const closed = closeTab(state, M, '/approvals/mine', '/approvals/mine').state
    // 換頁完成前重新渲染，路徑仍是 /approvals/mine
    expect(visitTab(closed, M, '/approvals/mine', { closingKey: '/approvals/mine' })).toBe(closed)
    expect(titles(closed)).toEqual(['/approvals/pending'])
    // 換頁完成後造訪左邊的頁籤，不會多出頁籤
    expect(titles(visitTab(closed, M, '/approvals/pending', { closingKey: '/approvals/mine' }))).toEqual([
      '/approvals/pending',
    ])
  })

  it('closing the first active tab goes back to the module home', () => {
    const state = visitAll(['/approvals/pending'])
    expect(closeTab(state, M, '/approvals/pending', '/approvals/pending').navigateTo).toBe('/approvals')
  })

  it('closing an inactive tab keeps the current page', () => {
    const state = visitAll(['/approvals/pending', '/approvals/mine'])
    const result = closeTab(state, M, '/approvals/pending', '/approvals/mine')
    expect(titles(result.state)).toEqual(['/approvals/mine'])
    expect(result.navigateTo).toBeNull()
  })

  it('closing a request tab navigates to its last path on the left neighbour', () => {
    const state = visitAll(['/approvals/requests/demo-03/edit', '/approvals/pending'])
    expect(closeTab(state, M, '/approvals/pending', '/approvals/pending').navigateTo).toBe(
      '/approvals/requests/demo-03/edit',
    )
  })

  it('saving a new draft replaces the 建立申請 tab in place', () => {
    const state = visitAll(['/approvals/pending', '/approvals/new', '/approvals/mine'])
    const replaced = visitTab(state, M, '/approvals/requests/new-id/edit', {
      replace: true,
      replacedKey: '/approvals/new',
    })
    expect(titles(replaced)).toEqual(['/approvals/pending', '/approvals/requests/new-id/edit', '/approvals/mine'])
  })

  it('a replace navigation without a replaceable tab appends', () => {
    const replaced = visitTab({}, M, '/approvals/pending', { replace: true, replacedKey: null })
    expect(titles(replaced)).toEqual(['/approvals/pending'])
  })

  it('modules keep separate tab lists', () => {
    const state = visitTab(visitAll(['/approvals/pending']), '/calendar', '/calendar')
    expect(state).toEqual({ [M]: [{ key: '/approvals/pending', path: '/approvals/pending' }] })
  })
})

describe('Open tabs survive reload: parsing stored tabs', () => {
  it('reads valid stored tabs', () => {
    const stored = { [M]: [{ key: '/approvals/mine', path: '/approvals/mine' }] }
    expect(parseOpenTabs(JSON.stringify(stored))).toEqual(stored)
  })

  it.each([['{not json'], ['[]'], ['null'], ['{"/approvals":[{"key":1}]}'], ['{"/approvals":"x"}']])(
    'treats %s as invalid',
    (raw) => {
      expect(parseOpenTabs(raw)).toBeNull()
    },
  )

  it('missing value is null', () => {
    expect(parseOpenTabs(null)).toBeNull()
  })
})
